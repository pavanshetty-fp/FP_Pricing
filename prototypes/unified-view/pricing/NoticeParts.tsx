import * as React from "react";
import { Boxes, ChevronLeft, ChevronRight, Maximize2, RotateCw } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Pill, type PillKind } from "@/components/ui/pill";
import { SheetSection } from "@/components/side-sheet/parts";
import { RecordSheet } from "../RecordSheet";
import { RailCard, RailRow, SheetRail, SummaryCard } from "../SheetCards";
import { fmtWhen, plural } from "./changeLog";
import { customerOf, productOf, shiptoOf } from "./seed";
import { basisText } from "./noticeQuantity";
import { CountList } from "./CountList";
import {
  EMAIL_STATUS_LABEL,
  PARTS,
  SKIP_LABEL,
  TENANT_DECIMALS,
  TRIGGER_LABEL,
  fmtDay,
  retryEmail,
  ruleOf,
  useNotices,
  type EmailStatus,
  type Impact,
  type NoticeEmail,
  type NoticeTemplate,
  type PriceLine,
  type Send,
} from "./notices";

/*
  PRICE NOTICES — THE EMAIL AND ITS SHEETS (Yash, 2026-12-15).

  THE EMAIL is drawn from what was kept at send time — its lines and a copy
  of its template — so a send opened next month shows what the customer got.
  Columns follow the template: a part shown separately is its own column
  (fees and taxes one column or one per fee / tax), a part included in price
  is folded into Price, a part not shown is left off. YOUR PRICE is always
  the engine's whole number.
*/

const TENANT = "FleetPanda Fuels";

interface Col {
  key: string;
  label: string;
  value: (l: PriceLine) => number;
  /** The part it shows that a pass-through can leave to the order. */
  part?: "fee" | "tax" | "freight";
  /** The freight, which a load with no rate leaves to the order. */
  freight?: boolean;
}

/* BILLED ON ORDER (Yash, 2026-12-22) — a passed-through fee, tax or freight has no
   amount until the order: its column says so, and where it would have been
   folded into the price, a line under Your price does. */
const ON_ORDER = "Billed on order";
const QUOTED = "Quoted on order";
/** What a column says when its amount waits for the order. */
const waits = (c: Col, l: PriceLine) => (c.part && l.onOrder?.[c.part] ? ON_ORDER : c.freight && l.freightQuoted ? QUOTED : "");
function onOrderText(tpl: NoticeTemplate, l: PriceLine): string {
  const names = (["fee", "tax", "freight"] as const).filter((p) => l.onOrder?.[p] && tpl.parts[p] === "include").map((p) => (p === "fee" ? "fees" : p));
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
  const billed = list && `${list.charAt(0).toUpperCase()}${list.slice(1)} billed on order`;
  return [billed, l.freightQuoted && tpl.parts.freight === "include" && "Freight quoted on order"].filter(Boolean).join(" · ");
}

function columnsOf(tpl: NoticeTemplate, lines: PriceLine[]): { price: (l: PriceLine) => number; total: (l: PriceLine) => number; cols: Col[] } {
  const sumFees = (l: PriceLine) => l.fees.reduce((n, f) => n + f.value, 0);
  const sumTaxes = (l: PriceLine) => l.taxes.reduce((n, t) => n + t.value, 0);
  const partValue: Record<(typeof PARTS)[number], (l: PriceLine) => number> = {
    margin: (l) => l.margin,
    fee: sumFees,
    tax: sumTaxes,
    freight: (l) => l.freight,
    adders: (l) => l.adders,
  };
  const included = PARTS.filter((p) => tpl.parts[p] === "include");
  const price = (l: PriceLine) => l.base + included.reduce((n, p) => n + partValue[p](l), 0);
  /* A part not shown is left out of the price the customer sees —
     a before-tax notice quotes the price without tax. */
  const shown = PARTS.filter((p) => tpl.parts[p] !== "hide");
  const total = (l: PriceLine) => l.base + shown.reduce((n, p) => n + partValue[p](l), 0);
  const cols: Col[] = [];
  for (const p of PARTS) {
    if (tpl.parts[p] !== "separate") continue;
    /* One column per name, unless a line has none to name (passed through). */
    const waiting = (p === "fee" || p === "tax") && lines.some((l) => l.onOrder?.[p]);
    if (p === "fee" && tpl.feeColumns === "each" && !waiting) {
      for (const name of [...new Set(lines.flatMap((l) => l.fees.map((f) => f.name)))]) cols.push({ key: `fee:${name}`, label: name, value: (l) => l.fees.find((f) => f.name === name)?.value ?? 0 });
    } else if (p === "tax" && tpl.taxColumns === "each" && !waiting) {
      for (const name of [...new Set(lines.flatMap((l) => l.taxes.map((t) => t.name)))]) cols.push({ key: `tax:${name}`, label: name, value: (l) => l.taxes.find((t) => t.name === name)?.value ?? 0 });
    } else cols.push({ key: p, label: p === "tax" ? "Tax" : p === "fee" ? "Fee" : p === "adders" ? "Adders" : p === "freight" ? "Freight" : "Margin", value: partValue[p], part: p === "fee" || p === "tax" || p === "freight" ? p : undefined, freight: p === "freight" });
  }
  return { price, total, cols };
}

const money = (v: number, dp: number) => `$${v.toFixed(dp)}`;
const plus = (v: number, dp: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v).toFixed(dp)}`;

/** The tenant's mark, or the uploaded logo. */
function Logo({ tpl, small }: { tpl: NoticeTemplate; small?: boolean }) {
  if (!tpl.logo) return null;
  const size = small ? "size-5" : "size-7";
  return tpl.logoSrc ? (
    <img src={tpl.logoSrc} alt="" className={`${size} shrink-0 rounded-sm object-contain`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground ${small ? "[&_svg]:size-3" : "[&_svg]:size-4"}`}>
      <Boxes />
    </span>
  );
}

/** Whether the email's head (To, subject) sits over it — the email as the
 *  inbox shows it, in the mock's frame. */
function Frame({ email, sample, children }: { email: NoticeEmail; sample?: boolean; children: React.ReactNode }) {
  return (
    <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-fp-surface-1b">
      <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1 bg-fp-surface-1a px-4 py-3 text-sm">
        {!sample && (
          <>
            <dt className="text-muted-foreground">To</dt>
            <dd className="min-w-0 break-words">{email.to.length ? email.to.join(", ") : "—"}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Subject</dt>
        <dd className="min-w-0 break-words">{email.subject}</dd>
      </dl>
      <div aria-hidden className="h-0.5 bg-brand" />
      {children}
    </div>
  );
}

/** One email, as the customer reads it — the mock's layout. `sample` is an
 *  email template's preview (Yash, 2026-12-24): only what the template sets,
 *  so no recipient and no sales rep. */
export function EmailView({ email, sample }: { email: NoticeEmail; sample?: boolean }) {
  const tpl = email.template;
  const dp = TENANT_DECIMALS;
  return (
    <Frame email={email} sample={sample}>
      <article className="flex min-w-0 flex-col gap-8 px-7 py-7 text-foreground">
        <header className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Logo tpl={tpl} />
            <span className="text-sm font-semibold">{TENANT}</span>
          </span>
          <span className="text-xs text-muted-foreground">{fmtDay(email.at)}</span>
        </header>
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-semibold">{`Today's pricing for ${customerOf(email.customerId).name}`}</h2>
          <span className="text-sm text-muted-foreground">{plural(email.sections.length, "location")}</span>
        </div>
        {email.sections.map((s) => {
          const st = shiptoOf(s.shiptoId);
          const { price, total, cols } = columnsOf(tpl, s.lines);
          return (
            <section key={s.shiptoId} className="flex min-w-0 flex-col gap-4 border-t border-border pt-6">
              <div className="flex flex-col gap-0.5">
                <span className="text-base font-semibold">{st.name}</span>
                <span className="text-sm text-muted-foreground">{st.address}</span>
              </div>
              <div className="min-w-0 overflow-x-auto">
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="py-2 pr-3 text-left font-medium">Product</th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Base price</th>
                      {cols.map((c) => (
                        <th key={c.key} className="px-2 py-2 text-right font-medium whitespace-nowrap">
                          {c.label}
                        </th>
                      ))}
                      <th className="py-2 pl-2 text-right font-medium whitespace-nowrap">Your price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.lines.map((l) => (
                      <tr key={l.rowId} className="border-b border-border last:border-b-0">
                        <td className="min-w-[140px] py-3 pr-3">
                          <span className="block font-medium">{productOf(l.productId).name}</span>
                          <span className="block text-xs text-muted-foreground">{basisText(l.basis)}</span>
                        </td>
                        <td className="px-2 py-3 text-right whitespace-nowrap">{money(price(l), dp)}</td>
                        {cols.map((c) => (
                          <td key={c.key} className="px-2 py-3 text-right whitespace-nowrap text-muted-foreground">
                            {waits(c, l) || plus(c.value(l), dp)}
                          </td>
                        ))}
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <span className="text-base font-semibold">{money(total(l), dp)}</span>
                          <span className="text-xs text-muted-foreground">/gal</span>
                          {onOrderText(tpl, l) && <span className="block text-xs text-muted-foreground">{onOrderText(tpl, l)}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!sample && <OrderBlock rep={s.rep} />}
            </section>
          );
        })}
        <Disclaimers tpl={tpl} className="pt-6" />
      </article>
    </Frame>
  );
}

/** The template's disclaimers, closing the email. */
function Disclaimers({ tpl, className }: { tpl: NoticeTemplate; className: string }) {
  const lines = tpl.disclaimers.split("\n").filter((x) => x.trim());
  if (!lines.length) return null;
  return (
    <footer className={`flex flex-col gap-1 border-t border-border text-xs text-muted-foreground ${className}`}>
      {lines.map((x, i) => (
        <p key={i}>{x}</p>
      ))}
    </footer>
  );
}

/** A SHIP-TO IS READ WITH ITS ADDRESS (PM, 2026-12-24) — one by its name over
 *  its address; several as a count that opens them, addresses included. */
export function ShiptoCell({ ids }: { ids: string[] }) {
  if (ids.length !== 1) return <CountList one="ship-to" title="Ship-tos" items={ids.map((id) => ({ name: shiptoOf(id).name, below: shiptoOf(id).address }))} />;
  const st = shiptoOf(ids[0]);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate" title={st.name}>
        {st.name}
      </span>
      <span className="truncate text-xs text-muted-foreground" title={st.address}>
        {st.address}
      </span>
    </span>
  );
}

/* THE ORDER BLOCK (the mock) — who to call, and the order button. Drawn, not
   pressed: this is the email the customer gets. */
function OrderBlock({ rep, small }: { rep: { name: string; phone: string }; small?: boolean }) {
  const btn = small ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm";
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">To order at this price</span>
        <span className="text-sm font-semibold">{rep.name}</span>
        <span className="text-xs text-muted-foreground">Your sales representative</span>
      </div>
      <span className="flex items-center gap-2">
        {!small && <span className={`rounded-md border border-border bg-fp-surface-1b font-medium tabular-nums ${btn}`}>{rep.phone}</span>}
        <span className={`rounded-md bg-brand font-medium text-brand-foreground ${btn}`}>Place an order</span>
      </span>
    </div>
  );
}

export const STATUS_KIND: Record<EmailStatus, PillKind> = { delivered: "success", failed: "critical", noRecipient: "caution" };
/** Send a failed email again, as it was. */
export function retry(e: NoticeEmail) {
  retryEmail(e.id);
  toast.success(`Sent again to ${e.to.join(", ")}`);
}

/** The email as it stands now — a retry changes its status. */
function useLive(emails: NoticeEmail[]): NoticeEmail[] {
  const n = useNotices();
  return React.useMemo(() => {
    const now = new Map(n.sends.flatMap((x) => x.emails.map((e) => [e.id, e] as const)));
    return emails.map((e) => now.get(e.id) ?? e);
  }, [n.sends, emails]);
}

export const EmailStatusPill = ({ status }: { status: EmailStatus }) => <Pill kind={STATUS_KIND[status]}>{EMAIL_STATUS_LABEL[status]}</Pill>;

/** ‹ 2 of 54 › — the same arrows on the preview card and the whole email. */
function EmailArrows({ at, n, onGo }: { at: number; n: number; onGo: (i: number) => void }) {
  if (n < 2) return null;
  return (
    <span className="flex items-center gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="Previous email" disabled={at === 0} onClick={() => onGo(at - 1)}>
        <ChevronLeft />
      </Button>
      <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">{`${at + 1} of ${n}`}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Next email" disabled={at >= n - 1} onClick={() => onGo(at + 1)}>
        <ChevronRight />
      </Button>
    </span>
  );
}

/**
 * THE PREVIEW IN THE RIGHT COLUMN (Yash, 2026-12-15) — the right column is
 * 340px and the email needs more, so it shows the email's head and its first
 * location; the expand opens the whole email in a sheet over this one.
 */
export const PreviewCard = React.memo(function PreviewCard({ emails, sample, onExpand }: { emails: NoticeEmail[]; sample?: boolean; onExpand: (i: number) => void }) {
  const [i, setI] = React.useState(0);
  const at = Math.min(i, Math.max(0, emails.length - 1));
  const email = emails[at];
  return (
    <RailCard
      title="Preview"
      action={
        <span className="flex items-center gap-1">
          <EmailArrows at={at} n={emails.length} onGo={setI} />
          <Button variant="ghost" size="icon-sm" aria-label="Expand preview" disabled={!email} onClick={() => onExpand(at)}>
            <Maximize2 />
          </Button>
        </span>
      }
    >
      <div className="flex flex-col gap-3 p-3">
        {email ? (
          <CompactEmail email={email} sample={sample} />
        ) : (
          <span className="py-6 text-center text-sm text-muted-foreground">No emails yet.</span>
        )}
      </div>
    </RailCard>
  );
});

/**
 * The first location, for the 340px right column — each product with every
 * column the template shows, so a change to the template shows here too.
 */
function CompactEmail({ email, sample }: { email: NoticeEmail; sample?: boolean }) {
  const tpl = email.template;
  const dp = TENANT_DECIMALS;
  const s = email.sections[0];
  if (!s) return null;
  const { price, total, cols } = columnsOf(tpl, s.lines);
  return (
    <Frame email={email} sample={sample}>
      <div className="flex flex-col gap-4 p-4">
        <span className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Logo tpl={tpl} small />
            <span className="text-xs font-semibold">{TENANT}</span>
          </span>
          <span className="text-xs text-muted-foreground">{fmtDay(email.at)}</span>
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="text-base font-semibold">{`Today's pricing for ${customerOf(email.customerId).name}`}</span>
          <span className="text-xs text-muted-foreground">{plural(email.sections.length, "location")}</span>
        </div>
        <div className="flex flex-col gap-0.5 border-t border-border pt-3">
          <span className="text-sm font-semibold">{shiptoOf(s.shiptoId).name}</span>
          <span className="text-xs text-muted-foreground">{shiptoOf(s.shiptoId).address}</span>
        </div>
        {s.lines.map((l) => (
          <dl key={l.rowId} className="flex flex-col border-t border-border pt-2">
            <dt className="flex flex-col pb-1">
              <span className="text-sm font-medium">{productOf(l.productId).name}</span>
              <span className="text-xs text-muted-foreground">{basisText(l.basis)}</span>
            </dt>
            <RailRow variant="line" label="Base price" value={money(price(l), dp)} />
            {cols.map((c) => (
              <RailRow key={c.key} variant="line" label={c.label} value={waits(c, l) || plus(c.value(l), dp)} />
            ))}
            <RailRow variant="total" label="Your price" value={`${money(total(l), dp)}/gal`} />
            {onOrderText(tpl, l) && <span className="text-right text-xs text-muted-foreground">{onOrderText(tpl, l)}</span>}
          </dl>
        ))}
        {!sample && <OrderBlock rep={s.rep} small />}
        {email.sections.length > 1 && <span className="text-xs text-muted-foreground">{`+${plural(email.sections.length - 1, "location")}`}</span>}
        <Disclaimers tpl={tpl} className="pt-3" />
      </div>
    </Frame>
  );
}

/** The whole email, in a sheet — over the rule (level 2) or over a list. */
export function EmailSheet({ emails: given, start, sample, level = 2, onClose }: { emails: NoticeEmail[]; start: number; sample?: boolean; level?: 1 | 2; onClose: () => void }) {
  const emails = useLive(given);
  const [i, setI] = React.useState(start);
  const email = emails[i];
  if (!email) return null;
  const rule = ruleOf(email.ruleId);
  return (
    <RecordSheet
      open
      level={level}
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      width={960}
      editTitle={email.subject}
      createTitle=""
      createAction=""
      showCancel={false}
      headerAside={email.sendId === "preview" ? undefined : <EmailStatusPill status={email.status} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">{email.sendId === "preview" ? "Preview" : [rule?.name, fmtWhen(email.at)].filter(Boolean).join(" · ")}</span>}
      headerMenu={<EmailArrows at={i} n={emails.length} onGo={setI} />}
      noFooter={email.status !== "failed"}
      footerPrimary={
        <Button onClick={() => retry(email)}>
          <RotateCw />
          Retry
        </Button>
      }
      onSubmit={() => {}}
    >
      <EmailView email={email} sample={sample} />
    </RecordSheet>
  );
}

/** A send: its delivery log, and what was left out of it. */
export function SendSheet({ send: given, onClose }: { send: Send; onClose: () => void }) {
  const send = useNotices().sends.find((x) => x.id === given.id) ?? given;
  const [email, setEmail] = React.useState<number | null>(null);
  const rule = ruleOf(send.ruleId);
  const sent = send.emails.filter((e) => e.status === "delivered").length;
  const failed = send.emails.filter((e) => e.status !== "delivered").length;
  const held = send.leftOut.filter((l) => l.reason === "held");
  const skipped = send.leftOut.filter((l) => l.reason !== "held");
  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      fit={{ tables: [[240, 300, 120, 180]], rail: true }}
      editTitle={rule?.name ?? "Send"}
      createTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${fmtWhen(send.at)} · ${TRIGGER_LABEL[send.trigger]}${send.by ? ` · ${send.by}` : ""}`}</span>}
      onSubmit={() => {}}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Delivery log" flush>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-fp-table-header text-left">
                  <th className="text-left px-3 py-2.5 font-medium">Ship-tos</th>
                  <th className="text-left px-3 py-2.5 font-medium">To</th>
                  <th className="text-left px-3 py-2.5 font-medium">Status</th>
                  <th className="text-left px-3 py-2.5" aria-hidden />
                </tr>
              </thead>
              <tbody>
                {send.emails.map((e, i) => (
                  <tr key={e.id} className="h-11 border-b border-border last:border-b-0">
                    <td className="px-3 py-2">
                      {e.sections.length === 1 ? (
                        <ShiptoCell ids={[e.sections[0].shiptoId]} />
                      ) : (
                        <span className="flex flex-col">
                          <span>{customerOf(e.customerId).name}</span>
                          <span className="text-xs">
                            <ShiptoCell ids={e.sections.map((x) => x.shiptoId)} />
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {e.to.length ? (
                        <span className="break-all">{e.to[0]}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <EmailStatusPill status={e.status} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className="flex justify-end gap-1">
                        {e.status === "failed" && (
                          <Button variant="outline" size="xs" onClick={() => retry(e)}>
                            <RotateCw />
                            Retry
                          </Button>
                        )}
                        <Button variant="ghost" size="xs" onClick={() => setEmail(i)}>
                          View email
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SheetSection>
          {send.leftOut.length > 0 && (
            <SheetSection title="Left out" flush>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-fp-table-header text-left">
                    <th className="text-left px-3 py-2.5 font-medium">Ship-to</th>
                    <th className="text-left px-3 py-2.5 font-medium">Product</th>
                    <th className="text-left px-3 py-2.5 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {send.leftOut.map((l) => (
                    <tr key={l.rowId} className="h-11 border-b border-border last:border-b-0">
                      <td className="px-3 py-2">
                        <ShiptoCell ids={[l.shiptoId]} />
                      </td>
                      <td className="px-3 py-2">{productOf(l.productId).name}</td>
                      <td className="px-3 py-2">{l.reason === "held" ? "Held" : SKIP_LABEL[l.reason]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SheetSection>
          )}
        </div>
        <SheetRail>
          <SummaryCard title="Send">
            <dl className="flex flex-col">
              <RailRow variant="line" label="Ship-tos" value={send.shiptos.toLocaleString()} />
              <RailRow variant="line" label="Sent" value={sent.toLocaleString()} />
              <RailRow variant="line" label="Not sent" value={failed.toLocaleString()} />
              <RailRow variant="line" label="Held lines" value={held.length.toLocaleString()} />
              <RailRow variant="total" label="Skipped lines" value={skipped.length.toLocaleString()} />
            </dl>
          </SummaryCard>
        </SheetRail>
      </div>
      {email !== null && <EmailSheet emails={send.emails} start={email} onClose={() => setEmail(null)} />}
    </RecordSheet>
  );
}

/**
 * SEND NOW ASKS FIRST, WITH ITS IMPACT (Yash, 2026-12-15) — who it reaches,
 * how many prices moved since the last send, and what it leaves out.
 */
export function SendNowDialog({
  title,
  impact,
  action,
  onClose,
  onConfirm,
}: {
  title: string;
  impact: Impact | null;
  action: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const facts: [string, string][] = impact
    ? ([
        ["Ship-tos", impact.shiptos.toLocaleString()],
        ["Prices", impact.prices.toLocaleString()],
        impact.lastAt !== null ? [`Changed since ${fmtWhen(impact.lastAt)}`, impact.changed.toLocaleString()] : null,
        impact.held ? ["Held", impact.held.toLocaleString()] : null,
        impact.skipped ? ["Skipped, no price", impact.skipped.toLocaleString()] : null,
        impact.noRecipient ? ["Ship-tos with no recipient", impact.noRecipient.toLocaleString()] : null,
      ].filter(Boolean) as [string, string][])
    : [];
  return (
    <AlertDialog open={!!impact} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{impact ? `${plural(impact.emails, "email")} at today's price.` : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid grid-cols-3 gap-2">
          {facts.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5 rounded-md border border-border px-3 py-2">
              <dt className="order-last text-xs text-muted-foreground">{k}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={!impact?.emails} onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

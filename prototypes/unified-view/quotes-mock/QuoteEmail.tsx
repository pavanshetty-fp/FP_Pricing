import { Boxes, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RecordSheet } from "../RecordSheet";
import { RailCard } from "../SheetCards";
import {
  MONEY,
  RATE,
  customerName,
  printDate,
  priceQuote,
  productName,
  shiptoAddress,
  shiptoName,
  type Column,
  type Item,
  type MockQuote,
  type Part,
} from "./model";

/*
  THE QUOTE EMAIL (Yash, 2026-12-17) — what the customer gets. Every detail
  the live app's email has stays: the tenant, the title, the greeting and
  message, the quote's facts (quote, valid through, prepared for, delivery
  location), each product's pricing, the quote-wide fees, sales tax, the
  total, the notes and "Powered by". Only the subject and message are typed.

  PRICE PARTS decide the lines: a part included in price is folded into each
  product's Price; a part shown separately is its own line (rows) or column
  (columns). A quote-wide fee or sales tax included in price is spread over
  the quote's gallons. The total is always what the customer pays.
*/

const TENANT = "FleetPanda Fuels";

export const defaultSubject = (q: MockQuote) =>
  `Fuel quote ${q.no}${q.columns[0]?.shiptoId ? ` · ${shiptoName(q.template === "multiShipto" ? q.columns[0].shiptoId : q.shiptoId)}` : ""}`;
export const defaultBody = (q: MockQuote) =>
  [
    `Hello ${customerName(q.customerId) || "there"},`,
    "",
    `${TENANT} prepared a fuel price quote for you. Please review the pricing below.`,
  ].join("\n");
export const subjectOf = (q: MockQuote) => q.emailSubject ?? defaultSubject(q);
export const bodyOf = (q: MockQuote) => q.emailBody ?? defaultBody(q);

// ------------------------------------------------------------ the lines --

interface Line {
  key: string;
  label: string;
  rate: string;
  amount: number;
}
interface Group {
  key: string;
  title: string;
  sub: string;
  /** $/gal the customer pays — the whole net, with anything spread on it. */
  yourPrice: number;
  /** Price, then each part shown separately. */
  lines: Line[];
  /** For the columns layout: $/gal by part column key. */
  price: number;
  gal: number;
  galKnown: boolean;
  total: number;
}

/** Every line the email prints, worked out once for both layouts. */
export function emailOf(q: MockQuote) {
  const p = priceQuote(q);
  const sep = (part: Part) => q.parts[part] === "separate";
  const spread =
    (sep("quoteFees") ? 0 : p.quoteFeesTotal) +
    (sep("salesTax") ? 0 : p.salesTaxTotal);
  const perGalSpread = p.gallons > 0 ? spread / p.gallons : 0;
  const kinds: { part: Part; items: (c: Column) => Item[] }[] = [
    { part: "freight", items: (c) => c.freight },
    { part: "adders", items: (c) => c.adders },
    { part: "taxes", items: (c) => c.taxes },
    { part: "fees", items: (c) => c.fees },
  ];
  /* A product without a price yet stays out of the email. */
  const groups: Group[] = q.columns
    .flatMap((c, i) => (p.cols[i].priced ? [[c, i] as const] : []))
    .map(([c, i]) => {
      const cp = p.cols[i];
      let price = cp.base + perGalSpread;
      const lines: Line[] = [];
      if (cp.margin && sep("margin"))
        lines.push({
          key: "margin",
          label: "Margin",
          rate: `${RATE(cp.margin)} / gal`,
          amount: cp.margin * cp.gal,
        });
      else price += cp.margin;
      for (const k of kinds) {
        for (const it of k.items(c)) {
          const v = cp.each.get(it.id) ?? 0;
          if (sep(k.part)) {
            lines.push({
              key: it.id,
              label: it.name,
              rate: `${RATE(v)} / gal`,
              amount: v * cp.gal,
            });
          } else price += v;
        }
      }
      const somethingIn = price !== cp.base;
      lines.unshift({
        key: "price",
        label: somethingIn ? "Price" : "Base rate",
        rate: `${RATE(price)} / gal`,
        amount: price * cp.gal,
      });
      const title =
        q.template === "multiShipto"
          ? shiptoName(c.shiptoId)
          : productName(c.productId) || "Product";
      const sub = [
        q.template === "multiShipto" ? productName(c.productId) : "",
        c.topOff
          ? "Top-off"
          : cp.galKnown
            ? `${cp.gal.toLocaleString()} gal`
            : "Per gallon",
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        key: c.key,
        title,
        sub,
        yourPrice: cp.net + perGalSpread,
        lines,
        price,
        gal: cp.gal,
        galKnown: cp.galKnown,
        total: cp.total + perGalSpread * cp.gal,
      };
    });
  const quoteLines: Line[] = [
    ...(sep("quoteFees")
      ? p.quoteFees.map((f) => ({
          key: f.item.id,
          label: f.item.name,
          rate:
            f.item.unit === "percent" ? `${f.item.value}%` : MONEY(f.amount),
          amount: f.amount,
        }))
      : []),
    ...(sep("salesTax")
      ? p.salesTax.map((t) => ({
          key: t.item.id,
          label: t.item.name,
          rate:
            t.item.unit === "percent" ? `${t.item.value}%` : MONEY(t.amount),
          amount: t.amount,
        }))
      : []),
  ];
  return { p, groups, quoteLines };
}

// ---------------------------------------------------------------- parts --

function Mark({ small }: { small?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground ${small ? "size-5 [&_svg]:size-3" : "size-8 [&_svg]:size-4"}`}
    >
      <Boxes />
    </span>
  );
}

/** To and subject, as the inbox shows them. */
function Head({ q }: { q: MockQuote }) {
  return (
    <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-border px-4 py-3 text-sm">
      <dt className="text-muted-foreground">To</dt>
      <dd className="min-w-0 break-words">{q.email.trim() || "—"}</dd>
      <dt className="text-muted-foreground">Subject</dt>
      <dd className="min-w-0 break-words">{subjectOf(q) || "—"}</dd>
    </dl>
  );
}

function Paragraphs({ text, className }: { text: string; className?: string }) {
  const parts = text
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  return (
    <div className={`flex flex-col gap-3 ${className ?? ""}`}>
      {parts.map((x, i) => (
        <p key={i} className="whitespace-pre-line">
          {x}
        </p>
      ))}
    </div>
  );
}

function Facts({ q }: { q: MockQuote }) {
  const where =
    q.template === "multiShipto"
      ? q.columns
          .map((c) => shiptoName(c.shiptoId))
          .filter(Boolean)
          .join(", ")
      : [shiptoName(q.shiptoId), shiptoAddress(q.shiptoId)]
          .filter(Boolean)
          .join(" — ");
  const rows: [string, string][] = [
    ["Quote", q.no],
    ["Valid through", printDate(q.validThrough)],
    ["Prepared for", customerName(q.customerId) || "—"],
    ["Delivery location", where || "—"],
  ];
  return (
    <dl className="flex flex-col text-sm">
      {rows.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-b border-border py-2 last:border-b-0"
        >
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RowsPricing({ q }: { q: MockQuote }) {
  const { p, groups, quoteLines } = emailOf(q);
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="pb-2 text-left font-medium">Pricing</th>
          <th className="pb-2 text-right font-medium">Rate</th>
          <th className="pb-2 text-right font-medium">Amount</th>
        </tr>
      </thead>
      {groups.map((g) => (
        <tbody key={g.key}>
          <tr className="border-t border-border">
            <td colSpan={3} className="pt-4 pb-1">
              <span className="font-semibold">{g.title}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {g.sub}
              </span>
            </td>
          </tr>
          {g.lines.map((l) => (
            <tr key={l.key}>
              <td className="py-1.5 pr-3">{l.label}</td>
              <td className="py-1.5 text-right whitespace-nowrap text-muted-foreground">
                {l.rate}
              </td>
              <td className="py-1.5 pl-3 text-right whitespace-nowrap">
                {MONEY(l.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      ))}
      {quoteLines.length > 0 && (
        <tbody>
          <tr className="border-t border-border">
            <td colSpan={3} className="pt-4 pb-1 font-semibold">
              Quote
            </td>
          </tr>
          {quoteLines.map((l) => (
            <tr key={l.key}>
              <td className="py-1.5 pr-3">{l.label}</td>
              <td className="py-1.5 text-right whitespace-nowrap text-muted-foreground">
                {l.rate}
              </td>
              <td className="py-1.5 pl-3 text-right whitespace-nowrap">
                {MONEY(l.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      )}
      <tfoot>
        <tr className="border-t-2 border-foreground">
          <td className="pt-3 font-semibold">Total</td>
          <td className="pt-3 text-right text-xs text-muted-foreground">
            {p.galKnown ? `${p.gallons.toLocaleString()} gal` : "At 1 gal"}
          </td>
          <td className="pt-3 pl-3 text-right text-base font-semibold whitespace-nowrap">
            {MONEY(p.total)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

/** The whole email, as the customer reads it. */
export function QuoteEmailView({ q }: { q: MockQuote }) {
  return (
    <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-fp-surface-1a">
      <Head q={q} />
      <div className="bg-fp-surface-1a px-6 py-8">
        <article className="mx-auto flex max-w-[680px] flex-col gap-7 rounded-lg bg-fp-surface-1b px-8 py-8 text-foreground">
          <header className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Mark />
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{TENANT}</span>
                <span className="text-xs text-muted-foreground">
                  Texas, USA
                </span>
              </span>
            </span>
            <span className="text-xs text-muted-foreground">{q.no}</span>
          </header>
          <h2 className="text-2xl font-semibold">Your fuel price quote</h2>
          <Paragraphs text={bodyOf(q)} className="text-sm" />
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Quote summary</h3>
            <Facts q={q} />
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Pricing</h3>
            {q.columns.length ? (
              <RowsPricing q={q} />
            ) : (
              <p className="py-4 text-sm text-muted-foreground">
                No products on this quote yet.
              </p>
            )}
          </section>
          {q.notes.trim() && (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Notes</h3>
              <Paragraphs
                text={q.notes}
                className="text-sm text-muted-foreground"
              />
            </section>
          )}
          <footer className="flex flex-col items-center gap-1.5 pt-2 text-xs text-muted-foreground">
            Powered by
            <span className="flex items-center gap-1.5">
              <Mark small />
              <span className="font-semibold text-foreground">FleetPanda</span>
            </span>
          </footer>
        </article>
      </div>
    </div>
  );
}

/** The email for the 340px right column — each product's lines, then the quote's. */
function CompactEmail({ q }: { q: MockQuote }) {
  const { p, groups, quoteLines } = emailOf(q);
  const row = (l: Line) => (
    <div
      key={l.key}
      className="flex items-baseline justify-between gap-3 py-0.5 text-xs"
    >
      <span className="min-w-0 truncate">{l.label}</span>
      <span className="shrink-0 tabular-nums">{MONEY(l.amount)}</span>
    </div>
  );
  return (
    <div className="shrink-0 overflow-hidden rounded-lg border border-border">
      <Head q={q} />
      <div className="flex flex-col gap-3 bg-fp-surface-1b p-4">
        <span className="flex items-center gap-1.5">
          <Mark small />
          <span className="text-xs font-semibold">{TENANT}</span>
        </span>
        <span className="text-base font-semibold">Your fuel price quote</span>
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {bodyOf(q)
            .replace(/\s*\n\s*/g, " ")
            .trim()}
        </p>
        {groups.map((g) => (
          <div
            key={g.key}
            className="flex flex-col border-t border-border pt-2"
          >
            <span className="pb-1 text-sm font-medium">
              {g.title}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {g.sub}
              </span>
            </span>
            {g.lines.map(row)}
          </div>
        ))}
        {quoteLines.length > 0 && (
          <div className="flex flex-col border-t border-border pt-2">
            <span className="pb-1 text-sm font-medium">Quote</span>
            {quoteLines.map(row)}
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-border pt-2 text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{MONEY(p.total)}</span>
        </div>
      </div>
    </div>
  );
}

/** Preview iteration A — the email in the right column, with an expand. */
export function QuotePreviewCard({
  q,
  onExpand,
}: {
  q: MockQuote;
  onExpand: () => void;
}) {
  return (
    <RailCard
      title="Customer preview"
      action={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Full preview"
              onClick={onExpand}
            >
              <Eye />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Full preview</TooltipContent>
        </Tooltip>
      }
    >
      <div className="p-3">
        <CompactEmail q={q} />
      </div>
    </RailCard>
  );
}

/** The whole email in a sheet over the quote. */
export function QuoteEmailSheet({
  q,
  open,
  onOpenChange,
}: {
  q: MockQuote;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <RecordSheet
      open={open}
      level={2}
      onOpenChange={onOpenChange}
      mode="edit"
      width={960}
      editTitle={subjectOf(q)}
      createTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={
        <span className="text-sm text-muted-foreground">Customer preview</span>
      }
      onSubmit={() => {}}
    >
      <QuoteEmailView q={q} />
    </RecordSheet>
  );
}

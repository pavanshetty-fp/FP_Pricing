import * as React from "react";
import { toast } from "sonner";
import { Bell, CheckCheck, Copy, Eye, FileText, Fuel, History, Mail, MoreHorizontal, PauseCircle, Pencil, Power, RotateCw, Send as SendIcon, Trash2, Users } from "lucide-react";
import { AlertBanner, type BannerAlert } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pill } from "@/components/ui/pill";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { DASHBOARD_GROUND, Panel, StatTile } from "../DashboardParts";
import type { ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { StandardList } from "../StandardList";
import { TokenMultiSelect } from "../TokenMultiSelect";
import { NOW, fmtWhen, plural } from "./changeLog";
import { useChangeLog } from "./changeLogStore";
import { fitColumns } from "./fitColumns";
import { CountList, countText } from "./CountList";
import type { GroupDim } from "@/components/tables-layout";
import { goPricing } from "./pricingNav";
import { EmailSheet, EmailStatusPill, SendNowDialog, SendSheet, retry } from "./NoticeParts";
import { NoticeRuleSheet } from "./NoticeRuleSheet";
import { NoticeTemplateSheet } from "./NoticeTemplateSheet";
import { QuantityTemplateSheet } from "./NoticeQuantitySheet";
import { galOf, type QuantityTemplate } from "./noticeQuantity";
import { CURRENT_USER, CUSTOMERS, PRODUCTS, categoryOf, customerOf, shiptoOf, shiptosOfCustomer } from "./seed";
import {
  EMAIL_STATUS_LABEL,
  MODE_LABEL,
  TENANT_DECIMALS,
  TRIGGER_LABEL,
  addHold,
  approveHold,
  daysLabel,
  scheduleText,
  slotTimes,
  emailsOf,
  runRule,
  fmtClock,
  heldToday,
  holdMatches,
  impactOf,
  isToday,
  missingRecipients,
  nextSend,
  removeHold,
  rowsOf,
  saveRecipient,
  removeRecipient,
  scopeShiptos,
  sendNow,
  setRuleActive,
  templateOf,
  useNotices,
  useTenantCustomers,
  useSentSends,
  type Hold,
  type Impact,
  type NoticeEmail,
  type NoticeRule,
  type NoticeTemplate,
  type Recipient,
  type Send,
} from "./notices";

/*
  PRICE NOTICES — THE PAGES (Yash, 2026-12-15). Price notices is a rail item
  with its own sub-nav, the way Pricing setup is: Dashboard, Notice rules,
  Templates, Recipients, Holds, Sent notices. Every list is the shared list;
  every record opens in the shared RecordSheet.

  SENT NOTICES IS THE HISTORY (Yash, 2026-12-15) — one row per email that
  went out, filtered by customer, ship-to, rule or status; a row opens the
  email exactly as it was sent. A rule's History opens it filtered to the
  rule.
*/

/** A page to land on with its filter on — read once by the page. */
let landing: { key: string; facets: string[] } | null = null;
function go(key: string, facets: string[] = []) {
  landing = { key, facets };
  goPricing(key);
}
function useLanding(key: string) {
  const [apply] = React.useState(() => {
    if (landing?.key !== key) return undefined;
    const ids = landing.facets;
    landing = null;
    return { ids, n: Date.now() };
  });
  return apply;
}

const useCtx = () => {
  const log = useChangeLog();
  return React.useMemo(() => ({ rows: [...log.rows, ...log.tplRows], ents: log.entityMap }), [log.rows, log.tplRows, log.entityMap]);
};

const menuButton = (name: string) => (
  <DropdownMenuTrigger asChild>
    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} onClick={(e) => e.stopPropagation()}>
      <MoreHorizontal />
    </Button>
  </DropdownMenuTrigger>
);
const dash = <span className="text-muted-foreground">—</span>;

// -------------------------------------------------------------- dashboard --

export function NoticesDashboardScreen() {
  const n = useNotices();
  const ctx = useCtx();
  const sent = useSentSends(ctx);
  const [open, setOpen] = React.useState<Send | null>(null);
  const [dismissed, setDismissed] = React.useState<Set<string>>(new Set());

  const today = sent.filter((s) => isToday(s.at));
  const scheduled = n.sends.filter((s) => s.trigger === "scheduled" && s.at > NOW && isToday(s.at) && n.rules.find((r) => r.id === s.ruleId)?.active);
  const rows = [...today, ...scheduled].sort((a, b) => a.at - b.at);
  const emails = today.flatMap((s) => s.emails);
  const delivered = emails.filter((e) => e.status === "delivered");
  const shiptos = new Set(delivered.flatMap((e) => e.sections.map((x) => x.shiptoId))).size;
  const held = today.reduce((k, s) => k + s.leftOut.filter((l) => l.reason === "held").length, 0);
  const skipped = today.reduce((k, s) => k + s.leftOut.filter((l) => l.reason !== "held").length, 0);
  const notSent = emails.filter((e) => e.status !== "delivered").length;
  const noRecipient = new Set(n.rules.filter((r) => r.active).flatMap((r) => missingRecipients(r, n.recipients))).size;
  const next = n.rules.map((r) => ({ r, at: nextSend(r) })).filter((x) => x.at !== null).sort((a, b) => a.at! - b.at!);
  const nextAt = next[0]?.at ?? null;
  const nextRules = next.filter((x) => x.at === nextAt);

  const alerts = ([
    noRecipient > 0 && { id: "recipients", status: "warning" as const, tag: "Needs action", title: `${plural(noRecipient, "ship-to")} have no recipient`, onApply: () => go("pricing-notices-recipients") },
    notSent > 0 && { id: "not-sent", status: "warning" as const, tag: "Needs action", title: `${plural(notSent, "email")} not sent today`, onApply: () => go("pricing-notices-sent", [`status:${EMAIL_STATUS_LABEL.failed}`, `status:${EMAIL_STATUS_LABEL.noRecipient}`, "day:Today"]) },
    skipped > 0 && { id: "skipped", status: "caution" as const, tag: "Needs action", title: `${plural(skipped, "line")} skipped today, no price`, onApply: () => setOpen(today.find((s) => s.leftOut.some((l) => l.reason !== "held")) ?? null) },
    held > 0 && { id: "held", status: "info" as const, tag: "Held", title: `${plural(held, "line")} held for review`, onApply: () => go("pricing-notices-holds") },
  ] as (BannerAlert | false)[]).filter((a): a is BannerAlert => !!a && !dismissed.has(a.id));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      {alerts.length > 0 && <AlertBanner alerts={alerts} onDismiss={(id) => setDismissed((d) => new Set(d).add(id))} />}
      <div className={`flex flex-col gap-3 ${DASHBOARD_GROUND}`}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatTile label="Notices sent today" value={delivered.length.toLocaleString()} onOpen={() => go("pricing-notices-sent", ["day:Today", `status:${EMAIL_STATUS_LABEL.delivered}`])} />
          <StatTile label="Ship-tos notified today" value={shiptos.toLocaleString()} onOpen={() => go("pricing-notices-sent", ["day:Today", `status:${EMAIL_STATUS_LABEL.delivered}`])} />
          <StatTile label="Held today" value={held.toLocaleString()} onOpen={() => go("pricing-notices-holds")} />
          <StatTile
            label="Next send"
            value={nextAt ? fmtClock(nextAt) : "—"}
            note={nextAt ? nextRules.map((x) => x.r.name).join(", ") : undefined}
            onOpen={() => go("pricing-notices-rules")}
          />
        </div>
        <Panel title="Today's sends">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="text-left py-2 pr-3 font-medium">Time</th>
                <th className="text-left px-3 py-2 font-medium">Notice rule</th>
                <th className="text-left px-3 py-2 font-medium">Trigger</th>
                <th className="px-3 py-2 text-right font-medium">Ship-tos</th>
                <th className="px-3 py-2 text-right font-medium">Emails</th>
                <th className="text-left py-2 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const r = n.rules.find((x) => x.id === s.ruleId);
                const done = s.at <= NOW || s.trigger !== "scheduled";
                const heldN = s.leftOut.filter((l) => l.reason === "held").length;
                const failed = s.emails.filter((e) => e.status !== "delivered").length;
                const est = !done && r ? new Set(rowsOf(r, ctx.rows).map((x) => x.shiptoId)).size : 0;
                return (
                  <tr
                    key={s.id}
                    className={`h-12 border-b border-border last:border-b-0 ${done ? "cursor-pointer hover:bg-accent/50" : ""}`}
                    onClick={done ? () => setOpen(s) : undefined}
                  >
                    <td className="py-2 pr-3 tabular-nums">{fmtClock(s.at)}</td>
                    <td className="px-3 py-2">
                      <span className="flex flex-col">
                        <span className="font-medium">{r?.name}</span>
                        <span className="text-xs text-muted-foreground">{r?.code}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2">{TRIGGER_LABEL[s.trigger]}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{(done ? s.shiptos : est).toLocaleString()}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{done ? s.emails.filter((e) => e.status !== "noRecipient").length.toLocaleString() : "—"}</td>
                    <td className="py-2 pl-3">
                      {!done ? (
                        <Pill>Scheduled</Pill>
                      ) : failed ? (
                        <Pill kind="critical">{`${failed} not sent`}</Pill>
                      ) : heldN ? (
                        <Pill kind="caution">{`${heldN} held`}</Pill>
                      ) : (
                        <Pill kind="success">Sent</Pill>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      </div>
      {open && <SendSheet send={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ----------------------------------------------------------- notice rules --

type RKey = "rule" | "customers" | "shiptos" | "products" | "sends" | "recipients" | "next" | "quantity" | "template" | "status" | "actions";
const RULE_COLUMNS: ListColumn<RKey>[] = [
  { key: "rule", label: "Notice rule", width: 240, sortable: true },
  { key: "customers", label: "Customers", width: 200, sortable: true },
  { key: "shiptos", label: "Ship-tos", width: 140, sortable: true },
  { key: "products", label: "Products", width: 120, sortable: true },
  { key: "sends", label: "Sends", width: 170, sortable: true },
  { key: "recipients", label: "Recipients", width: 130, sortable: true },
  { key: "next", label: "Next send", width: 170, sortable: true },
  { key: "quantity", label: "Quantity template", width: 170, sortable: true },
  { key: "template", label: "Email template", width: 160, sortable: true },
  { key: "status", label: "Status", width: 110, sortable: true },
  { key: "actions", label: "", width: 44 },
];

type RuleOpen = { id: string | null; from?: Omit<NoticeRule, "id" | "code" | "createdAt" | "audit"> };

export function NoticeRulesScreen() {
  const n = useNotices();
  const ctx = useCtx();
  const [open, setOpen] = React.useState<RuleOpen | null>(null);
  const [session, setSession] = React.useState(0);
  const [preview, setPreview] = React.useState<NoticeEmail[] | null>(null);
  const [confirm, setConfirm] = React.useState<{ rule: NoticeRule; impact: Impact } | null>(null);
  const openRule = (o: RuleOpen | null) => {
    setSession((k) => k + 1);
    setOpen(o);
  };

  const stats = React.useMemo(() => {
    const m = new Map<string, { shiptos: number; prices: number; products: number }>();
    for (const r of n.rules) {
      const rows = rowsOf(r, ctx.rows);
      m.set(r.id, { shiptos: new Set(rows.map((x) => x.shiptoId)).size, prices: rows.length, products: new Set(rows.map((x) => x.productId)).size });
    }
    return m;
  }, [n.rules, ctx.rows]);
  const missing = (r: NoticeRule) => missingRecipients(r, n.recipients).length;

  const text = (r: NoticeRule, key: RKey): string => {
    const s = stats.get(r.id)!;
    switch (key) {
      case "rule":
        return r.name;
      case "customers":
        return r.scope.length === 1 ? customerOf(r.scope[0].customerId).name : plural(r.scope.length, "customer");
      case "shiptos":
        return plural(s.shiptos, "ship-to");
      case "products":
        return plural(s.products, "product");
      case "sends":
        return scheduleText(r);
      case "recipients":
        return missing(r) ? `${missing(r)} missing` : "All set";
      case "next": {
        const t = nextSend(r);
        return t ? fmtWhen(t) : "—";
      }
      case "template":
        return templateOf(r.templateId).name;
      case "quantity":
        return (r.quantityTemplateId && n.quantityTemplates.find((t) => t.id === r.quantityTemplateId)?.name) || `Custom · ${galOf(r.quantity.gallons)}`;
      case "status":
        return r.active ? "Active" : "Inactive";
      default:
        return "";
    }
  };
  /* SENDS FITS WHAT IT SHOWS (Yash, 2026-12-17) — the first slot's times over
     its days, not the whole schedule on one line (that made it far too wide). */
  const linesOf = (r: NoticeRule, k: RKey) =>
    k === "sends" ? [slotTimes(r.schedule[0]), [daysLabel(r.schedule[0].days), r.schedule.length > 1 && `+${r.schedule.length - 1}`].filter(Boolean).join(" ")] : [text(r, k)];
  const columns = React.useMemo(() => fitColumns(RULE_COLUMNS, n.rules, linesOf, ["status"]), [n.rules, n.quantityTemplates, stats]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = (["status", "recipients", "template"] as const).map((key) => ({
    key,
    label: RULE_COLUMNS.find((c) => c.key === key)!.label,
    options: [...new Set(n.rules.map((r) => (key === "recipients" ? (missing(r) ? "Missing" : "All set") : text(r, key))))].sort(),
  }));

  return (
    <>
      <StandardList<NoticeRule, RKey>
        rows={n.rules}
        columns={columns}
        rowId={(r) => r.id}
        text={text}
        sortValue={(r, key) => (key === "next" ? (nextSend(r) ?? Infinity) : key === "shiptos" ? stats.get(r.id)!.shiptos : key === "products" ? stats.get(r.id)!.products : undefined)}
        renderCell={(r, key) => {
          const s = stats.get(r.id)!;
          if (key === "rule")
            return (
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{r.name}</span>
                <span className="text-xs text-muted-foreground">{r.code}</span>
              </span>
            );
          if (key === "shiptos")
            return (
              <span className="flex flex-col">
                <span>{plural(s.shiptos, "ship-to")}</span>
                <span className="text-xs text-muted-foreground">{plural(s.prices, "price")}</span>
              </span>
            );
          if (key === "sends")
            return (
              <span className="flex flex-col" title={scheduleText(r)}>
                <span>{slotTimes(r.schedule[0])}</span>
                <span className="text-xs text-muted-foreground">{[daysLabel(r.schedule[0].days), r.schedule.length > 1 && `+${r.schedule.length - 1}`].filter(Boolean).join(" ")}</span>
              </span>
            );
          if (key === "recipients") return missing(r) ? <Pill kind="caution">{`${missing(r)} missing`}</Pill> : <span className="text-muted-foreground">All set</span>;
          if (key === "status") return r.active ? <Pill kind="success">Active</Pill> : <Pill>Inactive</Pill>;
          const t = text(r, key);
          return t === "—" ? dash : <span className="block truncate" title={t}>{t}</span>;
        }}
        rowMenu={(r) => (
          <DropdownMenu>
            {menuButton(r.name)}
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => openRule({ id: r.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  const now = sentPreview(r, ctx, n);
                  if (now.length) setPreview(now);
                  else toast.message(`${r.name} has no email to preview`);
                }}
              >
                <Eye />
                Preview email
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => go("pricing-notices-sent", [`rule:${r.name}`])}>
                <History />
                History
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!r.active} onSelect={() => setConfirm({ rule: r, impact: impactOf(r, ctx, n.holds) })}>
                <SendIcon />
                Send now
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  const { id: _i, code: _c, createdAt: _a, audit: _u, ...rest } = r;
                  openRule({ id: null, from: { ...rest, name: `${r.name} (copy)` } });
                }}
              >
                <Copy />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                variant={r.active ? "destructive" : "default"}
                onSelect={() => {
                  setRuleActive(r.id, !r.active, CURRENT_USER);
                  toast.success(`${r.name} ${r.active ? "deactivated" : "activated"}`);
                }}
              >
                <Power />
                {r.active ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(r, f) => [f === "recipients" ? (missing(r) ? "Missing" : "All set") : text(r, f as RKey)]}
        groupDims={[
          { key: "template", label: "Email template", hides: "template", valuesOf: (r: NoticeRule) => [text(r, "template")] },
          { key: "status", label: "Status", hides: "status", valuesOf: (r: NoticeRule) => [text(r, "status")] },
          { key: "recipients", label: "Recipients", valuesOf: (r: NoticeRule) => [missing(r) ? "Missing" : "All set"] },
        ]}
        storageKey="pricing-notice-rules"
        noun="notice rules"
        nounOne="notice rule"
        searchPlaceholder="Search notice rules…"
        ctaLabel="Create notice rule"
        onCreate={() => openRule({ id: null })}
        onOpen={(r) => openRule({ id: r.id })}
        openLabel={(r) => `Open ${r.name}`}
        emptyIcon={<Bell />}
      />
      {open && <NoticeRuleSheet key={`${session}:${open.id ?? "new"}`} id={open.id} from={open.from} onClose={() => setOpen(null)} onOpen={(id) => openRule({ id })} />}
      {preview && <EmailSheet emails={preview} start={0} level={1} onClose={() => setPreview(null)} />}
      <SendNowDialog
        title={`Send ${confirm?.rule.name ?? ""} now?`}
        impact={confirm?.impact ?? null}
        action={confirm ? `Send ${plural(confirm.impact.emails, "email")}` : "Send"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const s = sendNow(confirm.rule.id, ctx, CURRENT_USER);
          toast.success(`${confirm.rule.name}: ${plural(s.emails.filter((e) => e.status === "delivered").length, "email")} sent`);
          setConfirm(null);
        }}
      />
    </>
  );
}

/** The emails a rule would send now. */
function sentPreview(r: NoticeRule, ctx: ReturnType<typeof useCtx>, n: ReturnType<typeof useNotices>) {
  return impactEmails(r, ctx, n).filter((e) => e.status !== "noRecipient");
}
function impactEmails(r: NoticeRule, ctx: ReturnType<typeof useCtx>, n: ReturnType<typeof useNotices>) {
  const run = runRule(r, ctx.rows, ctx.ents, n.holds, NOW);
  return emailsOf(r, run, { recipients: n.recipients, template: templateOf(r.templateId), overrides: n.reps, sendId: "preview", t: NOW });
}

// -------------------------------------------------------------- templates --

type TKey = "template" | "margin" | "fee" | "tax" | "freight" | "adders" | "decimals" | "used" | "updated" | "actions";
const TEMPLATE_COLUMNS: ListColumn<TKey>[] = [
  { key: "template", label: "Template", width: 200, sortable: true },
  { key: "margin", label: "Margin", width: 140, sortable: true },
  { key: "fee", label: "Fee", width: 140, sortable: true },
  { key: "tax", label: "Taxes", width: 140, sortable: true },
  { key: "freight", label: "Freight", width: 140, sortable: true },
  { key: "adders", label: "Adders", width: 140, sortable: true },
  { key: "decimals", label: "Decimals", width: 110, sortable: true },
  { key: "used", label: "Used by", width: 100, sortable: true },
  { key: "updated", label: "Updated", width: 190, sortable: true },
  { key: "actions", label: "", width: 44 },
];

export function NoticeTemplatesScreen() {
  const n = useNotices();
  const [open, setOpen] = React.useState<{ id: string | null } | null>(null);
  const part = (t: NoticeTemplate, p: "margin" | "fee" | "tax" | "freight" | "adders") => {
    const m = t.parts[p];
    if (m === "separate" && p === "fee") return t.feeColumns === "each" ? "Show individually" : "Show total";
    if (m === "separate" && p === "tax") return t.taxColumns === "each" ? "Show individually" : "Show total";
    return MODE_LABEL[m];
  };
  const text = (t: NoticeTemplate, key: TKey): string => {
    switch (key) {
      case "template":
        return t.name;
      case "margin":
      case "fee":
      case "tax":
      case "freight":
      case "adders":
        return part(t, key);
      case "decimals":
        return t.decimals === null ? `Tenant (${TENANT_DECIMALS})` : String(t.decimals);
      case "used":
        return plural(n.rules.filter((r) => r.templateId === t.id).length, "rule");
      case "updated":
        return `${fmtWhen(t.editedAt)} · ${t.editedBy}`;
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(TEMPLATE_COLUMNS, n.templates, (t, k) => [text(t, k)], []), [n.templates, n.rules]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <StandardList<NoticeTemplate, TKey>
        rows={n.templates}
        columns={columns}
        rowId={(t) => t.id}
        text={text}
        sortValue={(t, key) => (key === "updated" ? t.editedAt : undefined)}
        renderCell={(t, key) => {
          if (key === "template")
            return (
              <span className="flex items-center gap-2">
                <span className="truncate font-medium">{t.name}</span>
                {t.isDefault && <Pill>Default</Pill>}
              </span>
            );
          const v = text(t, key);
          return v === MODE_LABEL.hide || v === MODE_LABEL.include ? <span className="text-muted-foreground">{v}</span> : v;
        }}
        rowMenu={(t) => (
          <DropdownMenu>
            {menuButton(t.name)}
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: t.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={[]}
        facetValues={() => []}
        storageKey="pricing-notice-templates"
        noun="email templates"
        nounOne="email template"
        searchPlaceholder="Search email templates…"
        ctaLabel="Create email template"
        onCreate={() => setOpen({ id: null })}
        onOpen={(t) => setOpen({ id: t.id })}
        openLabel={(t) => `Open ${t.name}`}
        emptyIcon={<FileText />}
      />
      {open && <NoticeTemplateSheet key={open.id ?? "new"} id={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}

// ----------------------------------------------------- quantity templates --

type QKey = "template" | "products" | "quantity" | "terminal" | "used" | "updated" | "actions";
const QUANTITY_COLUMNS: ListColumn<QKey>[] = [
  { key: "template", label: "Template", width: 200, sortable: true },
  { key: "products", label: "Product categories", width: 180, sortable: true },
  { key: "quantity", label: "Quantity", width: 170, sortable: true },
  { key: "terminal", label: "Benchmark terminal", width: 200, sortable: true },
  { key: "used", label: "Used by", width: 100, sortable: true },
  { key: "updated", label: "Updated", width: 190, sortable: true },
  { key: "actions", label: "", width: 44 },
];

/** QUANTITY TEMPLATES (Yash, 2026-12-23) — the load a notice prices, by
 *  product category: gallons and benchmark terminal. */
export function QuantityTemplatesScreen() {
  const n = useNotices();
  const [open, setOpen] = React.useState<{ id: string | null } | null>(null);
  const cats = (t: QuantityTemplate) => [...new Set(t.rows.map((r) => categoryOf(r.categoryId).name))];
  const terminals = (t: QuantityTemplate) => [...new Set(t.rows.map((r) => r.terminal).filter(Boolean))];
  const text = (t: QuantityTemplate, key: QKey): string => {
    switch (key) {
      case "template":
        return t.name;
      case "products":
        return countText(cats(t), "category", "categories");
      case "quantity": {
        const g = t.rows.map((r) => r.gallons);
        const [lo, hi] = [Math.min(...g), Math.max(...g)];
        return lo === hi ? galOf(lo) : `${lo.toLocaleString()} – ${galOf(hi)}`;
      }
      case "terminal":
        return countText(terminals(t), "terminal");
      case "used":
        return plural(n.rules.filter((r) => r.quantityTemplateId === t.id).length, "rule");
      case "updated":
        return `${fmtWhen(t.editedAt)} · ${t.editedBy}`;
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(QUANTITY_COLUMNS, n.quantityTemplates, (t, k) => [text(t, k)], []), [n.quantityTemplates, n.rules]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <StandardList<QuantityTemplate, QKey>
        rows={n.quantityTemplates}
        columns={columns}
        rowId={(t) => t.id}
        text={text}
        sortValue={(t, key) => (key === "updated" ? t.editedAt : key === "quantity" ? Math.min(...t.rows.map((r) => r.gallons)) : undefined)}
        renderCell={(t, key) =>
          key === "template" ? (
            <span className="truncate font-medium">{t.name}</span>
          ) : key === "products" ? (
            <CountList items={cats(t)} one="category" many="categories" title="Product categories" />
          ) : key === "terminal" ? (
            <CountList items={terminals(t)} one="terminal" title="Benchmark terminals" />
          ) : (
            text(t, key)
          )
        }
        rowMenu={(t) => (
          <DropdownMenu>
            {menuButton(t.name)}
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: t.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={[]}
        facetValues={() => []}
        storageKey="pricing-notice-quantity-templates"
        noun="quantity templates"
        nounOne="quantity template"
        searchPlaceholder="Search quantity templates…"
        ctaLabel="Create quantity template"
        onCreate={() => setOpen({ id: null })}
        onOpen={(t) => setOpen({ id: t.id })}
        openLabel={(t) => `Open ${t.name}`}
        emptyIcon={<Fuel />}
      />
      {open && <QuantityTemplateSheet key={open.id ?? "new"} id={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}

// ------------------------------------------------------------- recipients --

type PKey = "recipient" | "customer" | "shipto" | "email" | "phone" | "rules" | "actions";
const RECIPIENT_COLUMNS: ListColumn<PKey>[] = [
  { key: "recipient", label: "Recipient", width: 180, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "shipto", label: "Ship-to", width: 240, sortable: true },
  { key: "email", label: "Email", width: 260, sortable: true },
  { key: "phone", label: "Phone", width: 140, sortable: true },
  { key: "rules", label: "Notice rules", width: 120, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const CUSTOMER_LEVEL = "Customer level";

export function NoticeRecipientsScreen() {
  const n = useNotices();
  const [open, setOpen] = React.useState<{ id: string | null; customerId?: string; shiptoId?: string | null } | null>(null);
  const rulesOf = (r: Recipient) => n.rules.filter((x) => x.scope.some((s) => s.customerId === r.customerId && (r.shiptoId === null || scopeShiptos(s).includes(r.shiptoId)))).length;
  const text = (r: Recipient, key: PKey): string => {
    switch (key) {
      case "recipient":
        return r.name;
      case "customer":
        return customerOf(r.customerId).name;
      case "shipto":
        return r.shiptoId ? shiptoOf(r.shiptoId).name : CUSTOMER_LEVEL;
      case "email":
        return r.email;
      case "phone":
        return r.phone;
      case "rules":
        return plural(rulesOf(r), "rule");
      default:
        return "";
    }
  };
  const missing = React.useMemo(() => {
    const ids = new Set(n.rules.filter((r) => r.active).flatMap((r) => missingRecipients(r, n.recipients)));
    return [...ids];
  }, [n.rules, n.recipients]);
  const [dismissed, setDismissed] = React.useState(false);
  const [apply, setApply] = React.useState<{ ids: string[]; n: number } | undefined>(undefined);
  const columns = React.useMemo(() => fitColumns(RECIPIENT_COLUMNS, n.recipients.slice(0, 50), (r, k) => [text(r, k)], []), [n.recipients]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = [
    { key: "customer", label: "Customer", options: [...new Set(n.recipients.map((r) => text(r, "customer")))].sort() },
    { key: "level", label: "Level", options: [CUSTOMER_LEVEL, "Ship-to"] },
  ];
  const banner =
    missing.length && !dismissed ? (
      <AlertBanner
        onDismiss={() => setDismissed(true)}
        alerts={[
          {
            id: "missing",
            status: "warning",
            tag: "Needs action",
            title: `${plural(missing.length, "ship-to")} in active notice rules have no recipient`,
            count: missing.length,
            onApply: () => setApply({ ids: [...new Set(missing.map((id) => `customer:${customerOf(shiptoOf(id).customerId).name}`))], n: Date.now() }),
            items: missing.map((id) => ({
              onApply: () => setApply({ ids: [`customer:${customerOf(shiptoOf(id).customerId).name}`], n: Date.now() }),
              id,
              title: shiptoOf(id).name,
              detail: `${customerOf(shiptoOf(id).customerId).name} · ${shiptoOf(id).address}`,
              action: (
                <Button variant="outline" size="xs" onClick={() => setOpen({ id: null, customerId: shiptoOf(id).customerId, shiptoId: id })}>
                  Add recipient
                </Button>
              ),
            })),
          },
        ]}
      />
    ) : undefined;
  return (
    <>
      <StandardList<Recipient, PKey>
        rows={n.recipients}
        columns={columns}
        rowId={(r) => r.id}
        text={text}
        renderCell={(r, key) => (key === "shipto" && !r.shiptoId ? <Pill>{CUSTOMER_LEVEL}</Pill> : text(r, key))}
        rowMenu={(r) => (
          <DropdownMenu>
            {menuButton(r.name)}
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: r.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  removeRecipient(r.id);
                  toast.success(`${r.name} removed`);
                }}
              >
                <Trash2 />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(r, f) => [f === "level" ? (r.shiptoId ? "Ship-to" : CUSTOMER_LEVEL) : text(r, f as PKey)]}
        banner={banner}
        applyFacets={apply}
        groupDims={[
          { key: "customer", label: "Customer", hides: "customer", valuesOf: (r: Recipient) => [text(r, "customer")] },
          { key: "level", label: "Level", valuesOf: (r: Recipient) => [r.shiptoId ? "Ship-to" : CUSTOMER_LEVEL] },
        ]}
        storageKey="pricing-notice-recipients"
        noun="recipients"
        nounOne="recipient"
        searchPlaceholder="Search recipients…"
        ctaLabel="Create recipient"
        onCreate={() => setOpen({ id: null })}
        onOpen={(r) => setOpen({ id: r.id })}
        openLabel={(r) => `Open ${r.name}`}
        emptyIcon={<Users />}
      />
      {open && <RecipientSheet key={open.id ?? `new:${open.shiptoId ?? ""}`} {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

function RecipientSheet({ id, customerId, shiptoId, onClose }: { id: string | null; customerId?: string; shiptoId?: string | null; onClose: () => void }) {
  const n = useNotices();
  const tenantCustomers = useTenantCustomers();
  const creating = id === null;
  const [start] = React.useState<Omit<Recipient, "id">>(() => {
    const r = n.recipients.find((x) => x.id === id);
    return r ?? { customerId: customerId ?? "", shiptoId: shiptoId ?? null, name: "", email: "", phone: "" };
  });
  const [d, setD] = React.useState(start);
  const saveState = useDraftSaveState(d, !creating);
  React.useEffect(() => {
    if (creating) return;
    const t = window.setTimeout(() => {
      if (JSON.stringify(d) === JSON.stringify(start) || !d.name.trim() || !d.email.trim()) return;
      saveRecipient({ ...d, id: id! });
    }, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const sts = d.customerId ? shiptosOfCustomer(d.customerId) : [];
  const missing = [
    !d.customerId && { key: "customer", label: "Select a customer", target: "rcp-details" },
    !d.name.trim() && { key: "name", label: "Enter a name", target: "rcp-details" },
    !/^\S+@\S+\.\S+$/.test(d.email) && { key: "email", label: "Enter an email", target: "rcp-details" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];
  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      size="form"
      createTitle="Create recipient"
      editTitle={d.name || "Recipient"}
      createAction="Create recipient"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={creating ? undefined : <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">Price notices</span>}
      onSubmit={() => {
        if (missing.length) return;
        const r = saveRecipient({ ...d, name: d.name.trim(), email: d.email.trim() });
        toast.success(`${r.name} added`);
        onClose();
      }}
    >
      <SheetSection title="Details" id="rcp-details">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Customer" required>
            <Combobox
              className="w-full"
              value={d.customerId ? customerOf(d.customerId).name : ""}
              options={tenantCustomers.map((c) => c.name)}
              placeholder="Select customer"
              onValueChange={(name) => setD((x) => ({ ...x, customerId: CUSTOMERS.find((c) => c.name === name)?.id ?? "", shiptoId: null }))}
              aria-label="Customer"
            />
          </SheetField>
          <SheetField label="Ship-to">
            <Combobox
              className="w-full"
              value={d.shiptoId ? shiptoOf(d.shiptoId).name : CUSTOMER_LEVEL}
              options={[CUSTOMER_LEVEL, ...sts.map((st) => st.name)]}
              disabled={!d.customerId}
              onValueChange={(name) => setD((x) => ({ ...x, shiptoId: sts.find((st) => st.name === name)?.id ?? null }))}
              aria-label="Ship-to"
            />
          </SheetField>
          <SheetField label="Name" required>
            <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder="Enter name" />
          </SheetField>
          <SheetField label="Phone">
            <Input value={d.phone} onChange={(e) => setD((x) => ({ ...x, phone: e.target.value }))} placeholder="Enter phone" />
          </SheetField>
          <div className="col-span-2">
            <SheetField label="Email" required>
              <Input type="email" value={d.email} onChange={(e) => setD((x) => ({ ...x, email: e.target.value }))} placeholder="Enter email" />
            </SheetField>
          </div>
        </div>
      </SheetSection>
    </RecordSheet>
  );
}

// ------------------------------------------------------------------ holds --

type HKey = "hold" | "reason" | "lasts" | "shiptos" | "held" | "added" | "status" | "actions";
const HOLD_COLUMNS: ListColumn<HKey>[] = [
  { key: "hold", label: "Hold", width: 300, sortable: true },
  { key: "reason", label: "Reason", width: 300, sortable: true },
  { key: "lasts", label: "Lasts", width: 190, sortable: true },
  { key: "shiptos", label: "Ship-tos", width: 100, sortable: true },
  { key: "held", label: "Held today", width: 110, sortable: true },
  { key: "added", label: "Added", width: 190, sortable: true },
  { key: "status", label: "Status", width: 110, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const LASTS_LABEL = { nextUpdate: "Until the next price update", removed: "Until removed" } as const;
const HOLD_STATUS = { active: "Active", approved: "Approved", removed: "Removed" } as const;

export function NoticeHoldsScreen() {
  const n = useNotices();
  const log = useChangeLog();
  const ctx = useCtx();
  const sent = useSentSends(ctx);
  const [creating, setCreating] = React.useState(false);
  const [confirm, setConfirm] = React.useState<{ hold: Hold; impact: Impact } | null>(null);
  const name = (id: string) => log.entityMap.get(id)?.name ?? id;
  const scopeText = (h: Hold) =>
    [h.rateTypes.length ? h.rateTypes.map(name).join(", ") : "All rate types", h.markets.length ? h.markets.map(name).join(", ") : "All markets", h.products.length ? h.products.map((p) => PRODUCTS.find((x) => x.id === p)?.name ?? p).join(", ") : "All products"].join(" · ");
  /* Each part prints its name, or its count when it is several. */
  const holdParts = (h: Hold) => [
    { names: h.rateTypes.map(name), one: "rate type", none: "All rate types" },
    { names: h.markets.map(name), one: "market", none: "All markets" },
    { names: h.products.map((p) => PRODUCTS.find((x) => x.id === p)?.name ?? p), one: "product", none: "All products" },
  ];
  const shiptosOf = (h: Hold) => new Set(ctx.rows.filter((r) => r.configured && holdMatches({ ...h, status: "active" }, r)).map((r) => r.shiptoId)).size;
  const text = (h: Hold, key: HKey): string => {
    switch (key) {
      case "hold":
        return scopeText(h);
      case "reason":
        return h.reason;
      case "lasts":
        return LASTS_LABEL[h.lasts];
      case "shiptos":
        return shiptosOf(h).toLocaleString();
      case "held":
        return heldToday(sent, h.id).toLocaleString();
      case "added":
        return `${fmtWhen(h.addedAt)} · ${h.addedBy}`;
      case "status":
        return HOLD_STATUS[h.status];
      default:
        return "";
    }
  };
  /* WHAT APPROVING SENDS — every active rule's held lines for this hold, now. */
  const approveImpact = (h: Hold): Impact => {
    const only = (r: (typeof ctx.rows)[number]) => holdMatches(h, r);
    const others = n.holds.filter((x) => x.id !== h.id);
    const parts = n.rules.filter((r) => r.active).map((r) => impactOf(r, ctx, others, only));
    return parts.reduce<Impact>(
      (a, b) => ({ emails: a.emails + b.emails, shiptos: a.shiptos + b.shiptos, prices: a.prices + b.prices, held: a.held + b.held, skipped: a.skipped + b.skipped, noRecipient: a.noRecipient + b.noRecipient, changed: 0, lastAt: null }),
      { emails: 0, shiptos: 0, prices: 0, held: 0, skipped: 0, noRecipient: 0, changed: 0, lastAt: null }
    );
  };
  const columns = React.useMemo(() => fitColumns(HOLD_COLUMNS, n.holds, (h, k) => [k === "hold" ? holdParts(h).map((p) => countText(p.names, p.one, undefined, p.none)).join(" · ") : text(h, k)], ["status"]), [n.holds, sent]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <StandardList<Hold, HKey>
        rows={n.holds}
        columns={columns}
        rowId={(h) => h.id}
        text={text}
        sortValue={(h, key) => (key === "added" ? h.addedAt : key === "shiptos" ? shiptosOf(h) : key === "held" ? heldToday(sent, h.id) : undefined)}
        renderCell={(h, key) => {
          if (key === "status") return <Pill kind={h.status === "active" ? "caution" : h.status === "approved" ? "success" : "neutral"}>{HOLD_STATUS[h.status]}</Pill>;
          if (key === "hold")
            return (
              <span className="block truncate">
                {holdParts(h).map((p, i) => (
                  <React.Fragment key={p.one}>
                    {i > 0 && " · "}
                    <CountList one={p.one} none={p.none} title={`Held ${p.one}s`} items={p.names} />
                  </React.Fragment>
                ))}
              </span>
            );
          const t = text(h, key);
          return <span className="block truncate" title={t}>{t}</span>;
        }}
        rowMenu={(h) =>
          h.status === "active" ? (
            <DropdownMenu>
              {menuButton(scopeText(h))}
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={() => setConfirm({ hold: h, impact: approveImpact(h) })}>
                  <CheckCheck />
                  Approve
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    removeHold(h.id);
                    toast.success("Hold removed");
                  }}
                >
                  <Trash2 />
                  Remove hold
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
        facets={[{ key: "status", label: "Status", options: Object.values(HOLD_STATUS) }]}
        facetValues={(h) => [HOLD_STATUS[h.status]]}
        groupDims={[{ key: "status", label: "Status", hides: "status", order: Object.values(HOLD_STATUS), valuesOf: (h: Hold) => [HOLD_STATUS[h.status]] }]}
        storageKey="pricing-notice-holds"
        noun="holds"
        nounOne="hold"
        searchPlaceholder="Search holds…"
        ctaLabel="Create hold"
        onCreate={() => setCreating(true)}
        openLabel={(h) => `Open ${scopeText(h)}`}
        emptyIcon={<PauseCircle />}
      />
      {creating && <HoldSheet onClose={() => setCreating(false)} />}
      <SendNowDialog
        title="Approve this hold?"
        impact={confirm?.impact ?? null}
        action={confirm ? `Approve and send ${plural(confirm.impact.emails, "email")}` : "Approve"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const sends = approveHold(confirm.hold.id, ctx, CURRENT_USER);
          toast.success(`Hold approved · ${plural(sends.reduce((k, s) => k + s.emails.filter((e) => e.status === "delivered").length, 0), "email")} sent`);
          setConfirm(null);
        }}
      />
    </>
  );
}

function HoldSheet({ onClose }: { onClose: () => void }) {
  const log = useChangeLog();
  const ents = log.entities;
  const rateTypes = ents.filter((e) => e.setting === "rateType");
  const markets = ents.filter((e) => e.setting === "market");
  const [d, setD] = React.useState<{ rateTypes: string[]; markets: string[]; products: string[]; lasts: Hold["lasts"]; reason: string }>({ rateTypes: [], markets: [], products: [], lasts: "nextUpdate", reason: "" });
  const byName = <T extends { id: string; name: string }>(xs: T[], names: string[]) => xs.filter((x) => names.includes(x.name)).map((x) => x.id);
  const shiptos = React.useMemo(
    () => new Set(log.rows.filter((r) => r.configured && holdMatches({ ...d, id: "", addedAt: 0, addedBy: "", status: "active" }, r)).map((r) => r.shiptoId)).size,
    [d, log.rows]
  );
  const missing = [!d.reason.trim() && { key: "reason", label: "Enter a reason", target: "hold-details" }].filter(Boolean) as { key: string; label: string; target: string }[];
  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="form"
      createTitle="Create hold"
      editTitle=""
      createAction="Create hold"
      showCancel={false}
      pending={missing}
      footerAside={<span className="text-sm text-muted-foreground">{`${plural(shiptos, "ship-to")} held`}</span>}
      headerSubtitle={<span className="text-sm text-muted-foreground">Price notices</span>}
      onSubmit={() => {
        if (missing.length) return;
        addHold({ ...d, reason: d.reason.trim(), addedBy: CURRENT_USER });
        toast.success(`Hold created · ${plural(shiptos, "ship-to")} held`);
        onClose();
      }}
    >
      <SheetSection title="Hold" id="hold-details">
        <SheetField label="Rate types">
          <TokenMultiSelect options={rateTypes.map((e) => e.name)} value={rateTypes.filter((e) => d.rateTypes.includes(e.id)).map((e) => e.name)} onChange={(v) => setD((x) => ({ ...x, rateTypes: byName(rateTypes, v) }))} addLabel="All rate types" searchPlaceholder="Search rate types…" />
        </SheetField>
        <SheetField label="Markets">
          <TokenMultiSelect options={markets.map((e) => e.name)} value={markets.filter((e) => d.markets.includes(e.id)).map((e) => e.name)} onChange={(v) => setD((x) => ({ ...x, markets: byName(markets, v) }))} addLabel="All markets" searchPlaceholder="Search markets…" />
        </SheetField>
        <SheetField label="Products">
          <TokenMultiSelect options={PRODUCTS.map((p) => p.name)} value={PRODUCTS.filter((p) => d.products.includes(p.id)).map((p) => p.name)} onChange={(v) => setD((x) => ({ ...x, products: byName(PRODUCTS, v) }))} addLabel="All products" searchPlaceholder="Search products…" />
        </SheetField>
        <SheetField label="Lasts">
          <RadioGroup value={d.lasts} onValueChange={(v) => setD((x) => ({ ...x, lasts: v as Hold["lasts"] }))} className="flex gap-6">
            {(Object.keys(LASTS_LABEL) as Hold["lasts"][]).map((k) => (
              <div key={k} className="flex items-center gap-2">
                <RadioGroupItem value={k} id={`lasts-${k}`} />
                <Label htmlFor={`lasts-${k}`} className="font-normal">
                  {LASTS_LABEL[k]}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </SheetField>
        <SheetField label="Reason" required>
          <Textarea rows={3} value={d.reason} onChange={(e) => setD((x) => ({ ...x, reason: e.target.value }))} placeholder="Enter reason" />
        </SheetField>
      </SheetSection>
    </RecordSheet>
  );
}

// ----------------------------------------------------------- sent notices --

type SKey = "sent" | "customer" | "shiptos" | "to" | "rule" | "trigger" | "status" | "actions";
const SENT_COLUMNS: ListColumn<SKey>[] = [
  { key: "sent", label: "Sent", width: 170, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "shiptos", label: "Ship-tos", width: 220, sortable: true },
  { key: "to", label: "To", width: 260, sortable: true },
  { key: "rule", label: "Notice rule", width: 220, sortable: true },
  { key: "trigger", label: "Trigger", width: 130, sortable: true },
  { key: "status", label: "Status", width: 130, sortable: true },
  { key: "actions", label: "", width: 44 },
];

/* GROUP BY (Yash, 2026-12-15) — what was sent, by day, customer, rule,
   status or trigger. */
const SENT_DIMS = <Row extends { e: NoticeEmail; s: Send }>(text: (r: Row, k: SKey) => string, dayOf: (t: number) => string): GroupDim<Row>[] => [
  { key: "day", label: "Day", valuesOf: (r) => [dayOf(r.e.at)] },
  { key: "customer", label: "Customer", hides: "customer", valuesOf: (r) => [text(r, "customer")] },
  { key: "rule", label: "Notice rule", hides: "rule", valuesOf: (r) => [text(r, "rule")] },
  { key: "status", label: "Status", hides: "status", valuesOf: (r) => [text(r, "status")] },
  { key: "trigger", label: "Trigger", hides: "trigger", valuesOf: (r) => [text(r, "trigger")] },
];

export function SentNoticesScreen() {
  const n = useNotices();
  const ctx = useCtx();
  const sent = useSentSends(ctx);
  const apply = useLanding("pricing-notices-sent");
  const [open, setOpen] = React.useState<{ list: NoticeEmail[]; i: number } | null>(null);
  const emails = React.useMemo(() => sent.flatMap((s) => s.emails.map((e) => ({ e, s }))), [sent]);
  type Row = (typeof emails)[number];
  const dayOf = (t: number) => (isToday(t) ? "Today" : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  const text = (r: Row, key: SKey): string => {
    const e = r.e;
    switch (key) {
      case "sent":
        return fmtWhen(e.at);
      case "customer":
        return customerOf(e.customerId).name;
      case "shiptos":
        return e.sections.length === 1 ? shiptoOf(e.sections[0].shiptoId).name : plural(e.sections.length, "ship-to");
      case "to":
        return e.to.join(", ") || "—";
      case "rule":
        return n.rules.find((x) => x.id === e.ruleId)?.name ?? "—";
      case "trigger":
        return TRIGGER_LABEL[r.s.trigger];
      case "status":
        return EMAIL_STATUS_LABEL[e.status];
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(SENT_COLUMNS, emails.slice(0, 50), (r, k) => [k === "to" ? countText(r.e.to, "recipient") : text(r, k)], ["status"]), [emails]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = [
    { key: "day", label: "Day", options: [...new Set(emails.map((r) => dayOf(r.e.at)))] },
    { key: "customer", label: "Customer", options: [...new Set(emails.map((r) => text(r, "customer")))].sort() },
    { key: "shipto", label: "Ship-to", options: [...new Set(emails.flatMap((r) => r.e.sections.map((x) => shiptoOf(x.shiptoId).name)))].sort() },
    { key: "rule", label: "Notice rule", options: [...new Set(emails.map((r) => text(r, "rule")))].sort() },
    { key: "status", label: "Status", options: Object.values(EMAIL_STATUS_LABEL) },
    { key: "trigger", label: "Trigger", options: Object.values(TRIGGER_LABEL) },
  ];
  return (
    <>
      <StandardList<Row, SKey>
        rows={emails}
        columns={columns}
        rowId={(r) => r.e.id}
        text={text}
        sortValue={(r, key) => (key === "sent" ? r.e.at : undefined)}
        renderCell={(r, key) => {
          if (key === "status") return <EmailStatusPill status={r.e.status} />;
          if (key === "to" && r.e.to.length > 1) return <CountList one="recipient" title="Recipients" items={r.e.to} />;
          const t = text(r, key);
          return t === "—" ? dash : <span className="block truncate" title={t}>{t}</span>;
        }}
        rowMenu={(r) => (
          <DropdownMenu>
            {menuButton(r.e.subject)}
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ list: [r.e], i: 0 })}>
                <Mail />
                View email
              </DropdownMenuItem>
              {r.e.status === "failed" && (
                <DropdownMenuItem onSelect={() => retry(r.e)}>
                  <RotateCw />
                  Retry
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(r, f) =>
          f === "day" ? [dayOf(r.e.at)] : f === "shipto" ? r.e.sections.map((x) => shiptoOf(x.shiptoId).name) : [text(r, f as SKey)]
        }
        applyFacets={apply}
        groupDims={SENT_DIMS(text, dayOf)}
        storageKey="pricing-notices-sent"
        noun="sent notices"
        nounOne="sent notice"
        searchPlaceholder="Search sent notices…"
        onOpen={(r) => setOpen({ list: [r.e], i: 0 })}
        openLabel={(r) => `Open ${r.e.subject}`}
        emptyIcon={<Mail />}
      />
      {open && <EmailSheet emails={open.list} start={open.i} level={1} onClose={() => setOpen(null)} />}
    </>
  );
}

import * as React from "react";
import { toast } from "sonner";
import { History, MoreHorizontal, Pencil, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableCellCombobox, TableCellInput, TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PILL_SHAPE, pillColorClass } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import type { ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, RailRow, SheetRail, SummaryCard, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { fmtDateTime, uniq } from "./changeLog";
import { customerIn, customerTenant, inTenant, useTenant } from "./tenant";
import { HistorySheet, type HistoryItem } from "./HistorySheet";
import { fitColumns } from "./fitColumns";
import { CountList, countText } from "./CountList";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import type { ShipTo } from "./seed";
import { ALL_STATES, CUSTOMERS, SHIPTOS, STATE_NAME, TYPE_LABEL, jurisdictionText, rateText, taxName, useTaxes, type Tax } from "./taxes";
import {
  REASONS,
  REASON_LABEL,
  customerName,
  exemptableTaxes,
  exemptionFor,
  exemptionsOf,
  reasonText,
  saveExemptions,
  setCert,
  setExempt,
  addTaxes,
  removeAddedTax,
  reaches,
  reachedShiptos,
  shiptosOfCustomer,
  statesOf,
  useExemptions,
  type ExemptionDraft,
  type ExemptReason,
} from "./exemptions";

/*
  PRICING SETUP › TAX EXEMPTIONS (Yash, 2026-12-11) — the central home for
  exemptions, apart from pricing: the shared list, a customer a row (its
  exempt taxes, when they last changed), and the customer's exemptions on the
  record sheet — a row a tax: Tax · Reason · Certificate no. Several taxes
  picked at once become a row each (IX-61); the certificate is each row's own
  and can be added any time. A new customer's exemptions are added from the
  footer; an open one autosaves.
*/

type K = "customer" | "taxes" | "updated" | "by" | "actions";
const COLUMNS: ListColumn<K>[] = [
  { key: "customer", label: "Customer", width: 260, sortable: true },
  { key: "taxes", label: "Exempt taxes", width: 320, sortable: true },
  { key: "updated", label: "Last updated", width: 160, sortable: true },
  { key: "by", label: "Updated by", width: 160, sortable: true },
  { key: "actions", label: "", width: 44 },
];

interface Row {
  id: string;
  name: string;
  account: string;
  taxes: string[];
  updatedAt: number;
  updatedBy: string;
}
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const ISO = (t: number) => new Date(t).toISOString();

export function TaxExemptionsScreen({ openCustomer }: { openCustomer?: string | null } = {}) {
  const ex = useExemptions();
  const tenant = useTenant();
  const [open, setOpen] = React.useState<{ id: string | null } | null>(openCustomer ? { id: openCustomer } : null);
  const [history, setHistory] = React.useState<string | null>(null);
  const rows: Row[] = React.useMemo(() => {
    const ids = uniq(ex.list.filter((e) => e.active && customerIn(e.customerId, tenant)).map((e) => e.customerId));
    return ids.map((id) => {
      const mine = exemptionsOf(ex, id);
      const last = [...mine].sort((a, b) => b.updatedAt - a.updatedAt)[0];
      const c = CUSTOMERS.find((x) => x.id === id);
      return { id, name: c?.name ?? id, account: c?.account ?? "", taxes: mine.map((e) => taxName(e.taxId)), updatedAt: last.updatedAt, updatedBy: last.updatedBy };
    });
  }, [ex, tenant]);
  const text = (r: Row, key: K): string => {
    switch (key) {
      case "customer":
        return r.name;
      case "taxes":
        return r.taxes.join(", ");
      case "updated":
        return fmtDate(r.updatedAt);
      case "by":
        return r.updatedBy;
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(COLUMNS, rows, (r, key) => [key === "taxes" ? countText(r.taxes, "tax", "taxes") : text(r, key)], []), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = [
    { key: "taxes", label: "Exempt taxes", options: uniq(rows.flatMap((r) => r.taxes)).sort() },
    { key: "by", label: "Updated by", options: uniq(rows.map((r) => r.updatedBy)).sort() },
  ];

  return (
    <>
      <StandardList<Row, K>
        rows={rows}
        columns={columns}
        rowId={(r) => r.id}
        text={text}
        sortValue={(r, key) => (key === "updated" ? r.updatedAt : key === "taxes" ? r.taxes.length : undefined)}
        renderCell={(r, key) => {
          if (key === "customer")
            return (
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm text-foreground">{r.name}</span>
                <span className="truncate text-xs text-muted-foreground">{r.account}</span>
              </span>
            );
          if (key === "taxes")
            return (
              <CountList one="tax" many="taxes" title={`${r.name}: exempt taxes`} items={r.taxes} />
            );
          return text(r, key);
        }}
        rowMenu={(r) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.name}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: r.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setHistory(r.id)}>
                <History />
                History
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(r, k) => (k === "taxes" ? r.taxes : [text(r, k as K)])}
        storageKey="pricing-setup-tax-exemptions"
        noun="customers"
        nounOne="customer"
        searchPlaceholder="Search customers…"
        ctaLabel="Add exemption"
        onCreate={() => setOpen({ id: null })}
        onOpen={(r) => setOpen({ id: r.id })}
        openLabel={(r) => `Open ${r.name}`}
        emptyIcon={<ShieldOff />}
      />
      {open && <ExemptionSheet key={open.id ?? "new"} customerId={open.id} onClose={() => setOpen(null)} />}
      {history && <ExemptionHistorySheet customerId={history} onClose={() => setHistory(null)} />}
    </>
  );
}

function ExemptionHistorySheet({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const ex = useExemptions();
  const items: HistoryItem[] = (ex.audit[customerId] ?? []).map((a, k) => ({ key: `${customerId}-${k}`, at: a.at, action: "Updated", change: a.change, text: a.change, by: a.by }));
  return <HistorySheet title={`${customerName(customerId)} history`} subtitle="Tax exemptions" items={items} onClose={onClose} historyKey="pricing-setup-activity-exemptions" />;
}

// ------------------------------------------------------------- the sheet --

const TH = "px-3 py-2.5 text-left text-sm font-medium";
const TR = "group/row h-11 border-b border-border last:border-b-0";
const BIN_TD = "sticky right-0 z-10 bg-popover p-0 text-center";
const BIN_TH = "sticky right-0 z-10 bg-fp-table-header";
const PRESET = REASONS.filter((r) => r !== "other").map((r) => REASON_LABEL[r]);
/** A reason as the cell shows it, and back: a preset, or what was typed. */
const reasonCell = (d: ExemptionDraft) => (d.reason ? reasonText(d) : "");
const fromCell = (v: string): Pick<ExemptionDraft, "reason" | "other"> => {
  const hit = REASONS.find((r) => r !== "other" && REASON_LABEL[r] === v);
  return hit ? { reason: hit, other: "" } : v.trim() ? { reason: "other" as ExemptReason, other: v.trim() } : { reason: "", other: "" };
};
const draftsOf = (ex: ReturnType<typeof useExemptions>, customerId: string | null): ExemptionDraft[] =>
  customerId ? exemptionsOf(ex, customerId).map((e) => ({ taxId: e.taxId, reason: e.reason, other: e.other, cert: e.cert })) : [];
const ready = (d: ExemptionDraft) => !!d.taxId && !!d.reason;

export function ExemptionSheet({ customerId, onClose, level }: { customerId: string | null; onClose: () => void; level?: 1 | 2 }) {
  const ex = useExemptions();
  const store = useTaxes();
  const tenant = useTenant();
  const creating = customerId === null;
  const [cust, setCust] = React.useState<string>(customerId ?? "");
  const [rows, setRows] = React.useState<ExemptionDraft[]>(() => {
    const d = draftsOf(ex, customerId);
    return d.length ? d : [{ taxId: "", reason: "", other: "", cert: "" }];
  });
  const saveState = useDraftSaveState(rows);
  const offered = React.useMemo(() => (cust ? exemptableTaxes(cust, store.taxes) : []), [cust, store.taxes]);
  const tname = (id: string) => store.taxes.find((t) => t.id === id)?.name ?? id;

  /* AUTOSAVE — an open customer's rows, 600ms after an edit settles. */
  React.useEffect(() => {
    if (creating || !cust) return;
    const t = window.setTimeout(() => saveExemptions(cust, rows.filter((r) => r.taxId), tname), 600);
    return () => window.clearTimeout(t);
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = rows.filter((r) => r.taxId);
  const missing = [
    !cust && { key: "cust", label: "Choose a customer", target: "ex-customer" },
    cust && !picked.length && { key: "tax", label: "Choose a tax", target: "ex-taxes" },
    picked.some((r) => !r.reason) && { key: "reason", label: "Choose a reason for each tax", target: "ex-taxes" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const create = () => {
    if (missing.length) return;
    saveExemptions(cust, picked, tname);
    toast.success(`${customerName(cust)} exempted from ${picked.length === 1 ? tname(picked[0].taxId) : `${picked.length} taxes`}`);
    onClose();
  };

  /* A CUSTOMER THAT HAS EXEMPTIONS OPENS ON THEM — picking it while adding
     brings its rows in, so nothing is entered twice. */
  const pickCustomer = (id: string) => {
    setCust(id);
    const d = draftsOf(ex, id);
    setRows(d.length ? [...d, { taxId: "", reason: "", other: "", cert: "" }] : [{ taxId: "", reason: "", other: "", cert: "" }]);
  };

  const entries: TimelineEntry[] = cust ? [...(ex.audit[cust] ?? [])].reverse().map((a) => ({ at: ISO(a.at), by: a.by, changes: [a.change] })) : [];
  const shiptos = cust ? SHIPTOS.filter((s) => s.customerId === cust).length : 0;
  const customers = CUSTOMERS.filter((c) => customerIn(c.id, tenant));

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      level={level}
      mode={creating ? "create" : "edit"}
      size="data"
      fit={{ tables: [[220, 220, 180, 52]], rail: true }}
      createTitle="Add exemption"
      editTitle={customerName(cust)}
      createAction="Add exemptions"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={creating ? undefined : <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">{creating ? "Pricing setup" : "Tax exemptions"}</span>}
      onSubmit={create}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          {creating && (
            <SheetSection title="Customer" id="ex-customer">
              <SheetField label="Customer" required>
                <Combobox
                  className="w-full"
                  value={cust ? customerName(cust) : ""}
                  options={customers.map((c) => c.name)}
                  placeholder="Select customer"
                  onValueChange={(n) => pickCustomer(customers.find((c) => c.name === n)?.id ?? "")}
                  aria-label="Customer"
                />
              </SheetField>
            </SheetSection>
          )}
          <ExemptionTable rows={rows} setRows={setRows} offered={offered} disabled={!cust} />
        </div>
        <SheetRail>
          <SummaryCard title="Customer">
            <dl className="flex flex-col">
              <RailRow variant="line" label="Ship-tos" value={cust ? shiptos.toLocaleString() : "—"} />
              <RailRow variant="line" label="States" value={cust ? statesOf(cust).join(", ") : "—"} />
              <RailRow variant="total" label="Exempt taxes" value={picked.filter(ready).length.toLocaleString()} />
            </dl>
          </SummaryCard>
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>
    </RecordSheet>
  );
}

/** TAX · REASON · CERTIFICATE NO. — a row a tax. The empty row's tax picker
 *  takes several; each becomes its own row. */
export function ExemptionTable({
  rows,
  setRows,
  offered,
  disabled,
  title = "Exempt taxes",
}: {
  rows: ExemptionDraft[];
  setRows: (r: ExemptionDraft[]) => void;
  offered: Tax[];
  disabled?: boolean;
  title?: string;
}) {
  const [added, setAdded] = React.useState<number | null>(null);
  const setRow = (i: number, p: Partial<ExemptionDraft>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const byName = (n: string) => offered.find((t) => t.name === n);
  const left = offered.filter((t) => !rows.some((r) => r.taxId === t.id));
  /* ONE REASON FOR THE REST — a reason picked while other rows wait for one
     can be given to them too. */
  const pickReason = (i: number, v: string) => {
    const next = fromCell(v);
    const waiting = rows.filter((r, k) => k !== i && r.taxId && !r.reason).length;
    setRow(i, next);
    if (next.reason && waiting)
      toast(`Reason set: ${v}`, {
        action: {
          label: `Use for the other ${waiting}`,
          onClick: () => setRows(rows.map((r, k) => (k === i || (r.taxId && !r.reason) ? { ...r, ...next } : r))),
        },
      });
  };
  return (
    <SheetSection
      title={title}
      id="ex-taxes"
      flush
      hanging={
        <HangingAdd
          label="Add tax"
          disabled={disabled || !left.length || rows.some((r) => !r.taxId)}
          onClick={() => {
            setAdded(rows.length);
            setRows([...rows, { taxId: "", reason: "", other: "", cert: "" }]);
          }}
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[36%]" />
          <col className="w-[34%]" />
          <col />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>
              <TableRequiredLabel required>Tax</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Reason</TableRequiredLabel>
            </th>
            <th className={TH}>Certificate no.</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const t = offered.find((x) => x.id === r.taxId);
            return (
              <tr key={r.taxId || `new-${i}`} className={TR}>
                <td className="relative p-0">
                  {r.taxId ? (
                    <span className="flex h-11 min-w-0 flex-col justify-center px-3">
                      <span className="truncate text-sm">{t?.name ?? taxName(r.taxId)}</span>
                      {t && <span className="truncate text-xs text-muted-foreground">{jurisdictionText(t)}</span>}
                    </span>
                  ) : (
                    /* SEVERAL TAXES MAKE ROWS — the first fills this row, each other its own. */
                    <SelectionTabsMultiSelect
                      values={[]}
                      options={left.map((x) => x.name)}
                      placeholder="Select taxes"
                      unitLabel="tax"
                      disabled={disabled}
                      autoFocus={i === added}
                      aria-label={`Tax, row ${i + 1}`}
                      onChange={(names) => {
                        const ids = names.map((n) => byName(n)?.id).filter(Boolean) as string[];
                        if (!ids.length) return;
                        const next = [...rows];
                        next.splice(i, 1, ...ids.map((taxId) => ({ taxId, reason: r.reason, other: r.other, cert: "" })));
                        setRows(next);
                      }}
                    />
                  )}
                </td>
                <td className="relative p-0">
                  {/* ONE VALUE — a row's reason: a preset, or one typed in. */}
                  <TableCellCombobox
                    value={reasonCell(r)}
                    options={PRESET}
                    placeholder="Select reason"
                    creatable
                    createLabel="Use"
                    disabled={!r.taxId}
                    aria-label={`Reason, row ${i + 1}`}
                    onChange={(v) => pickReason(i, v)}
                  />
                </td>
                <td className="relative p-0">
                  <TableCellInput value={r.cert} placeholder="Enter certificate no." disabled={!r.taxId} aria-label={`Certificate no., row ${i + 1}`} onChange={(v) => setRow(i, { cert: v })} />
                </td>
                <td className={BIN_TD}>
                  {(rows.length > 1 || r.taxId) && (
                    <TableRowRemove
                      aria-label={`Remove ${t?.name ?? `row ${i + 1}`}`}
                      onRemove={() => {
                        const next = rows.filter((_, k) => k !== i);
                        setRows(next.length ? next : [{ taxId: "", reason: "", other: "", cert: "" }]);
                      }}
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </SheetSection>
  );
}

// ------------------------------------------------- on the pricing sheets --

/** A CERTIFICATE WHEREVER AN EXEMPTION SHOWS (Yash, 2026-12-11) — typed in
 *  place, saved once typing stops. */
export function CertCell({ customerId, taxId, label }: { customerId: string; taxId: string; label: string }) {
  const ex = useExemptions();
  const saved = exemptionFor(ex, customerId, taxId)?.cert ?? "";
  const [v, setV] = React.useState(saved);
  const typing = React.useRef(false);
  React.useEffect(() => {
    if (!typing.current) setV(saved);
  }, [saved]);
  React.useEffect(() => {
    if (!typing.current) return;
    const t = window.setTimeout(() => {
      typing.current = false;
      setCert(customerId, taxId, v, taxName);
    }, 600);
    return () => window.clearTimeout(t);
  }, [v, customerId, taxId]);
  return (
    <TableCellInput
      value={v}
      placeholder="Enter certificate no."
      aria-label={`Certificate no., ${label}`}
      onChange={(next) => {
        typing.current = true;
        setV(next);
      }}
    />
  );
}

function useApplicable(customerId: string, shiptoId?: string) {
  const store = useTaxes();
  const ex = useExemptions();
  const tenant = useTenant();
  const own = customerTenant(customerId);
  const added = ex.added[customerId];
  return React.useMemo(() => {
    const shipto = shiptoId ? SHIPTOS.find((x) => x.id === shiptoId) : undefined;
    const exempt = new Set(exemptionsOf(ex, customerId).map((e) => e.taxId));
    return store.taxes
      .filter((t) => t.active && inTenant(t.tenant, tenant === "all" ? own : tenant))
      .filter((t) =>
        shipto ? reaches(t, shipto) : reachedShiptos(t, customerId).length > 0 || (added ?? []).includes(t.id) || exempt.has(t.id),
      )
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "excise" ? -1 : 1));
  }, [store.taxes, tenant, own, customerId, shiptoId, added, ex]);
}

/** APPLICABLE TAXES (Yash, 2026-12-11) — with location-based taxes on, a
 *  customer's or ship-to's taxes come from where it delivers, not from a
 *  pick: the list of them replaces "Add taxes". On the customer an excise tax
 *  is exempted through a dialog (reason, certificate); a tax no ship-to is in
 *  yet can be added to exempt it ahead. A ship-to only lists them. */
/** `bare` — the table alone, inside a section that already has the heading
 *  (3PL, under its pass-through). */
export function ApplicableTaxesSection({ customerId, shiptoId, bare }: { customerId: string; shiptoId?: string; bare?: boolean }) {
  return shiptoId ? <ShiptoTaxList customerId={customerId} shiptoId={shiptoId} bare={bare} /> : <CustomerTaxTable customerId={customerId} bare={bare} />;
}

function TaxFrame({ bare, hanging, children }: { bare?: boolean; hanging?: React.ReactNode; children: React.ReactNode }) {
  if (!bare)
    return (
      <SheetSection title="Applicable taxes" id="pricing-applicable-taxes" flush hanging={hanging}>
        {children}
      </SheetSection>
    );
  return (
    <div className="flex flex-col">
      <div className={`overflow-hidden rounded-lg border border-border ${hanging ? "rounded-bl-none" : ""}`}>{children}</div>
      {hanging && <div className="flex w-full items-center">{hanging}</div>}
    </div>
  );
}

function CustomerTaxTable({ customerId, bare }: { customerId: string; bare?: boolean }) {
  const ex = useExemptions();
  const store = useTaxes();
  const tenant = useTenant();
  const applicable = useApplicable(customerId);
  const total = shiptosOfCustomer(customerId).length;
  const [editing, setEditing] = React.useState<Tax | null>(null);
  const [adding, setAdding] = React.useState(false);
  /* WHAT CAN BE ADDED — the tenant's location-based excise not listed yet. */
  const addable = store.taxes.filter(
    (t) =>
      t.active &&
      inTenant(t.tenant, tenant === "all" ? customerTenant(customerId) : tenant) &&
      !t.jurisdiction.some((j) => j.state === ALL_STATES) &&
      !applicable.some((a) => a.id === t.id),
  );
  const added = ex.added[customerId] ?? [];
  return (
    <TaxFrame
      bare={bare}
      hanging={<HangingAdd label="Add tax" disabled={adding || !addable.length} onClick={() => setAdding(true)} />}
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[38%]" />
          <col className="w-[14%]" />
          <col className="w-[17%]" />
          <col className="w-[15%]" />
          <col className="w-[76px]" />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Tax</th>
            <th className={TH}>Rate</th>
            <th className={TH}>Jurisdiction</th>
            <th className={TH}>Ship-tos</th>
            <th className={TH}>Exempt</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {applicable.map((t) => {
            const e = exemptionFor(ex, customerId, t.id);
            const reached = reachedShiptos(t, customerId);
            return (
              <tr key={t.id} className={TR}>
                <td className="px-3 py-2">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm">{t.name}</span>
                      {e && (
                        <button
                          type="button"
                          onClick={() => setEditing(t)}
                          aria-label={`${t.name}: edit exemption`}
                          className={cn(PILL_SHAPE, pillColorClass(), "hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none")}
                        >
                          {`Exempt · ${e.cert || "Add certificate no."}`}
                        </button>
                      )}
                    </span>
                    <span className="text-xs text-pretty text-muted-foreground">
                      {e ? `${reasonText(e)} · exempted by ${e.by} · ${fmtDateTime(e.at)}` : TYPE_LABEL[t.type]}
                    </span>
                  </span>
                </td>
                <td className="px-3 text-sm tabular-nums">{rateText(t)}</td>
                <td className="px-3 py-2">
                  <span className="flex min-w-0 flex-col">
                    <JurisdictionCell t={t} />
                  </span>
                </td>
                <td className="px-3 py-2">
                  <span className="flex min-w-0 flex-col items-start">
                    <ShiptoCount list={reached} total={total} />
                    {e && reached.length > 0 && <span className="text-xs text-muted-foreground">All exempt</span>}
                  </span>
                </td>
                <td className="px-3">
                  {/* BOOLEANS IN A TABLE ARE CHECKBOXES (G39). Ticking asks the
                      reason in a dialog; unticking removes it. */}
                  <Checkbox
                      checked={!!e}
                      aria-label={`Exempt from ${t.name}`}
                      onCheckedChange={(on) => {
                        if (on) setEditing(t);
                        else {
                          setExempt(customerId, t.id, null, taxName);
                          toast.success(`Exemption removed: ${t.name}`);
                        }
                      }}
                    />
                </td>
                <td className={BIN_TD}>
                  {added.includes(t.id) && reached.length === 0 && (
                    <TableRowRemove aria-label={`Remove ${t.name}`} onRemove={() => removeAddedTax(customerId, t.id, taxName)} />
                  )}
                </td>
              </tr>
            );
          })}
          {adding && (
            <tr className={TR}>
              <td className="relative p-0">
                {/* SEVERAL TAXES MAKE ROWS — each picked tax its own row. */}
                <SelectionTabsMultiSelect
                  values={[]}
                  options={addable.map((x) => x.name)}
                  placeholder="Select taxes"
                  unitLabel="tax"
                  autoFocus
                  aria-label="Tax, new row"
                  onChange={(names) => {
                    const ids = names.map((n) => addable.find((x) => x.name === n)?.id).filter(Boolean) as string[];
                    if (!ids.length) return;
                    addTaxes(customerId, ids, taxName);
                    setAdding(false);
                  }}
                />
              </td>
              <td colSpan={4} />
              <td className={BIN_TD}>
                <TableRowRemove aria-label="Remove tax, new row" onRemove={() => setAdding(false)} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {editing && <ExemptDialog customerId={customerId} tax={editing} onClose={() => setEditing(null)} />}
    </TaxFrame>
  );
}

/** THE SHIP-TOS A TAX REACHES — the count; pressed, the list. */
function ShiptoCount({ list, total }: { list: ShipTo[]; total: number }) {
  if (!list.length) return <span className="text-sm text-muted-foreground">{`0 of ${total}`}</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="text-sm underline decoration-dotted underline-offset-4 hover:decoration-solid">
          {`${list.length} of ${total}`}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-72 overflow-y-auto p-0">
        <ul className="flex flex-col py-1">
          {list.map((s) => (
            <li key={s.id} className="flex flex-col px-3 py-1.5">
              <span className="truncate text-sm">{s.name}</span>
              <span className="truncate text-xs text-muted-foreground">{s.address}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** EXEMPT A TAX — reason (a preset, or Other written out) and the
 *  certificate, in a dialog: room for a longer reason. The primary stays
 *  inactive until the reason is given, and says why on hover (§7b). */
function ExemptDialog({ customerId, tax, onClose }: { customerId: string; tax: Tax; onClose: () => void }) {
  const ex = useExemptions();
  const cur = exemptionFor(ex, customerId, tax.id);
  const [reason, setReason] = React.useState<ExemptReason | "">(cur?.reason ?? "");
  const [other, setOther] = React.useState(cur?.other ?? "");
  const [cert, setCertV] = React.useState(cur?.cert ?? "");
  const ok = !!reason && (reason !== "other" || !!other.trim());
  const save = () => {
    if (!ok) return;
    setExempt(customerId, tax.id, { taxId: tax.id, reason, other: reason === "other" ? other.trim() : "", cert }, taxName);
    toast.success(cur ? `Exemption updated: ${tax.name}` : `Exempted from ${tax.name}`);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{`Exempt ${customerName(customerId)} from ${tax.name}`}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <SheetField label="Reason" required>
            <Select value={reason} onValueChange={(v) => setReason(v as ExemptReason)}>
              <SelectTrigger aria-label="Reason" className="w-full">
                <SelectValue placeholder="Select reason" />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {REASON_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SheetField>
          {reason === "other" && (
            <SheetField label="Other reason" required>
              <Textarea value={other} onChange={(e) => setOther(e.target.value)} placeholder="Enter reason" rows={3} autoFocus />
            </SheetField>
          )}
          <SheetField label="Certificate no.">
            <Input value={cert} onChange={(e) => setCertV(e.target.value)} placeholder="Enter certificate no." />
          </SheetField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={ok ? -1 : 0} className="inline-flex">
                <Button disabled={!ok} className={cn(!ok && "pointer-events-none")} onClick={save}>
                  {cur ? "Update exemption" : "Exempt"}
                </Button>
              </span>
            </TooltipTrigger>
            {!ok && <TooltipContent>{reason === "other" ? "Enter the reason before exempting." : "Choose a reason before exempting."}</TooltipContent>}
          </Tooltip>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** JURISDICTION IN A CELL — the state, its counties under it: the first
 *  named and "+N" for the rest, pressed for the whole list. Several states
 *  read as a count, pressed for each with its counties. */
function JurisdictionCell({ t }: { t: Tax }) {
  const rows = t.jurisdiction.filter((j) => j.state);
  const sub = "truncate text-xs text-muted-foreground";
  if (!rows.length || rows.some((j) => j.state === ALL_STATES))
    return (
      <>
        <span className="truncate text-sm">All states</span>
        <span className={sub}>All counties</span>
      </>
    );
  const name = (st: string) => STATE_NAME[st] ?? st;
  if (rows.length > 1)
    return (
      <MoreList
        label={`${rows.length} states`}
        className="text-sm"
        items={rows.map((j) => ({ title: name(j.state), sub: j.counties.length ? j.counties.join(", ") : "All counties" }))}
      />
    );
  const [j] = rows;
  return (
    <>
      <span className="truncate text-sm">{name(j.state)}</span>
      {j.counties.length <= 1 ? (
        <span className={sub}>{j.counties[0] ?? "All counties"}</span>
      ) : (
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <span className="truncate">{j.counties[0]}</span>
          <MoreList label={`+${j.counties.length - 1}`} className="shrink-0 text-xs" items={j.counties.map((c) => ({ title: c }))} />
        </span>
      )}
    </>
  );
}

/** A COUNT THAT OPENS ITS LIST. */
function MoreList({ label, items, className }: { label: string; items: { title: string; sub?: string }[]; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn("text-left text-foreground underline decoration-dotted underline-offset-4 hover:decoration-solid", className)}>
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-64 overflow-y-auto p-0">
        <ul className="flex flex-col py-1">
          {items.map((x) => (
            <li key={x.title} className="flex flex-col px-3 py-1.5">
              <span className="truncate text-sm">{x.title}</span>
              {x.sub && <span className="truncate text-xs text-muted-foreground">{x.sub}</span>}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** SHIP-TO › APPLICABLE TAXES — a list: the tax, an Exempt pill when its
 *  customer is exempt (the certificate, or "Add certificate no." to add it),
 *  and who exempted it and when. */
function ShiptoTaxList({ customerId, shiptoId, bare }: { customerId: string; shiptoId: string; bare?: boolean }) {
  const ex = useExemptions();
  const applicable = useApplicable(customerId, shiptoId);
  return (
    <TaxFrame bare={bare}>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[46%]" />
          <col className="w-[20%]" />
          <col className="w-[14%]" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Tax</th>
            <th className={TH}>Type</th>
            <th className={TH}>Rate</th>
            <th className={TH}>Jurisdiction</th>
          </tr>
        </thead>
        <tbody>
          {applicable.map((t) => {
            const e = exemptionFor(ex, customerId, t.id);
            return (
              <tr key={t.id} className={TR}>
                <td className="px-3 py-2">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm">{t.name}</span>
                      {e && <CertPill customerId={customerId} taxId={t.id} cert={e.cert} name={t.name} />}
                    </span>
                    {e && <span className="text-xs text-pretty text-muted-foreground">{`${reasonText(e)} · exempted by ${e.by} · ${fmtDateTime(e.at)}`}</span>}
                  </span>
                </td>
                <td className="truncate px-3 text-sm">{TYPE_LABEL[t.type]}</td>
                <td className="px-3 text-sm tabular-nums">{rateText(t)}</td>
                <td className="px-3 py-2">
                  <span className="flex min-w-0 flex-col">
                    <JurisdictionCell t={t} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TaxFrame>
  );
}

/** THE EXEMPT PILL — "Exempt · certificate"; pressed, the certificate is
 *  added or changed in place. */
function CertPill({ customerId, taxId, cert, name }: { customerId: string; taxId: string; cert: string; name: string }) {
  const [open, setOpen] = React.useState(false);
  const [v, setV] = React.useState(cert);
  React.useEffect(() => setV(cert), [cert, open]);
  const commit = () => {
    setCert(customerId, taxId, v, taxName);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : commit())}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={cert ? `${name}: certificate ${cert}` : `${name}: add certificate no.`}
          className={cn(PILL_SHAPE, pillColorClass(), "hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none")}
        >
          {`Exempt · ${cert || "Add certificate no."}`}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <SheetField label="Certificate no.">
          <Input
            autoFocus
            value={v}
            placeholder="Enter certificate no."
            onChange={(ev) => setV(ev.target.value)}
            onKeyDown={(ev) => ev.key === "Enter" && commit()}
          />
        </SheetField>
      </PopoverContent>
    </Popover>
  );
}

import * as React from "react";
import { toast } from "sonner";
import { Copy, History, Landmark, MoreHorizontal, Pencil, Power } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Pill } from "@/components/ui/pill";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SheetField, SheetSection, SheetSectionNote } from "@/components/side-sheet/parts";
import {
  TableCellSelect,
  TableRequiredLabel,
  TableRowRemove,
} from "@/components/form-layout/table-cells";
import { HangingPick, addPicked } from "./HangingPick";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import type { ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, RailRow, SheetRail, SummaryCard, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { uniq } from "./changeLog";
import { customerIn, inTenant, useTenant } from "./tenant";
import { useChangeLog } from "./changeLogStore";
import { HistorySheet, type HistoryItem } from "./HistorySheet";
import { exemptCustomersOf, reasonText, useExemptions } from "./exemptions";
import { CertCell, ExemptionSheet } from "./TaxExemptions";
import { TaxHolidaysSection } from "./TaxHolidays";
import { adoptDrafts, applyCut, countsOf, cutBy, dropDrafts, fmtUntil, holidayAuditOf, newDraftTaxId, reliefText, useHolidays } from "./holidays";
import { fitColumns } from "./fitColumns";
import {
  ALL_STATES,
  BASIS_LABEL,
  CATEGORIES,
  AFTER_BASE,
  COMPONENTS_OF,
  COMPONENT_LABEL,
  COUNTIES,
  CUSTOMERS,
  PER_LABEL,
  PRODUCTS,
  SHIPTOS,
  STATE_CODES,
  STATE_NAME,
  TYPE_LABEL,
  blankTax,
  componentsText,
  createTax,
  jurisdictionText,
  rateText,
  setTaxActive,
  taxEdits,
  updateTax,
  useTaxes,
  type ComponentRow,
  type TaxPer,
  type TaxUnit,
  type JurisdictionRow,
  type ProductScopeRow,
  modeHead,
  type ScopeMode,
  type ShiptoScopeRow,
  type Tax,
  type TaxBasis,
  type TaxComponent,
  type TaxType,
} from "./taxes";

/*
  PRICING SETUP › TAX (Yash, 2026-12-05) — the Fee setup pattern: the shared
  list, and a tax on the record sheet: Details · Tax type · Applicable
  jurisdiction (location-based taxes on) · Ship-tos (sales) · Products ·
  Rate calculation · Taxable components, its reach and history on the right.
  A new tax is created from the footer; an open tax autosaves.
*/

type K = "name" | "type" | "rate" | "jurisdiction" | "components" | "exempt" | "status" | "actions";
const COLUMNS: ListColumn<K>[] = [
  { key: "name", label: "Name", width: 240, sortable: true },
  { key: "type", label: "Tax type", width: 160, sortable: true },
  { key: "rate", label: "Rate", width: 140, sortable: true },
  { key: "jurisdiction", label: "Applicable jurisdiction", width: 240, sortable: true },
  { key: "components", label: "Taxable components", width: 240, sortable: true },
  { key: "exempt", label: "Exempt customers", width: 160, sortable: true },
  { key: "status", label: "Status", width: 120, sortable: true },
  { key: "actions", label: "", width: 44 },
];

export function TaxSetupScreen() {
  const store = useTaxes();
  const tenant = useTenant();
  /* THE TENANT'S TAXES — shared ones and its own; All shows every one. */
  const taxes = React.useMemo(() => store.taxes.filter((t) => inTenant(t.tenant, tenant)), [store.taxes, tenant]);
  const { locationTaxOn } = useChangeLog();
  const ex = useExemptions();
  /* EXEMPT CUSTOMERS (ClickUp 86ey1de6y) — who a rate change affects; excise only. */
  const exemptN = (t: Tax) => exemptCustomersOf(ex, t.id).filter((e) => customerIn(e.customerId, tenant)).length;
  const [open, setOpen] = React.useState<{ id: string | null; from?: string } | null>(null);
  const [off, setOff] = React.useState<Tax | null>(null);
  const [history, setHistory] = React.useState<string | null>(null);
  const text = (t: Tax, key: K): string => {
    switch (key) {
      case "name":
        return t.name;
      case "type":
        return TYPE_LABEL[t.type];
      case "rate":
        return rateText(t);
      case "jurisdiction":
        return jurisdictionText(t);
      case "components":
        return componentsText(t);
      case "exempt":
        return String(exemptN(t));
      case "status":
        return t.active ? "Active" : "Deactivated";
      default:
        return "";
    }
  };
  /* THE JURISDICTION COLUMN COMES WITH THE SETTING — off, a tax has none. */
  const hol = useHolidays();
  const shown = React.useMemo(() => COLUMNS.filter((c) => locationTaxOn || c.key !== "jurisdiction"), [locationTaxOn]);
  const columns = React.useMemo(
    () => fitColumns(shown, taxes, (t, key) => [key === "status" && locationTaxOn && countsOf(hol, t.id).current ? `${text(t, key)}  On holiday` : text(t, key)], ["type", "status"]),
    [taxes, shown, ex, hol],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = (["type", "status"] as K[]).map((key) => ({
    key,
    label: COLUMNS.find((c) => c.key === key)!.label,
    options: uniq(taxes.map((t) => text(t, key))).sort(),
  }));

  return (
    <>
      <StandardList<Tax, K>
        rows={taxes}
        columns={columns}
        rowId={(t) => t.id}
        text={text}
        sortValue={(t, key) => (key === "rate" ? t.rate : key === "exempt" ? exemptN(t) : undefined)}
        renderCell={(t, key) => {
          if (key === "status")
            return (
              <span className="flex min-w-0 items-center gap-1.5">
                {t.active ? <Pill kind="success">Active</Pill> : <Pill>Deactivated</Pill>}
                {/* ON HOLIDAY AT A GLANCE (PRD §4). */}
                {locationTaxOn && countsOf(hol, t.id).current && <Pill kind="caution">On holiday</Pill>}
              </span>
            );
          if (key === "type") return <Pill>{TYPE_LABEL[t.type]}</Pill>;
          if (key === "name")
            return (
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm text-foreground">{t.name}</span>
                <span className="truncate text-xs text-muted-foreground">{t.erpId}</span>
              </span>
            );
          return text(t, key);
        }}
        rowMenu={(t) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.name}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: t.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setHistory(t.id)}>
                <History />
                History
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setOpen({ id: null, from: t.id })}>
                <Copy />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                variant={t.active ? "destructive" : "default"}
                onSelect={() => {
                  if (t.active) return setOff(t);
                  setTaxActive(t.id, true);
                  toast.success(`${t.name} activated`);
                }}
              >
                <Power />
                {t.active ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(t, k) => [text(t, k as K)]}
        storageKey="pricing-setup-tax"
        noun="taxes"
        nounOne="tax"
        searchPlaceholder="Search taxes…"
        ctaLabel="Add tax"
        onCreate={() => setOpen({ id: null })}
        onOpen={(t) => setOpen({ id: t.id })}
        openLabel={(t) => `Open ${t.name}`}
        emptyIcon={<Landmark />}
      />
      {open && <TaxSheet key={`${open.id ?? "new"}:${open.from ?? ""}`} id={open.id} from={open.from} onClose={() => setOpen(null)} />}
      {history && <TaxHistorySheet id={history} onClose={() => setHistory(null)} />}
      <AlertDialog open={!!off} onOpenChange={(o) => !o && setOff(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {off?.name}?</AlertDialogTitle>
            <AlertDialogDescription>New and undelivered orders drop it; delivered orders keep it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep active</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!off) return;
                setTaxActive(off.id, false);
                toast.success(`${off.name} deactivated`);
                setOff(null);
              }}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function TaxHistorySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const store = useTaxes();
  const t = store.taxes.find((x) => x.id === id);
  const items: HistoryItem[] = (store.audit[id] ?? []).map((a, k) => ({
    key: `${id}-${k}`,
    at: a.at,
    action: a.action,
    change: a.change,
    text: a.change,
    by: a.by,
  }));
  return <HistorySheet title={`${t?.name ?? ""} history`} subtitle="Tax" items={items} onClose={onClose} historyKey="pricing-setup-activity-tax" />;
}

// ------------------------------------------------------------- the sheet --

const ISO = (t: number) => new Date(t).toISOString();
const TH = "px-3 py-2.5 text-left text-sm font-medium";
const TR = "group/row h-11 border-b border-border last:border-b-0";
const BIN_TD = "sticky right-0 z-10 bg-popover p-0 text-center";
const BIN_TH = "sticky right-0 z-10 bg-fp-table-header";
const MODES: [ScopeMode, string][] = [
  ["include", "Include"],
  ["exclude", "Exclude"],
];
const ALL_C = "All customers";
const ALL_S = "All ship-tos";
const ALL_G = "All categories";
const ALL_P = "All products";
const ALL_K = "All counties";
const cname = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? "";
const sname = (id: string) => SHIPTOS.find((s) => s.id === id)?.name ?? id;
const pname = (id: string) => PRODUCTS.find((p) => p.id === id)?.name ?? id;
/** "All …" stands for an empty list — every one, including ones added later. */
const toAll = (xs: string[], all: string) => (xs.length ? xs : [all]);
const fromAll = (xs: string[], all: string) => (xs.includes(all) ? [] : xs);

type Patch = (p: Partial<Tax>) => void;

function TaxSheet({ id, from, onClose }: { id: string | null; from?: string; onClose: () => void }) {
  const store = useTaxes();
  const { locationTaxOn: located, rows } = useChangeLog();
  const creating = id === null;
  const [start] = React.useState<Tax>(() => {
    const src = store.taxes.find((t) => t.id === (id ?? from));
    if (!src) return blankTax();
    return id ? src : { ...src, id: "", name: `${src.name} (copy)` };
  });
  const [d, setD] = React.useState<Tax>(start);
  const saveState = useDraftSaveState(d);
  const patch: Patch = (p) => setD((x) => ({ ...x, ...p }));
  const hol = useHolidays();
  /* THE JURISDICTION NARROWS UNDER A HOLIDAY (PRD §5.2) — asked before it
     saves; confirmed, the holidays lose those rows (or go). */
  const [cut, setCut] = React.useState<ReturnType<typeof cutBy> | null>(null);
  /* HOLIDAYS ON A NEW TAX (Yash, 2026-12-15) — held under a draft id until
     the tax is created; closed without creating, they go. */
  const [draftId] = React.useState(newDraftTaxId);
  React.useEffect(() => () => { if (creating) dropDrafts(draftId); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* AUTOSAVE — an existing tax, 600ms after an edit settles. */
  const saved = React.useRef<Tax>(start);
  const commit = (next: Tax) => {
    const edits = taxEdits(saved.current, next);
    saved.current = next;
    updateTax(next, edits);
  };
  React.useEffect(() => {
    if (creating || cut) return;
    const t = window.setTimeout(() => {
      if (!d.name.trim()) return;
      if (d.jurisdiction.every((j) => j.state)) {
        const hit = cutBy(d.id, d.jurisdiction);
        if (hit.length) return setCut(hit);
      }
      commit(d);
    }, 600);
    return () => window.clearTimeout(t);
  }, [d, cut]); // eslint-disable-line react-hooks/exhaustive-deps

  /* PER DELIVERY (Rolfson, 2026-12-07) — a flat $ once per ticket: no rate
     calculation, no components, products include only. */
  const perDelivery = located && d.type === "excise" && d.per === "delivery";
  const amount = !perDelivery && (d.type === "sales" || d.basis === "amount");
  /* WHAT THE LOCATION SWITCH SHOWS (Yash, 2026-12-10) — off: excise is rate
     and components only (assigned on pricing), sales scopes ship-tos and
     products. On: excise picks per unit or per delivery, and both pick
     products; the jurisdiction stands in for ship-tos. */
  const products = located || d.type === "sales";
  const shiptos = !located && d.type === "sales";
  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "tax-details" },
    !d.erpId.trim() && { key: "erp", label: "Enter an ERP ID", target: "tax-details" },
    located && d.jurisdiction.some((j) => !j.state) && { key: "jur", label: "Choose a state", target: "tax-jurisdiction" },
    /* EXCLUDE NAMES WHAT IT LEAVES OUT (Yash, 2026-12-09) — nothing is excluded
       until it is picked; "All" is never the default of an exclude. */
    shiptos && d.shiptoMode === "exclude" && d.shiptos.some((s) => !s.shiptos.length) && { key: "ship", label: "Choose ship-tos to exclude", target: "tax-shiptos" },
    products && d.productMode === "exclude" && d.products.some((p) => !p.products.length) && { key: "prod", label: "Choose products to exclude", target: "tax-products" },
    !(d.rate > 0) && { key: "rate", label: "Enter a rate", target: "tax-rate" },
    amount && !d.components.some((c) => c.component) && { key: "comp", label: "Choose a component", target: "tax-components" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const create = () => {
    if (missing.length) return;
    const newId = createTax({ ...d, name: d.name.trim(), erpId: d.erpId.trim() });
    adoptDrafts(draftId, newId, d.name.trim());
    toast.success(`${d.name.trim()} created`);
    onClose();
  };

  /* REACH — the ship-tos and products a tax can land on, by its scope. */
  const reach = React.useMemo(() => reachOf(d, located, rows), [d, located, rows]);
  /* HOLIDAYS IN THE TAX'S HISTORY (PRD §7.1) — one timeline, newest first. */
  const entries: TimelineEntry[] = creating
    ? []
    : [...(store.audit[id!] ?? []), ...holidayAuditOf(hol, id!)]
        .sort((a, b) => a.at - b.at)
        .map((a) => ({ at: ISO(a.at), by: a.by, changes: [a.change] }));
  const hc = creating ? null : countsOf(hol, d.id);

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      size="data"
      fit={{ tables: [[200, 320, 52]], rail: true }}
      createTitle="Add tax"
      editTitle={d.name || "Tax"}
      createAction="Create tax"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={
        creating ? undefined : (
          <span className="flex items-center gap-1.5">
            {d.active ? <Pill kind="success">Active</Pill> : <Pill>Deactivated</Pill>}
            {located && hc?.current && <Pill kind="caution">{["On holiday", hc.current.relief.mode !== "suspend" && reliefText(hc.current.relief, d), fmtUntil(hc.current.end)].filter(Boolean).join(" · ")}</Pill>}
            <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />
          </span>
        )
      }
      headerSubtitle={<span className="text-sm text-muted-foreground">{creating ? "Pricing setup" : `Tax · ${TYPE_LABEL[d.type]}`}</span>}
      onSubmit={create}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="tax-details">
            <div className="grid grid-cols-2 gap-4">
              <SheetField label="Name" required>
                <Input value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Enter tax name" />
              </SheetField>
              <SheetField label="ERP ID" required>
                <Input value={d.erpId} onChange={(e) => patch({ erpId: e.target.value })} placeholder="Enter ERP ID" />
              </SheetField>
            </div>
            <SheetField label="Description">
              <Textarea value={d.desc} onChange={(e) => patch({ desc: e.target.value })} placeholder="Enter description" rows={2} />
            </SheetField>
            {!creating && (
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Active</span>
                <Switch checked={d.active} onCheckedChange={(v) => patch({ active: v })} aria-label="Active" />
              </div>
            )}
          </SheetSection>

          <SheetSection title="Tax type" id="tax-type">
            <Choice<TaxType>
              id="tax-type"
              value={d.type}
              options={[
                ["excise", TYPE_LABEL.excise],
                ["sales", TYPE_LABEL.sales],
              ]}
              onChange={(type) =>
                patch({
                  type,
                  basis: type === "sales" ? "amount" : d.basis,
                  /* Sales is per unit, in %. */
                  per: type === "sales" ? "unit" : d.per,
                  unit: type === "sales" ? "%" : d.unit,
                  /* Components are the type's own — a switch starts them over. */
                  components: [{ component: "", taxes: [] }],
                })
              }
            />
          </SheetSection>

          {located && d.type === "excise" && (
            <SheetSection title="Charge per" id="tax-per">
              <CardChoice<TaxPer>
                id="tax-per"
                value={d.per}
                options={[
                  ["unit", PER_LABEL.unit, "Tax is calculated and applied per line item in the order."],
                  ["delivery", PER_LABEL.delivery, "A flat tax applied once per order whenever it qualifies."],
                ]}
                onChange={(per) =>
                  patch(
                    per === "delivery"
                      ? { per, unit: "$", productMode: "include", components: [{ component: "", taxes: [] }] }
                      : { per, unit: d.basis === "quantity" ? "$" : "%" },
                  )
                }
              />
            </SheetSection>
          )}
          {located && <JurisdictionSection d={d} patch={patch} />}
          {shiptos && <ShiptoSection d={d} patch={patch} />}
          {products && <ProductSection d={d} patch={patch} includeOnly={perDelivery} />}
          <RateSection d={d} patch={patch} perDelivery={perDelivery} />
          {amount && <ComponentSection d={d} patch={patch} taxes={store.taxes} />}
          {located && <TaxHolidaysSection tax={creating ? { ...d, id: draftId } : d} />}
          {!creating && <ExemptSection taxId={d.id} />}
        </div>
        <SheetRail>
          <SummaryCard title="Reach">
            <dl className="flex flex-col">
              <RailRow variant="line" label="Tax type" value={TYPE_LABEL[d.type]} />
              <RailRow variant="line" label="Rate" value={rateText(d)} />
              {reach ? (
                <>
                  <RailRow variant="line" label="Customers" value={reach.customers.toLocaleString()} />
                  {located && hc && <RailRow variant="line" label="Tax holidays" value={`${hc.active} active · ${hc.scheduled} scheduled`} />}
                  <RailRow variant="total" label="Ship-tos" value={reach.shiptos.toLocaleString()} />
                </>
              ) : (
                <RailRow variant="total" label="Ship-tos" value="Assigned on pricing" />
              )}
            </dl>
          </SummaryCard>
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>
      <AlertDialog open={!!cut}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change the jurisdiction under tax holidays?</AlertDialogTitle>
            <AlertDialogDescription>
              {`The removed states or counties come off ${cut?.map((x) => x.h.name).join(", ")}. A holiday left with none is deleted.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setD((x) => ({ ...x, jurisdiction: saved.current.jurisdiction }));
                setCut(null);
              }}
            >
              Keep jurisdiction
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                applyCut(d.id, d.jurisdiction, d.name);
                commit(d);
                setCut(null);
              }}
            >
              Change jurisdiction
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RecordSheet>
  );
}

/** The configured ship-tos a tax's scope takes in. Excise without location-
 *  based taxes has no scope — it is assigned on a ship-to's pricing. */
function reachOf(d: Tax, located: boolean, rows: { configured: boolean; customerId: string; shiptoId: string; productId: string }[]) {
  if (d.type === "excise" && !located) return null;
  const stateOfShipto = (sid: string) => SHIPTOS.find((s) => s.id === sid)?.address.split(", ").slice(-1)[0] ?? "";
  const shipOk = (cid: string, sid: string) => {
    if (located || d.type !== "sales") return true;
    const hit = d.shiptos.some((s) => (!s.customer || s.customer === cid) && (s.shiptos.length ? s.shiptos.includes(sid) : d.shiptoMode === "include"));
    return d.shiptoMode === "include" ? hit : !hit;
  };
  const prodOk = (pid: string) => {
    const cat = PRODUCTS.find((p) => p.id === pid)?.categoryId ?? "";
    const hit = d.products.some((p) => (!p.category || p.category === cat) && (p.products.length ? p.products.includes(pid) : d.productMode === "include"));
    return d.productMode === "include" ? hit : !hit;
  };
  /* Counties are not on the sample ship-tos — a state match stands in. */
  const jurOk = (sid: string) => !located || d.jurisdiction.some((j) => j.state === ALL_STATES || (j.state && j.state === stateOfShipto(sid)));
  const hit = rows.filter((r) => r.configured && jurOk(r.shiptoId) && shipOk(r.customerId, r.shiptoId) && prodOk(r.productId));
  return { customers: uniq(hit.map((r) => r.customerId)).length, shiptos: uniq(hit.map((r) => r.shiptoId)).length };
}

/** A HELD CONTROL — dead, its reason on hover or focus (IX-8). */
function Held({ reason, children, className }: { reason: string | false; children: React.ReactNode; className?: string }) {
  if (!reason) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div tabIndex={0} className={cn("cursor-not-allowed rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none", className)}>
          <div className="pointer-events-none">{children}</div>
        </div>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{reason}</TooltipContent>
    </Tooltip>
  );
}

/** A RADIO ROW. An option may be held, its reason on hover. */
function Choice<T extends string>({ id, value, options, onChange, held }: { id: string; value: T; options: [T, string][]; onChange: (v: T) => void; held?: { value: T; reason: string | false } }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className="flex flex-wrap gap-6">
      {options.map(([v, text]) => {
        const off = held?.value === v && held.reason;
        return (
          <Held key={v} reason={off}>
            <div className="flex items-center gap-2">
              <RadioGroupItem value={v} id={`${id}-${v}`} disabled={!!off} />
              <Label htmlFor={`${id}-${v}`} className="font-normal">
                {text}
              </Label>
            </div>
          </Held>
        );
      })}
    </RadioGroup>
  );
}

/** RADIO CARDS (Yash, 2026-12-07 — Charge per; the line under each is
 *  against UX-96, raised with Pavan). FPDS Radio Buttons – 1. */
function CardChoice<T extends string>({ id, value, options, onChange }: { id: string; value: T; options: [T, string, string][]; onChange: (v: T) => void }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className="grid grid-cols-2 gap-4">
      {options.map(([v, text, sub]) => (
        <label
          key={v}
          htmlFor={`${id}-${v}`}
          className={cn(
            "flex items-start gap-3 rounded-md border border-border bg-fp-surface-1a p-4 transition-colors",
            "has-[[data-state=checked]]:border-ring has-[[data-state=checked]]:bg-fp-surface-1b",
          )}
        >
          <RadioGroupItem value={v} id={`${id}-${v}`} className="mt-0.5" />
          <span className="flex flex-col gap-1">
            <span className="text-sm font-medium">{text}</span>
            <span className="text-sm text-muted-foreground">{sub}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

/** INCLUDE OR EXCLUDE, ONCE FOR THE SECTION (Yash, 2026-12-05) — on its
 *  heading row: the rows below are what is included, or what is left out. */
function ModeChoice({ id, value, onChange }: { id: string; value: ScopeMode; onChange: (v: ScopeMode) => void }) {
  return <Choice<ScopeMode> id={id} value={value} options={MODES} onChange={onChange} />;
}

/* ----------------------------------------------------------- jurisdiction -- */

const ALL_ST = "All states";
const stateLabel = (c: string) => (c === ALL_STATES ? ALL_ST : (STATE_NAME[c] ?? ""));
const stateCode = (n: string) => (n === ALL_ST ? ALL_STATES : (STATE_CODES.find((c) => STATE_NAME[c] === n) ?? ""));

/** STATE → COUNTIES (location-based taxes) — a row per state, All states by
 *  default; no counties picked is every county of it. */
function JurisdictionSection({ d, patch }: { d: Tax; patch: Patch }) {
  const rows = d.jurisdiction.length ? d.jurisdiction : [{ state: ALL_STATES, counties: [] }];
  const setRow = (i: number, p: Partial<JurisdictionRow>) => patch({ jurisdiction: rows.map((j, k) => (k === i ? { ...j, ...p } : j)) });
  const everywhere = rows.some((j) => j.state === ALL_STATES);
  /* All states is the whole list — picked, it stands alone. */
  const pick = (i: number, codes: string[]) => {
    if (codes.includes(ALL_STATES)) return patch({ jurisdiction: [{ state: ALL_STATES, counties: [] }] });
    const next = rows.map((x, k) => (k === i ? { state: codes[0], counties: [] } : x));
    patch({ jurisdiction: [...next, ...codes.slice(1).map((state) => ({ state, counties: [] }))] });
  };
  return (
    <SheetSection
      title="Applicable jurisdiction"
      id="tax-jurisdiction"
      flush
      hanging={
        <HangingPick
          label="Add state"
          unitLabel="state"
          disabled={everywhere}
          options={STATE_CODES.map((c) => STATE_NAME[c])}
          taken={rows.filter((x) => x.state).map((x) => stateLabel(x.state))}
          onPick={(names) => patch({ jurisdiction: addPicked(rows, (x) => !x.state, names.map((n) => ({ state: stateCode(n), counties: [] }))) })}
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[36%]" />
          <col />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>
              <TableRequiredLabel required>State</TableRequiredLabel>
            </th>
            <th className={TH}>Counties</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {rows.map((j, i) => {
            const taken = rows.map((x) => x.state).filter((s, k) => s && k !== i);
            const one = j.state && j.state !== ALL_STATES;
            return (
              <tr key={i} className={TR}>
                <td className="relative p-0">
                  {/* SEVERAL STATES MAKE ROWS — the first fills this row, each other its
                      own. The checkbox list with its tabs (Yash, 2026-12-10); a state
                      another row holds is not offered. */}
                  <SelectionTabsMultiSelect
                    values={j.state ? [stateLabel(j.state)] : []}
                    options={STATE_CODES.filter((c) => !taken.includes(c)).map((c) => STATE_NAME[c])}
                    allOption={ALL_ST}
                    placeholder="Select state"
                    unitLabel="state"
                    aria-label={`State, row ${i + 1}`}
                    onChange={(v) => {
                      const codes = v.map(stateCode).filter((c) => c && !taken.includes(c));
                      if (codes.length) pick(i, codes);
                      else setRow(i, { state: "", counties: [] });
                    }}
                  />
                </td>
                <td className="relative p-0">
                  <SelectionTabsMultiSelect
                    values={j.state ? toAll(j.counties, ALL_K) : []}
                    options={one ? COUNTIES[j.state] : []}
                    allOption={ALL_K}
                    disabled={!one}
                    placeholder="Select counties"
                    unitLabel="county"
                    aria-label={`Counties, row ${i + 1}`}
                    onChange={(v) => setRow(i, { counties: fromAll(v, ALL_K) })}
                  />
                </td>
                <td className={BIN_TD}>
                  {rows.length > 1 && (
                    <TableRowRemove aria-label={`Remove ${stateLabel(j.state) || `state row ${i + 1}`}`} onRemove={() => patch({ jurisdiction: rows.filter((_, k) => k !== i) })} />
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

/* --------------------------------------------------------------- ship-tos -- */

/** SALES: WHO — customers and their ship-tos, included or left out. */
function ShiptoSection({ d, patch }: { d: Tax; patch: Patch }) {
  const tenant = useTenant();
  const customers = CUSTOMERS.filter((c) => customerIn(c.id, tenant));
  const setRow = (i: number, p: Partial<ShiptoScopeRow>) => patch({ shiptos: d.shiptos.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const ex = d.shiptoMode === "exclude";
  return (
    <SheetSection
      title="Ship-tos"
      id="tax-shiptos"
      flush
      action={<ModeChoice id="tax-ship-mode" value={d.shiptoMode} onChange={(shiptoMode) => patch({ shiptoMode })} />}
      hanging={
        <HangingPick
          label="Add customer"
          unitLabel="customer"
          options={customers.map((c) => c.name)}
          taken={d.shiptos.filter((s) => s.customer).map((s) => cname(s.customer))}
          onPick={(names) =>
            patch({
              /* An "All customers" row nobody narrowed gives way to the ones picked. */
              shiptos: addPicked(d.shiptos, (s) => !s.customer && !s.shiptos.length, names.map((n) => ({ customer: customers.find((c) => c.name === n)!.id, shiptos: [] }))),
            })
          }
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[40%]" />
          <col />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Customer</th>
            <th className={TH}>{modeHead(d.shiptoMode, "ship-tos")}</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {d.shiptos.map((s, i) => {
            const ships = SHIPTOS.filter((x) => (s.customer ? x.customerId === s.customer : customerIn(x.customerId, tenant)));
            return (
              <tr key={i} className={TR}>
                <td className="relative p-0">
                  {/* ONE VALUE — a row is one customer (or all); its ship-tos narrow it. */}
                  <TableCellSelect
                    value={s.customer ? cname(s.customer) : ALL_C}
                    options={[ALL_C, ...customers.map((c) => c.name)]}
                    aria-label={`Customer, row ${i + 1}`}
                    onChange={(n) => setRow(i, { customer: n === ALL_C ? "" : CUSTOMERS.find((c) => c.name === n)!.id, shiptos: [] })}
                  />
                </td>
                <td className="relative p-0">
                  <SelectionTabsMultiSelect
                    values={ex ? s.shiptos.map(sname) : toAll(s.shiptos.map(sname), ALL_S)}
                    options={[...s.shiptos.map(sname), ...ships.filter((x) => !s.shiptos.includes(x.id)).map((x) => x.name)]}
                    allOption={ex ? undefined : ALL_S}
                    placeholder={ex ? "Select ship-tos to exclude" : "Select ship-tos"}
                    unitLabel="ship-to"
                    aria-label={`Ship-tos, row ${i + 1}`}
                    onChange={(v) => setRow(i, { shiptos: (ex ? v : fromAll(v, ALL_S)).map((n) => SHIPTOS.find((x) => x.name === n)!.id) })}
                  />
                </td>
                <td className={BIN_TD}>
                  {d.shiptos.length > 1 && (
                    <TableRowRemove aria-label={`Remove ${s.customer ? cname(s.customer) : ALL_C}`} onRemove={() => patch({ shiptos: d.shiptos.filter((_, k) => k !== i) })} />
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

/* --------------------------------------------------------------- products -- */

function ProductSection({ d, patch, includeOnly }: { d: Tax; patch: Patch; includeOnly?: boolean }) {
  const setRow = (i: number, p: Partial<ProductScopeRow>) => patch({ products: d.products.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const catName = (id: string) => (id ? CATEGORIES.find((c) => c.id === id)!.name : ALL_G);
  const ex = !includeOnly && d.productMode === "exclude";
  return (
    <SheetSection
      title="Products"
      id="tax-products"
      flush
      action={includeOnly ? undefined : <ModeChoice id="tax-product-mode" value={d.productMode} onChange={(productMode) => patch({ productMode })} />}
      note={
        includeOnly ? (
          <SheetSectionNote label="About per delivery products">
            This tax applies once per delivery when one or more of these products is on the ticket.
          </SheetSectionNote>
        ) : undefined
      }
      hanging={
        <HangingPick
          label="Add category"
          unitLabel="category"
          options={CATEGORIES.map((c) => c.name)}
          taken={CATEGORIES.filter((c) => d.products.some((p) => p.category === c.id)).map((c) => c.name)}
          onPick={(names) =>
            patch({ products: addPicked(d.products, (p) => !p.category && !p.products.length, names.map((n) => ({ category: CATEGORIES.find((c) => c.name === n)!.id, products: [] }))) })
          }
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[40%]" />
          <col />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>{modeHead(d.productMode, "categories")}</th>
            <th className={TH}>{modeHead(d.productMode, "products")}</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {d.products.map((p, i) => {
            const opts = PRODUCTS.filter((x) => (ex ? x.categoryId === p.category : !p.category || x.categoryId === p.category));
            return (
              <tr key={i} className={TR}>
                <td className="relative p-0">
                  {/* ONE VALUE — a row is one category (or all); its products are picked beside it. */}
                  {/* EXCLUDE PICKS ITS CATEGORIES (Yash, 2026-12-09) — no "All
                      categories"; several picked become a row each. */}
                  {ex ? (
                    /* MULTI-PICK IS A CHECKBOX LIST (Yash, 2026-12-10) — the list with
                       its tabs; a category another row holds is not offered. */
                    <SelectionTabsMultiSelect
                      values={p.category ? [catName(p.category)] : []}
                      options={CATEGORIES.filter((c) => !d.products.some((x, k) => k !== i && x.category === c.id)).map((c) => c.name)}
                      placeholder="Select category"
                      unitLabel="category"
                      aria-label={`Product category, row ${i + 1}`}
                      onChange={(picked) => {
                        const ids = picked.map((n) => CATEGORIES.find((c) => c.name === n)!.id);
                        const rows = [...d.products];
                        rows.splice(i, 1, ...(ids.length ? ids.map((category) => (category === p.category ? p : { category, products: [] })) : [{ category: "", products: [] }]));
                        patch({ products: rows });
                      }}
                    />
                  ) : (
                    /* ONE VALUE — an included row is one category (or all); its products are picked beside it. */
                    <TableCellSelect
                      value={catName(p.category)}
                      placeholder="Select category"
                      options={[ALL_G, ...CATEGORIES.map((c) => c.name)]}
                      aria-label={`Product category, row ${i + 1}`}
                      onChange={(n) => setRow(i, { category: n === ALL_G ? "" : CATEGORIES.find((c) => c.name === n)!.id, products: [] })}
                    />
                  )}
                </td>
                <td className="relative p-0">
                  <SelectionTabsMultiSelect
                    values={ex ? p.products.map(pname) : toAll(p.products.map(pname), ALL_P)}
                    options={[...p.products.map(pname), ...opts.filter((x) => !p.products.includes(x.id)).map((x) => x.name)]}
                    allOption={ex ? undefined : ALL_P}
                    placeholder={ex ? "Select products to exclude" : "Select products"}
                    disabled={ex && !p.category}
                    unitLabel="product"

                    aria-label={`Products, row ${i + 1}`}
                    onChange={(v) => setRow(i, { products: (ex ? v : fromAll(v, ALL_P)).map((n) => PRODUCTS.find((x) => x.name === n)!.id) })}
                  />
                </td>
                <td className={BIN_TD}>
                  {d.products.length > 1 && (
                    <TableRowRemove aria-label={`Remove ${catName(p.category)}`} onRemove={() => patch({ products: d.products.filter((_, k) => k !== i) })} />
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

/* ------------------------------------------------------------------- rate -- */

/** A number typed as text — "0.0" stays "0.0" while it is being typed. */
function RateField({ value, unit, onChange }: { value: number; unit: string; onChange: (v: number) => void }) {
  const [t, setT] = React.useState(value ? String(value) : "");
  React.useEffect(() => {
    if ((Number(t) || 0) !== value) setT(value ? String(value) : "");
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <InputGroup>
      <InputGroupInput
        inputMode="decimal"
        value={t}
        placeholder="0.00"
        aria-label="Rate"
        onChange={(e) => {
          setT(e.target.value);
          onChange(Number(e.target.value) || 0);
        }}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** EXCISE PER UNIT: AMOUNT OR QUANTITY, in dev's order, the rate in $ or %
 *  (dev's unit picker). PER DELIVERY: a flat $. SALES: AMOUNT, %. */
function RateSection({ d, patch, perDelivery }: { d: Tax; patch: Patch; perDelivery: boolean }) {
  if (perDelivery)
    return (
      <SheetSection title="Rate" id="tax-rate">
        <SheetField label="Rate" required>
          <RateField value={d.rate} unit="$/delivery" onChange={(rate) => patch({ rate })} />
        </SheetField>
      </SheetSection>
    );
  const suffix = d.unit === "%" ? "%" : d.basis === "quantity" ? "$/gal" : "$";
  return (
    <SheetSection title="Rate calculation" id="tax-rate">
      {d.type === "excise" && (
        <Choice<TaxBasis>
          id="tax-basis"
          value={d.basis}
          options={[
            ["amount", BASIS_LABEL.amount],
            ["quantity", BASIS_LABEL.quantity],
          ]}
          onChange={(basis) => patch({ basis, rate: 0, unit: basis === "quantity" ? "$" : "%", components: [{ component: "", taxes: [] }] })}
        />
      )}
      {d.type === "excise" ? (
        <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-4">
          <SheetField label="Rate" required>
            <RateField value={d.rate} unit={suffix} onChange={(rate) => patch({ rate })} />
          </SheetField>
          <SheetField label="Unit">
            <Combobox className="w-full" value={d.unit} options={["$", "%"]} onValueChange={(u) => patch({ unit: u as TaxUnit })} aria-label="Unit" />
          </SheetField>
        </div>
      ) : (
        <SheetField label="Rate" required>
          <RateField value={d.rate} unit="%" onChange={(rate) => patch({ rate })} />
        </SheetField>
      )}
    </SheetSection>
  );
}

/* ------------------------------------------------------------- components -- */

/** WHAT IT IS CHARGED ON — the type's own components (dev). Fee is every
 *  applicable fee on the order; Other taxes are the taxes picked.
 *  EXCISE (Yash, 2026-12-10) — the first row is Base price or Total amount at
 *  product level; after Base price, Margin, Fee and Other taxes can be added. */
function ComponentSection({ d, patch, taxes }: { d: Tax; patch: Patch; taxes: Tax[] }) {
  const excise = d.type === "excise";
  const setRow = (i: number, p: Partial<ComponentRow>) =>
    patch({
      components: d.components
        .map((c, k) => (k === i ? { ...c, ...p } : c))
        /* Total amount at product level holds the rest — the added rows go. */
        .filter((_, k) => !(excise && i === 0 && k > 0 && p.component !== undefined && p.component !== "basePrice")),
    });
  const ownOf = (i: number): TaxComponent[] => (!excise ? COMPONENTS_OF.sales : i === 0 ? COMPONENTS_OF.excise : AFTER_BASE);
  const own = excise ? (d.components[0]?.component === "basePrice" ? [...COMPONENTS_OF.excise.slice(0, 1), ...AFTER_BASE] : COMPONENTS_OF.excise.slice(0, 1)) : COMPONENTS_OF.sales;
  const others = taxes.filter((t) => t.id !== d.id && t.active);
  const tname = (id: string) => taxes.find((t) => t.id === id)?.name ?? id;
  const used = d.components.map((c) => c.component);
  return (
    <SheetSection
      title="Taxable components"
      id="tax-components"
      flush
      hanging={
        <HangingPick
          label="Add component"
          unitLabel="component"
          options={(excise && d.components.length ? own.slice(1) : own).map((o) => COMPONENT_LABEL[o])}
          taken={own.filter((o) => used.includes(o)).map((o) => COMPONENT_LABEL[o])}
          onPick={(names) => patch({ components: addPicked(d.components, (c) => !c.component, names.map((l) => ({ component: own.find((o) => COMPONENT_LABEL[o] === l)!, taxes: [] }))) })}
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[40%]" />
          <col />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>
              <TableRequiredLabel required>Component</TableRequiredLabel>
            </th>
            <th className={TH}>Value</th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {d.components.map((c, i) => (
            <tr key={i} className={TR}>
              <td className="relative p-0">
                {/* ONE VALUE — a row is one component; what it takes sits beside it. */}
                <TableCellSelect
                  value={c.component ? COMPONENT_LABEL[c.component] : ""}
                  placeholder="Select component"
                  options={ownOf(i).filter((o) => o === c.component || !used.includes(o)).map((o) => COMPONENT_LABEL[o])}
                  aria-label={`Component, row ${i + 1}`}
                  onChange={(l) => setRow(i, { component: (ownOf(i).find((o) => COMPONENT_LABEL[o] === l) ?? "") as TaxComponent | "", taxes: [] })}
                />
              </td>
              <td className="relative p-0">
                {c.component === "otherTaxes" ? (
                  <SelectionTabsMultiSelect
                    values={c.taxes.map(tname)}
                    options={others.map((t) => t.name)}
                    placeholder="Select taxes"
                    unitLabel="tax"
                    aria-label={`Taxes, row ${i + 1}`}
                    onChange={(v) => setRow(i, { taxes: v.map((n) => others.find((t) => t.name === n)?.id ?? n) })}
                  />
                ) : c.component ? (
                  <span className="flex h-11 items-center px-3 text-sm text-muted-foreground">
                    {c.component === "fees" ? "All applicable fees" : "Not applicable"}
                  </span>
                ) : (
                  /* ONE VALUE — waits for its component; Other taxes opens it. */
                  <TableCellSelect value="" placeholder="Select value" options={[]} disabled aria-label={`Value, row ${i + 1}`} onChange={() => {}} />
                )}
              </td>
              <td className={BIN_TD}>
                {/* Excise's first row holds the rest — it changes, never goes. */}
                {d.components.length > 1 && !(excise && i === 0) && (
                  <TableRowRemove aria-label={`Remove component row ${i + 1}`} onRemove={() => patch({ components: d.components.filter((_, k) => k !== i) })} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SheetSection>
  );
}

/* --------------------------------------------------------- exempt customers -- */

/** EXEMPT CUSTOMERS (ClickUp 86ey1de6y) — read only here; a customer opens
 *  its exemptions, where they are changed. */
function ExemptSection({ taxId }: { taxId: string }) {
  const ex = useExemptions();
  const tenant = useTenant();
  const [open, setOpen] = React.useState<string | null>(null);
  const list = exemptCustomersOf(ex, taxId).filter((e) => customerIn(e.customerId, tenant));
  return (
    <SheetSection title="Exempt customers" id="tax-exempt" flush>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[40%]" />
          <col className="w-[30%]" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Customer</th>
            <th className={TH}>Reason</th>
            <th className={TH}>Certificate no.</th>
          </tr>
        </thead>
        <tbody>
          {list.length === 0 ? (
            <tr className={TR}>
              <td colSpan={3} className="px-3 text-sm text-muted-foreground">
                No customer is exempt from this tax.
              </td>
            </tr>
          ) : (
            list.map((e) => (
              <tr key={e.id} className={TR}>
                <td className="px-3">
                  <button type="button" className="truncate text-sm text-foreground underline-offset-4 hover:underline" onClick={() => setOpen(e.customerId)}>
                    {cname(e.customerId)}
                  </button>
                </td>
                <td className="truncate px-3 text-sm">{reasonText(e)}</td>
                <td className="relative p-0">
                  <CertCell customerId={e.customerId} taxId={taxId} label={cname(e.customerId)} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      {open && <ExemptionSheet customerId={open} level={2} onClose={() => setOpen(null)} />}
    </SheetSection>
  );
}

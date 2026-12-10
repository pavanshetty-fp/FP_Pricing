import * as React from "react";
import { toast } from "sonner";
import { ChevronDown, Copy, History, MoreHorizontal, Pencil, Plus, Power, Sparkles, Trash2, Truck } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { Combobox } from "@/components/ui/combobox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Pill } from "@/components/ui/pill";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { SheetField, SheetSection, SheetSectionNote } from "@/components/side-sheet/parts";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { TableCellInput, TableCellMultiSelect, TableCellSelect, TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { TwoLineCell, type ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, RailCard, RailRow, SheetRail, SummaryCard, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { uniq } from "./changeLog";
import { MARKET_NAMES } from "./bulkRules";
import { takeFreightToOpen } from "./pricingNav";
import { ReachCount, type ReachRow } from "./ShiptoFreight";
import { useChangeLog } from "./changeLogStore";
import { factsOf } from "./pricingConfig";
import { VENDORS, useHubMap } from "./fees";
import { HistorySheet, type HistoryItem } from "./HistorySheet";
import { fitColumns } from "./fitColumns";
import { CATEGORIES, CUSTOMERS, PRODUCTS, SHIPTOS, shiptoOf, stateOf } from "./seed";
import { customerIn, inTenant, useTenant } from "./tenant";
import { ALL_STATES, COUNTIES, STATE_CODES, STATE_NAME, type JurisdictionRow } from "./taxes";
import {
  HUB_NAMES,
  type Scope,
  KIND_LABEL,
  LEVEL_LABEL,
  freightById,
  shownLevel,
  sourceText,
  MILES_LABEL,
  MULTI_LABEL,
  PLANTS,
  START_LABEL,
  applyLevel,
  applyText,
  bandTotal,
  blankFreight,
  categoriesText,
  createFreight,
  createOrigin,
  freightEdits,
  fuelOf,
  headerText,
  matchesFor,
  plantType,
  pumpOf,
  rangeText,
  rateOf,
  rateSpan,
  setFreightActive,
  updateFreight,
  updateOrigin,
  useFreight,
  type Band,
  type FeeType,
  type Freight,
  type FreightKind,
  type FreightStart,
  type HeaderFee,
  type HeaderLevel,
  type Lane,
  type LaneRange,
  type Level,
  type MilesCalc,
  type MultiDrop,
  type OriginGroup,
  type Place,
  type RateGroup,
  type RateMode,
} from "./freight";

/*
  PRICING SETUP › FREIGHT (Yash, 2026-12-07) — dev's four pages on one menu
  entry, nested in the sidebar as dev has it: Customer freight · Contract
  freight rate · Standard freight rate · Origin group. Each is the shared list; a
  record opens on the record sheet, autosaving; a new one is created from
  the footer.
*/

type Seg = "customer" | "contract" | "standard" | "origin";

const cname = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? "";
const sname = (id: string) => SHIPTOS.find((s) => s.id === id)?.name ?? id;
const catName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
const ISO = (t: number) => new Date(t).toISOString();
const statusPill = (on: boolean) => (on ? <Pill kind="success">Active</Pill> : <Pill>Deactivated</Pill>);

/** WHERE EACH SHIP-TO SITS — its hub, market, state and county, for Apply to.
 *  Worked out once per set of rows and shared by every screen (a page switch
 *  used to work it out again, which made it stall). */
const PLACES = new WeakMap<object, Map<string, Place>>();
export function usePlaces(): Map<string, Place> {
  const log = useChangeLog();
  const hub = useHubMap(log.rows, log.entityMap);
  return React.useMemo(() => {
    const hit = PLACES.get(log.rows);
    if (hit && PLACES.get(log.entityMap) === hit) return hit;
    const m = new Map<string, Place>();
    for (const r of log.rows) {
      if (m.has(r.shiptoId)) continue;
      const s = shiptoOf(r.shiptoId);
      if (!s) continue;
      m.set(r.shiptoId, {
        shiptoId: s.id,
        customerId: s.customerId,
        hub: hub(s.id),
        market: log.entityMap.get(r.market)?.name ?? "",
        state: stateOf(s),
        county: factsOf(r, log.entityMap).county,
      });
    }
    PLACES.set(log.rows, m);
    PLACES.set(log.entityMap, m);
    return m;
  }, [log.rows, log.entityMap, hub]);
}

/** A PRICING ROW'S PLACE — its own market (freight follows the row, as the
 *  assignment ticket has it), the ship-to's hub, state and county. */
export function placeOfRow(places: Map<string, Place>, row: { shiptoId: string; market: string }, ents: Map<string, { name: string }>): Place | undefined {
  const p = places.get(row.shiptoId);
  return p && { ...p, market: ents.get(row.market)?.name ?? p.market };
}

export function FreightSetupScreen({ page: seg }: { page: Seg }) {
  /* A SHIP-TO'S "OPEN CONTRACT" LANDS HERE WITH THE FREIGHT OPEN. */
  const [open, setOpen] = React.useState<{ kind: FreightKind; id: string | null; from?: string } | null>(() => {
    const id = takeFreightToOpen();
    const f = id ? freightById(id) : undefined;
    return f ? { kind: f.kind, id: f.id } : null;
  });
  const [origin, setOrigin] = React.useState<{ id: string | null } | null>(null);
  const [history, setHistory] = React.useState<string | null>(null);
  return (
    <>
      {seg === "customer" && <CustomerFreightList onOpen={(f) => setOpen({ kind: f.kind, id: f.id })} />}
      {seg === "contract" && <FreightList kind="contract" onOpen={setOpen} onHistory={setHistory} />}
      {seg === "standard" && <FreightList kind="standard" onOpen={setOpen} onHistory={setHistory} />}
      {seg === "origin" && <OriginList onOpen={(id) => setOrigin({ id })} onHistory={setHistory} />}
      {open && <FreightSheet key={`${open.id ?? "new"}:${open.from ?? ""}:${open.kind}`} kind={open.kind} id={open.id} from={open.from} onClose={() => setOpen(null)} />}
      {origin && <OriginSheet key={origin.id ?? "new"} id={origin.id} onClose={() => setOrigin(null)} />}
      {history && <FreightHistorySheet id={history} onClose={() => setHistory(null)} />}
    </>
  );
}


function FreightHistorySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const store = useFreight();
  const name = store.freights.find((f) => f.id === id)?.name ?? store.origins.find((o) => o.id === id)?.name ?? "";
  const items: HistoryItem[] = (store.audit[id] ?? []).map((a, k) => ({ key: `${id}-${k}`, at: a.at, action: a.action, change: a.change, text: a.change, by: a.by }));
  return <HistorySheet title={`${name} history`} subtitle="Freight" items={items} onClose={onClose} historyKey="pricing-setup-activity-freight" />;
}

// -------------------------------------------------------- customer freight --

/** A row of the read-only roll-up: a contract lane, or a standard freight on
 *  one customer's ship-tos. */
interface CfRow {
  id: string;
  freight: Freight;
  customer: string;
  origin: string;
  shiptos: number;
  carrier: string;
  rate: string;
}
type CK = "customer" | "origin" | "destination" | "carrier" | "rate" | "group" | "actions";
const CF_COLUMNS: ListColumn<CK>[] = [
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "origin", label: "Origin", width: 200, sortable: true },
  { key: "destination", label: "Destination", width: 140, sortable: true },
  { key: "carrier", label: "Carrier", width: 150, sortable: true },
  { key: "rate", label: "Rate", width: 190, sortable: true },
  { key: "group", label: "Freight group", width: 230, sortable: true },
  { key: "actions", label: "", width: 44 },
];

function CustomerFreightList({ onOpen }: { onOpen: (f: Freight) => void }) {
  const store = useFreight();
  const tenant = useTenant();
  const places = usePlaces();
  const rows = React.useMemo(() => {
    const out: CfRow[] = [];
    for (const f of store.freights) {
      if (!f.active || !inTenant(f.tenant, tenant)) continue;
      if (f.kind === "contract") {
        if (!customerIn(f.customer, tenant)) continue;
        f.lanes.forEach((l, i) =>
          out.push({
            id: `${f.id}:${i}`,
            freight: f,
            customer: f.customer,
            origin: l.origin || "—",
            shiptos: l.shiptos.length || SHIPTOS.filter((s) => s.customerId === f.customer).length,
            carrier: "—",
            rate: laneRateText(l),
          }),
        );
        continue;
      }
      /* STANDARD — one row per customer it reaches, its ship-tos counted. */
      const per = new Map<string, number>();
      for (const p of places.values()) {
        if (!customerIn(p.customerId, tenant)) continue;
        if ((store.excluded[p.shiptoId] ?? []).includes(f.id)) continue;
        if (!(store.pinned[p.shiptoId] ?? []).includes(f.id) && !applyLevel(f, p)) continue;
        per.set(p.customerId, (per.get(p.customerId) ?? 0) + 1);
      }
      for (const [c, n] of per)
        out.push({
          id: `${f.id}:${c}`,
          freight: f,
          customer: c,
          origin: f.start === "benchmark" ? f.benchmark || START_LABEL.benchmark : START_LABEL[f.start],
          shiptos: n,
          carrier: f.carrierOn ? f.carrier : "—",
          rate: rateSpan(f),
        });
    }
    return out.sort((a, b) => cname(a.customer).localeCompare(cname(b.customer)) || a.freight.name.localeCompare(b.freight.name));
  }, [store, places, tenant]);
  const text = (r: CfRow, key: CK): string => {
    switch (key) {
      case "customer":
        return cname(r.customer);
      case "origin":
        return r.origin;
      case "destination":
        return `${r.shiptos} ${r.shiptos === 1 ? "ship-to" : "ship-tos"}`;
      case "carrier":
        return r.carrier;
      case "rate":
        return r.rate;
      case "group":
        return r.freight.name;
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(CF_COLUMNS, rows, (r, k) => [text(r, k)], []), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = (["customer", "group", "carrier"] as CK[]).map((key) => ({
    key,
    label: CF_COLUMNS.find((c) => c.key === key)!.label,
    options: uniq(rows.map((r) => text(r, key))).sort(),
  }));
  return (
    <StandardList<CfRow, CK>
      rows={rows}
      columns={columns}
      rowId={(r) => r.id}
      text={text}
      sortValue={(r, k) => (k === "destination" ? r.shiptos : undefined)}
      renderCell={(r, key) => {
        if (key === "group") return <TwoLineCell title={r.freight.name} description={KIND_LABEL[r.freight.kind]} />;
        if (key === "carrier" || key === "origin") return r[key] === "—" ? <span className="text-muted-foreground">—</span> : r[key];
        return text(r, key);
      }}
      facets={facets}
      facetValues={(r, k) => [text(r, k as CK)]}
      storageKey="pricing-setup-freight-customer"
      noun="freight rates"
      nounOne="freight rate"
      searchPlaceholder="Search customer freight…"
      onOpen={(r) => onOpen(r.freight)}
      openLabel={(r) => `Open ${r.freight.name}`}
      emptyIcon={<Truck />}
    />
  );
}

const laneRateText = (l: Lane) => {
  if (l.rateType === "flat") return l.flat ? rateOf(l.flat) : "—";
  if (!l.ranges.length) return "—";
  const vals = l.ranges.map((r) => r.rate);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return lo === hi ? rateOf(lo) : `$${lo.toFixed(3)} – ${rateOf(hi)}`;
};

// ------------------------------------------------------ contract / standard --

type FK = "name" | "customer" | "lanes" | "apply" | "categories" | "carrier" | "rate" | "header" | "status" | "actions";
const CONTRACT_COLUMNS: ListColumn<FK>[] = [
  { key: "name", label: "Freight group", width: 240, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "lanes", label: "Lanes", width: 110, sortable: true },
  { key: "rate", label: "Rate", width: 190, sortable: true },
  { key: "header", label: "Header fee", width: 180, sortable: true },
  { key: "status", label: "Status", width: 120, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const STANDARD_COLUMNS: ListColumn<FK>[] = [
  { key: "name", label: "Freight group", width: 240, sortable: true },
  { key: "apply", label: "Apply to", width: 220, sortable: true },
  { key: "categories", label: "Product categories", width: 170, sortable: true },
  { key: "carrier", label: "Carrier", width: 150, sortable: true },
  { key: "rate", label: "Rate", width: 190, sortable: true },
  { key: "header", label: "Header fee", width: 180, sortable: true },
  { key: "status", label: "Status", width: 120, sortable: true },
  { key: "actions", label: "", width: 44 },
];

function FreightList({
  kind,
  onOpen,
  onHistory,
}: {
  kind: FreightKind;
  onOpen: (o: { kind: FreightKind; id: string | null; from?: string }) => void;
  onHistory: (id: string) => void;
}) {
  const store = useFreight();
  const tenant = useTenant();
  const rows = React.useMemo(
    () => store.freights.filter((f) => f.kind === kind && inTenant(f.tenant, tenant) && (kind === "standard" || customerIn(f.customer, tenant))),
    [store.freights, kind, tenant],
  );
  const [off, setOff] = React.useState<Freight | null>(null);
  const base = kind === "contract" ? CONTRACT_COLUMNS : STANDARD_COLUMNS;
  const text = (f: Freight, key: FK): string => {
    switch (key) {
      case "name":
        return f.name;
      case "customer":
        return cname(f.customer);
      case "lanes":
        return `${f.lanes.length} ${f.lanes.length === 1 ? "lane" : "lanes"}`;
      case "apply":
        return applyText(f);
      case "categories":
        return categoriesText(f, catName);
      case "carrier":
        return f.carrierOn ? f.carrier : "—";
      case "rate":
        return rateSpan(f);
      case "header":
        return headerText(f.header);
      case "status":
        return f.active ? "Active" : "Deactivated";
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(base, rows, (f, k) => [text(f, k)], ["status"]), [rows, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const facets: ListFacet[] = ((kind === "contract" ? ["customer", "status"] : ["carrier", "status"]) as FK[]).map((key) => ({
    key,
    label: base.find((c) => c.key === key)!.label,
    options: uniq(rows.map((f) => text(f, key))).sort(),
  }));
  const noun = kind === "contract" ? "contract freight" : "standard freight";
  return (
    <>
      <StandardList<Freight, FK>
          rows={rows}
        columns={columns}
        rowId={(f) => f.id}
        text={text}
        sortValue={(f, k) => (k === "lanes" ? f.lanes.length : undefined)}
        renderCell={(f, key) => {
          if (key === "status") return statusPill(f.active);
          if (key === "carrier" && !f.carrierOn) return <span className="text-muted-foreground">—</span>;
          if (key === "header" && !f.header.on) return <span className="text-muted-foreground">Not applied</span>;
          return text(f, key);
        }}
        rowMenu={(f) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${f.name}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => onOpen({ kind, id: f.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onHistory(f.id)}>
                <History />
                History
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onOpen({ kind, id: null, from: f.id })}>
                <Copy />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                variant={f.active ? "destructive" : "default"}
                onSelect={() => {
                  if (f.active) return setOff(f);
                  setFreightActive(f.id, true);
                  toast.success(`${f.name} activated`);
                }}
              >
                <Power />
                {f.active ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={facets}
        facetValues={(f, k) => [text(f, k as FK)]}
        storageKey={`pricing-setup-freight-${kind}`}
        noun={noun}
        nounOne={noun}
        searchPlaceholder={`Search ${noun}…`}
        ctaLabel={kind === "contract" ? "Add contract freight" : "Add standard freight"}
        onCreate={() => onOpen({ kind, id: null })}
        onOpen={(f) => onOpen({ kind, id: f.id })}
        openLabel={(f) => `Open ${f.name}`}
        emptyIcon={<Truck />}
      />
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
                setFreightActive(off.id, false);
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

// ------------------------------------------------------------ origin groups --

type OK = "name" | "plants" | "lanes" | "actions";
const ORIGIN_COLUMNS: ListColumn<OK>[] = [
  { key: "name", label: "Origin group", width: 260, sortable: true },
  { key: "plants", label: "Terminals and bulk plants", width: 380, sortable: true },
  { key: "lanes", label: "Contract lanes", width: 160, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const lanesFrom = (freights: Freight[], name: string) => freights.reduce((n, f) => n + f.lanes.filter((l) => l.origin === name).length, 0);

function OriginList({ onOpen, onHistory }: { onOpen: (id: string | null) => void; onHistory: (id: string) => void }) {
  const store = useFreight();
  const text = (o: OriginGroup, key: OK): string =>
    key === "name"
      ? o.name
      : key === "plants"
        ? o.plants.length <= 2
          ? o.plants.join(", ")
          : `${o.plants.slice(0, 2).join(", ")} +${o.plants.length - 2}`
        : key === "lanes"
          ? String(lanesFrom(store.freights, o.name))
          : "";
  const columns = React.useMemo(() => fitColumns(ORIGIN_COLUMNS, store.origins, (o, k) => [text(o, k)], []), [store.origins]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <StandardList<OriginGroup, OK>
      rows={store.origins}
      columns={columns}
      rowId={(o) => o.id}
      text={text}
      sortValue={(o, k) => (k === "plants" ? o.plants.length : k === "lanes" ? lanesFrom(store.freights, o.name) : undefined)}
      renderCell={(o, key) => (key === "plants" ? <TwoLineCell title={text(o, key)} description={o.plants.slice(0, 3).join(", ")} /> : text(o, key))}
      rowMenu={(o) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${o.name}`} onClick={(e) => e.stopPropagation()}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={() => onOpen(o.id)}>
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onHistory(o.id)}>
              <History />
              History
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      facets={[]}
      facetValues={() => []}
      storageKey="pricing-setup-freight-origin"
      noun="origin groups"
      nounOne="origin group"
      searchPlaceholder="Search origin groups…"
      ctaLabel="Add origin group"
      onCreate={() => onOpen(null)}
      onOpen={(o) => onOpen(o.id)}
      openLabel={(o) => `Open ${o.name}`}
      emptyIcon={<Truck />}
    />
  );
}

function OriginSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const store = useFreight();
  const creating = id === null;
  const [start] = React.useState<OriginGroup>(() => store.origins.find((o) => o.id === id) ?? { id: "", name: "", plants: [] });
  const [d, setD] = React.useState(start);
  const saveState = useDraftSaveState(d);
  const saved = React.useRef(start);
  React.useEffect(() => {
    if (creating) return;
    const t = window.setTimeout(() => {
      if (!d.name.trim() || !d.plants.length) return;
      const edits: string[] = [];
      if (saved.current.name !== d.name) edits.push(`Name: ${saved.current.name} → ${d.name}`);
      if (saved.current.plants.join() !== d.plants.join()) edits.push("Terminals and bulk plants changed");
      saved.current = d;
      updateOrigin(d, edits);
    }, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "og-details" },
    !d.plants.length && { key: "plants", label: "Add a terminal or bulk plant", target: "og-plants" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];
  const entries: TimelineEntry[] = creating ? [] : [...(store.audit[id!] ?? [])].reverse().map((a) => ({ at: ISO(a.at), by: a.by, changes: [a.change] }));
  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      size="data"
      fit={{ tables: [[480]], rail: true }}
      createTitle="Add origin group"
      editTitle={d.name || "Origin group"}
      createAction="Create origin group"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={creating ? undefined : <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">{creating ? "Freight" : "Origin group"}</span>}
      onSubmit={() => {
        if (missing.length) return;
        createOrigin({ ...d, name: d.name.trim() });
        toast.success(`${d.name.trim()} created`);
        onClose();
      }}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="og-details">
            <SheetField label="Name" required>
              <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Enter origin group name" />
            </SheetField>
            <div id="og-plants">
              <SheetField label="Setup group" required>
                <ChipPicker label="Terminals and bulk plants" values={d.plants} options={PLANTS} onChange={(plants) => setD({ ...d, plants })} />
              </SheetField>
            </div>
          </SheetSection>
        </div>
        <SheetRail>
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>
    </RecordSheet>
  );
}

// ------------------------------------------------------------- the sheet --

const TH = "px-3 py-2.5 text-left text-sm font-medium";
const TR = "group/row h-11 border-b border-border last:border-b-0";
const BIN_TD = "sticky right-0 z-10 bg-popover p-0 text-center";
const BIN_TH = "sticky right-0 z-10 bg-fp-table-header";
const ALL_S = "All ship-tos";
const ALL_ST = "All states";
const toAll = (xs: string[], all: string) => (xs.length ? xs : [all]);
const fromAll = (xs: string[], all: string) => (xs.includes(all) ? [] : xs);
const num = (s: string) => (s.trim() === "" ? 0 : Number(s) || 0);

type Patch = (p: Partial<Freight>) => void;

function FreightSheet({ kind, id, from, onClose }: { kind: FreightKind; id: string | null; from?: string; onClose: () => void }) {
  const store = useFreight();
  const tenant = useTenant();
  const places = usePlaces();
  const creating = id === null;
  const [start] = React.useState<Freight>(() => {
    const src = store.freights.find((f) => f.id === (id ?? from));
    if (!src) return blankFreight(kind, tenant);
    return id ? src : { ...src, id: "", name: `${src.name} (copy)` };
  });
  const [d, setD] = React.useState<Freight>(start);
  const saveState = useDraftSaveState(d);
  const patch: Patch = (p) => setD((x) => ({ ...x, ...p }));
  const contract = d.kind === "contract";
  /** The open rate group — the preview prices the table on screen. */
  const [tab, setTab] = React.useState(0);

  const valid = (f: Freight) =>
    !!f.name.trim() &&
    (contract
      ? !!f.customer && f.lanes.length > 0 && f.lanes.every((l) => l.origin && (l.rateType === "flat" ? l.flat > 0 : l.ranges.length > 0))
      : applyText(f) !== "Not set" && (!f.carrierOn || !!f.carrier) && (f.start !== "benchmark" || !!f.benchmark) && (f.rateMode === "one" ? f.bands.length > 0 : f.groups.some((g) => g.categories.length)));

  /* AUTOSAVE — an existing freight, 600ms after an edit settles, when whole.
     History keeps one entry for this visit: what changed since it opened. */
  const [session] = React.useState(() => `v${Date.now().toString(36)}`);
  React.useEffect(() => {
    if (creating) return;
    const t = window.setTimeout(() => {
      if (!valid(d)) return;
      updateFreight(d, freightEdits(start, d), session);
    }, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a freight group name", target: "fr-details" },
    contract && !d.customer && { key: "customer", label: "Choose a customer", target: "fr-details" },
    contract && d.lanes.some((l) => !l.origin) && { key: "origin", label: "Choose an origin", target: "fr-lanes" },
    contract && d.lanes.some((l) => (l.rateType === "flat" ? !(l.flat > 0) : !l.ranges.length)) && { key: "rate", label: "Enter a rate", target: "fr-lanes" },
    !contract && d.carrierOn && !d.carrier && { key: "carrier", label: "Choose a carrier", target: "fr-details" },
    !contract && d.start === "benchmark" && !d.benchmark && { key: "bench", label: "Choose a benchmark terminal", target: "fr-distance" },
    !contract && d.rateMode === "category" && !d.groups.some((g) => g.categories.length) && { key: "groups", label: "Choose categories", target: "fr-rates" },
    !contract && (d.rateMode === "one" ? d.bands : d.groups.flatMap((g) => g.bands)).some((b) => !(b.base > 0)) && { key: "base", label: "Enter base rates", target: "fr-rates" },
    d.header.on && (d.header.level === "order" ? !(d.header.minGal > 0 && d.header.fee > 0) : !d.header.rows.length || d.header.rows.some((r) => !r.category || !(r.minGal > 0 && r.fee > 0))) && {
      key: "header",
      label: "Finish the header fee",
      target: "fr-header",
    },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  /* REACH — the ship-tos it lands on, by how they match. */
  const reach = React.useMemo(() => {
    const by = new Map<Level, number>();
    let applied = 0;
    const rows: ReachRow[] = [];
    for (const p of places.values()) {
      if (!customerIn(p.customerId, tenant)) continue;
      let level: Level | null = null;
      if (contract) level = d.customer === p.customerId && d.lanes.some((l) => !l.shiptos.length || l.shiptos.includes(p.shiptoId)) ? "contract" : null;
      else if ((store.excluded[p.shiptoId] ?? []).includes(d.id) || store.noFreight[p.shiptoId]) level = null;
      else level = (store.pinned[p.shiptoId] ?? []).includes(d.id) ? "pinned" : applyLevel(d, p);
      if (!level) continue;
      by.set(shownLevel(level, d), (by.get(shownLevel(level, d)) ?? 0) + 1);
      const first = !creating && d.active && matchesFor(p, d.carrierOn ? d.carrier : null)[0]?.freight.id === d.id;
      if (first) applied++;
      rows.push({ shiptoId: p.shiptoId, source: sourceText(level, p, d) });
    }
    return { by, total: [...by.values()].reduce((a, b) => a + b, 0), applied, rows };
  }, [d, places, store, tenant, contract, creating]);
  /* REACH IS WORKED OUT BY THE SERVER — a call on open and on every Apply
     to change; the card waits on it (Yash, 2026-12-07). */
  const reachKey = `${applyText(d)}|${d.scope}|${d.active}|${JSON.stringify(d.jurisdiction)}|${d.hubs}|${d.markets}|${JSON.stringify(d.lanes)}`;
  const [reachLoading, setReachLoading] = React.useState(true);
  React.useEffect(() => {
    setReachLoading(true);
    const t = window.setTimeout(() => setReachLoading(false), 700);
    return () => window.clearTimeout(t);
  }, [reachKey]);

  const entries: TimelineEntry[] = creating ? [] : [...(store.audit[id!] ?? [])].reverse().map((a) => ({ at: ISO(a.at), by: a.by, changes: [a.change] }));
  const title = contract ? "contract freight" : "standard freight";

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      size="data"
      fit={{ tables: contract ? [[200, 220, 140, 160, 52]] : [[90, 90, 110, 110, 110, 110, 52]], rail: true }}
      createTitle={`Add ${title}`}
      editTitle={d.name || "Freight"}
      createAction={`Create ${title}`}
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={
        creating ? undefined : (
          <span className="flex items-center gap-1.5">
            {statusPill(d.active)}
            <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />
          </span>
        )
      }
      headerSubtitle={<span className="text-sm text-muted-foreground">{creating ? "Freight" : `Freight · ${KIND_LABEL[d.kind]}`}</span>}
      onSubmit={() => {
        if (missing.length) return;
        createFreight({ ...d, name: d.name.trim() });
        toast.success(`${d.name.trim()} created`);
        onClose();
      }}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="fr-details">
            <div className={contract ? "grid grid-cols-2 gap-4" : "flex flex-col gap-4"}>
              <SheetField label="Freight group" required>
                <Input value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Enter freight group name" />
              </SheetField>
              {contract ? (
                <SheetField label="Customer" required>
                  <Combobox
                    className="w-full"
                    value={cname(d.customer)}
                    placeholder="Select customer"
                    options={CUSTOMERS.filter((c) => customerIn(c.id, tenant)).map((c) => c.name)}
                    /* THE LANES' SHIP-TOS ARE THE CUSTOMER'S — a new customer starts them over. */
                    onValueChange={(n) => patch({ customer: CUSTOMERS.find((c) => c.name === n)?.id ?? "", lanes: d.lanes.map((l) => ({ ...l, shiptos: [] })) })}
                    aria-label="Customer"
                  />
                </SheetField>
              ) : (
                <ToggleRow title="Carrier" text="Apply this rate only to deliveries made by one carrier company." on={d.carrierOn} onChange={(v) => patch({ carrierOn: v, carrier: v ? d.carrier : "" })}>
                  <SheetField label="Carrier company" required>
                    <Combobox className="w-full" value={d.carrier} placeholder="Select carrier" options={VENDORS} onValueChange={(carrier) => patch({ carrier })} aria-label="Carrier company" />
                  </SheetField>
                </ToggleRow>
              )}
            </div>
            {!creating && (
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Active</span>
                <Switch checked={d.active} onCheckedChange={(v) => patch({ active: v })} aria-label="Active" />
              </div>
            )}
          </SheetSection>

          {contract ? (
            <LaneSection d={d} patch={patch} />
          ) : (
            <>
              <ApplyToSection d={d} patch={patch} />
              <DistanceSection d={d} patch={patch} />
            </>
          )}
          <FeesSection d={d} patch={patch} />
          {!contract && <RateSection d={d} patch={patch} tab={tab} setTab={setTab} />}
        </div>
        <SheetRail>
          {!contract && <FreightPreview d={d} group={tab} />}
          {(() => {
            const Card = contract ? SummaryCard : RailCard;
            return (
              <Card title="Reach">
                <dl className={contract ? "flex flex-col" : "flex flex-col px-4 py-3"} aria-busy={reachLoading}>
                  {reachLoading ? (
                    [0, 1, 2].map((k) => (
                      <div key={k} className="flex items-center justify-between gap-3 py-1.5">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-4 w-10" />
                      </div>
                    ))
                  ) : (
                  <>
                  {[...reach.by.entries()].map(([level, n]) => (
                    <RailRow key={level} variant="line" label={LEVEL_LABEL[level]} value={n.toLocaleString()} />
                  ))}
                  <RailRow variant="line" label="Ship-tos" value={<ReachCount rows={reach.rows} title={`Ship-tos reached · ${d.name || "New freight"}`} />} />
                  {!creating && <RailRow variant="total" label="Applied first" value={reach.applied.toLocaleString()} />}
                  </>
                  )}
                </dl>
              </Card>
            );
          })()}
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>
    </RecordSheet>
  );
}

/** A number typed as text — "0.0" stays "0.0" while it is being typed. */
function NumField({ value, unit, label, onChange }: { value: number; unit: string; label: string; onChange: (v: number) => void }) {
  const [t, setT] = React.useState(value ? String(value) : "");
  React.useEffect(() => {
    if (num(t) !== value) setT(value ? String(value) : "");
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <InputGroup>
      <InputGroupInput
        inputMode="decimal"
        value={t}
        placeholder="0"
        aria-label={label}
        onChange={(e) => {
          setT(e.target.value);
          onChange(num(e.target.value));
        }}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A number cell — the table's own input, the text kept while typing. */
function NumCell({ value, prefix, suffix, label, placeholder, blank, autoFocus, onChange }: { value: number | null; prefix?: string; suffix?: string; label: string; placeholder?: string; blank?: boolean; autoFocus?: boolean; onChange: (v: number | null) => void }) {
  const show = (v: number | null) => (v === null || (blank && v === 0) ? "" : String(v));
  const [t, setT] = React.useState(show(value));
  React.useEffect(() => {
    const cur = t.trim() === "" ? null : num(t);
    if (cur !== value) setT(show(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <TableCellInput
      prefix={prefix}
      suffix={suffix}
      value={t}
      placeholder={placeholder}
      autoFocus={autoFocus}
      aria-label={label}
      onChange={(v) => {
        setT(v);
        onChange(v.trim() === "" ? null : num(v));
      }}
    />
  );
}

/* ------------------------------------------------------------------ lanes -- */

const RATE_TYPE: Record<Lane["rateType"], string> = { flat: "Flat", range: "Range based" };

function LaneSection({ d, patch }: { d: Freight; patch: Patch }) {
  const store = useFreight();
  const setLane = (i: number, p: Partial<Lane>) => patch({ lanes: d.lanes.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const [added, setAdded] = React.useState<number | null>(null);
  const [ranges, setRanges] = React.useState<number | null>(null);
  const ships = SHIPTOS.filter((s) => s.customerId === d.customer);
  const origins = [...store.origins.map((o) => o.name), ...PLANTS];
  return (
    <SheetSection
      title="Lanes"
      id="fr-lanes"
      flush
      hanging={
        <HangingAdd
          label="Add lane"
          onClick={() => {
            setAdded(d.lanes.length);
            patch({ lanes: [...d.lanes, { origin: "", shiptos: [], rateType: "flat", flat: 0, ranges: [] }] });
          }}
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[28%]" />
          <col />
          <col className="w-[18%]" />
          <col className="w-[22%]" />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>
              <TableRequiredLabel required>Origin</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Destination</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Rate type</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Rate per gal</TableRequiredLabel>
            </th>
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {d.lanes.map((l, i) => (
            <tr key={i} className={TR}>
              <td className="relative p-0">
                {/* ONE VALUE — a lane starts from one origin; another origin is another lane. */}
                <TableCellSelect
                  autoFocus={i === added}
                  value={l.origin}
                  placeholder="Select origin"
                  options={origins}
                  aria-label={`Origin, lane ${i + 1}`}
                  onChange={(origin) => setLane(i, { origin })}
                />
              </td>
              <td className="relative p-0">
                <SelectionTabsMultiSelect
                  values={d.customer ? toAll(l.shiptos.map(sname), ALL_S) : []}
                  options={ships.map((s) => s.name)}
                  allOption={ALL_S}
                  disabled={!d.customer}
                  placeholder="Select ship-tos"
                  unitLabel="ship-to"
                  aria-label={`Destination, lane ${i + 1}`}
                  onChange={(v) => setLane(i, { shiptos: fromAll(v, ALL_S).map((n) => ships.find((s) => s.name === n)!.id) })}
                />
              </td>
              <td className="relative p-0">
                {/* ONE VALUE — a lane is priced one way. */}
                <TableCellSelect
                  value={RATE_TYPE[l.rateType]}
                  options={[RATE_TYPE.flat, RATE_TYPE.range]}
                  aria-label={`Rate type, lane ${i + 1}`}
                  onChange={(v) => setLane(i, { rateType: v === RATE_TYPE.range ? "range" : "flat" })}
                />
              </td>
              <td className="relative p-0">
                {l.rateType === "flat" ? (
                  <NumCell value={l.flat} blank prefix="$" suffix="/gal" placeholder="0.000" label={`Rate per gal, lane ${i + 1}`} onChange={(v) => setLane(i, { flat: v ?? 0 })} />
                ) : (
                  <button
                    type="button"
                    className="flex h-11 w-full items-center px-3 text-left text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => setRanges(i)}
                  >
                    {l.ranges.length ? laneRateText(l) : "Configure rates"}
                  </button>
                )}
              </td>
              <td className={BIN_TD}>
                {d.lanes.length > 1 && <TableRowRemove aria-label={`Remove lane ${i + 1}`} onRemove={() => patch({ lanes: d.lanes.filter((_, k) => k !== i) })} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {ranges !== null && (
        <RangeDialog
          title={d.lanes[ranges]?.origin || `Lane ${ranges + 1}`}
          ranges={d.lanes[ranges]?.ranges ?? []}
          onClose={() => setRanges(null)}
          onSave={(r) => {
            setLane(ranges, { ranges: r });
            setRanges(null);
          }}
        />
      )}
    </SheetSection>
  );
}

/** CONFIGURE RATES — a lane's mileage ranges, each start one past the last end. */
function RangeDialog({ title, ranges, onClose, onSave }: { title: string; ranges: LaneRange[]; onClose: () => void; onSave: (r: LaneRange[]) => void }) {
  const [rows, setRows] = React.useState<LaneRange[]>(ranges.length ? ranges : [{ start: 0, end: null, rate: 0 }]);
  const chain = (rs: LaneRange[]) => rs.map((r, i) => (i === 0 ? { ...r, start: 0 } : { ...r, start: (rs[i - 1].end ?? rs[i - 1].start) + 1 }));
  const ok = rows.every((r, i) => r.rate > 0 && (i === rows.length - 1 || (r.end !== null && r.end > r.start)));
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Configure rates · {title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col items-start">
        <div data-table-variant="T2" className="w-full overflow-hidden rounded-md rounded-bl-none border border-border">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col />
              <col />
              <col />
              <col className="w-[52px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-fp-table-header">
                <th className={TH}>Start (mi)</th>
                <th className={TH}>End (mi)</th>
                <th className={TH}>
                  <TableRequiredLabel required>Rate per gal</TableRequiredLabel>
                </th>
                <th aria-hidden className={TH} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={TR}>
                  <td className="relative p-0">
                    <span className={RO}>{r.start}</span>
                  </td>
                  <td className="relative p-0">
                    <NumCell value={r.end} placeholder="No limit" label={`End, range ${i + 1}`} onChange={(v) => setRows(chain(rows.map((x, k) => (k === i ? { ...x, end: v } : x))))} />
                  </td>
                  <td className="relative p-0">
                    <NumCell value={r.rate} blank prefix="$" suffix="/gal" placeholder="0.000" label={`Rate, range ${i + 1}`} onChange={(v) => setRows(rows.map((x, k) => (k === i ? { ...x, rate: v ?? 0 } : x)))} />
                  </td>
                  <td className="p-0 text-center">{rows.length > 1 && <TableRowRemove aria-label={`Remove range ${i + 1}`} onRemove={() => setRows(chain(rows.filter((_, k) => k !== i)))} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <HangingAdd label="Add range" disabled={rows[rows.length - 1].end === null} onClick={() => setRows(chain([...rows, { start: 0, end: null, rate: 0 }]))} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ok} onClick={() => onSave(rows)}>
            Save rates
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- helpers -- */

/** DEV'S TOGGLE ROW — the setting, a line on what it does, its switch; what
 *  it opens sits under it (Yash, 2026-12-07: "make it same like dev"). */
function ToggleRow({ title, text, on, onChange, children }: { title: string; text: string; on: boolean; onChange: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{title}</span>
          <span className="text-xs text-muted-foreground">{text}</span>
        </span>
        <Switch checked={on} onCheckedChange={onChange} aria-label={title} />
      </div>
      {on && children}
    </div>
  );
}

/** A LABEL WITH DEV'S TOOLTIP — on click, as the DS's section note. */
const tip = (label: string, text: string) => (
  <span className="flex items-center gap-1">
    {label}
    <SheetSectionNote label={`About ${label.toLowerCase()}`}>{text}</SheetSectionNote>
  </span>
);

type Opt<T> = { value: T; title: string; text?: string; disabled?: boolean };

/** THE OPTIONS — radio row, or DS radio cards when each option has a line. */
function OptionCards<T extends string>({ id, value, options, onChange }: { id: string; value: T; options: Opt<T>[]; onChange: (v: T) => void }) {
  /* A TITLE ALONE IS A PLAIN RADIO ROW (DS radio group); the card is the
     DS's Radio card, for an option that carries a line. */
  if (!options.some((o) => o.text))
    return (
      <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className="flex flex-wrap gap-x-6 gap-y-2">
        {options.map((o) => (
          <div key={o.value} className={cn("flex items-center gap-2", o.disabled && "opacity-50")}>
            <RadioGroupItem value={o.value} id={`${id}-${o.value}`} disabled={o.disabled} />
            <Label htmlFor={`${id}-${o.value}`} className="font-normal">
              {o.title}
            </Label>
          </div>
        ))}
      </RadioGroup>
    );
  /* NO BOXES — the DS radio, its title and the line under it. */
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className="flex flex-wrap gap-x-10 gap-y-3">
      {options.map((o) => (
        <div key={o.value} className={cn("flex items-start gap-2", o.disabled && "opacity-50")}>
          <RadioGroupItem id={`${id}-${o.value}`} value={o.value} disabled={o.disabled} className="mt-0.5" />
          <Label htmlFor={`${id}-${o.value}`} className="flex min-w-0 flex-col items-start gap-0.5 font-normal">
            <span className="text-sm">{o.title}</span>
            <span className="text-xs text-muted-foreground">{o.text}</span>
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

/** MULTI-SELECT DROPDOWN — the field lists the picked names until it runs
 *  out of room, then "+N"; the list ticks a draft, Apply keeps it. */
export function ChipPicker({ values, options, onChange, label }: { values: string[]; options: string[]; onChange: (v: string[]) => void; label: string }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(values);
  const all = uniq([...values, ...options]);
  const box = React.useRef<HTMLSpanElement>(null);
  const [fit, setFit] = React.useState(values.length);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const ruler = el.querySelector<HTMLElement>("[data-ruler]");
      if (!ruler) return;
      const widths = [...ruler.children].map((c) => (c as HTMLElement).offsetWidth);
      const room = el.clientWidth;
      let used = 0;
      let n = 0;
      for (let k = 0; k < widths.length; k++) {
        const more = k < widths.length - 1 ? 40 : 0;
        if (used + widths[k] + more > room) break;
        used += widths[k];
        n++;
      }
      setFit(Math.max(1, n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [values]);
  const shown = values.slice(0, fit);
  const rest = values.length - shown.length;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setDraft(values);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={values.join(", ") || undefined}
          className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span ref={box} className="relative flex min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap">
            <span data-ruler aria-hidden className="invisible absolute flex whitespace-nowrap">
              {values.map((v, k) => (
                <span key={v}>{k ? `, ${v}` : v}</span>
              ))}
            </span>
            {values.length ? (
              <>
                <span className="truncate text-foreground">{shown.join(", ")}</span>
                {rest > 0 && <span className="ml-1.5 shrink-0 text-muted-foreground">+{rest}</span>}
              </>
            ) : (
              <span className="truncate text-muted-foreground">Select {label.toLowerCase()}</span>
            )}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command>
          <CommandInput placeholder="Search" />
          <CommandList>
            <CommandEmpty>No matches.</CommandEmpty>
            <CommandGroup>
              {all.map((o) => (
                <CommandItem
                  key={o}
                  value={o}
                  onSelect={() => setDraft((d) => (d.includes(o) ? d.filter((x) => x !== o) : [...d, o]))}
                  aria-checked={draft.includes(o)}
                  icon={<Checkbox checked={draft.includes(o)} className="pointer-events-none" tabIndex={-1} />}
                >
                  {o}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        <div className="flex justify-end border-t border-border p-2">
          <Button
            size="sm"
            onClick={() => {
              onChange(all.filter((v) => draft.includes(v)));
              setOpen(false);
            }}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* --------------------------------------------------------------- apply to -- */

const APPLY_HELP =
  "One scope per freight, with as many markets, hubs or states as it needs; a state's counties narrow it. Market follows the market on each ship-to pricing row. No scope: it reaches no ship-to on its own; add it on a ship-to or apply it on an order. Add and remove on a ship-to apply to all its products.";

/** APPLY TO (Yash, 2026-12-10) — ONE scope, a radio per row: Market, Hub,
 *  or State and county (a state, its counties narrowing it). Clear goes
 *  back to no scope. */
function ApplyToSection({ d, patch }: { d: Freight; patch: Patch }) {
  const rows = d.jurisdiction.filter((j) => j.state !== ALL_STATES);
  const geo = rows.length ? rows : [{ state: "", counties: [] }];
  const setRow = (i: number, p: Partial<JurisdictionRow>) => patch({ jurisdiction: geo.map((j, k) => (k === i ? { ...j, ...p } : j)) });
  const [added, setAdded] = React.useState<number | null>(null);
  const on = d.scope === "geo";
  const shown = on ? geo : geo.slice(0, 1);
  return (
    <SheetSection
      title="Apply to"
      id="fr-apply"
      flush
      note={<SheetSectionNote label="About apply to">{APPLY_HELP}</SheetSectionNote>}
      action={
        d.scope !== "none" && (
          <Button variant="ghost" size="sm" onClick={() => patch({ scope: "none", markets: [], hubs: [], jurisdiction: [{ state: ALL_STATES, counties: [] }] })}>
            Clear
          </Button>
        )
      }
      hanging={
        on && (
          <HangingAdd
            label="Add state"
            onClick={() => {
              setAdded(geo.length);
              patch({ jurisdiction: [...geo, { state: "", counties: [] }] });
            }}
          />
        )
      }
    >
      <RadioGroup value={d.scope === "none" ? "" : d.scope} onValueChange={(v) => patch({ scope: v as Scope })} aria-label="Apply on">
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[36px]" />
            <col className="w-[22%]" />
            <col className="w-[30%]" />
            <col />
            <col className="w-[52px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-fp-table-header">
              <th aria-hidden className={TH} />
              <th className="py-2.5 pl-1 pr-3 text-left text-sm font-medium">Apply on</th>
              <th className={TH}>Included</th>
              <th className={TH}>Counties</th>
              <th aria-hidden className={BIN_TH} />
            </tr>
          </thead>
          <tbody>
            <tr className={TR}>
              <td className="pl-3 pr-0">
                <RadioGroupItem value="market" aria-label="Apply on market" />
              </td>
              <td className="pl-1 pr-3 text-sm">Market</td>
              <td className="relative p-0" colSpan={2}>
                <SelectionTabsMultiSelect
                  values={d.scope === "market" ? d.markets : []}
                  options={MARKET_NAMES}
                  disabled={d.scope !== "market"}
                  placeholder="Select markets"
                  unitLabel="market"
                  aria-label="Markets"
                  onChange={(markets) => patch({ markets })}
                />
              </td>
              <td className={BIN_TD} />
            </tr>
            <tr className={TR}>
              <td className="pl-3 pr-0">
                <RadioGroupItem value="hub" aria-label="Apply on hub" />
              </td>
              <td className="pl-1 pr-3 text-sm">Hub</td>
              <td colSpan={2} className="relative p-0">
                <SelectionTabsMultiSelect
                  values={d.scope === "hub" ? d.hubs : []}
                  options={HUB_NAMES}
                  disabled={d.scope !== "hub"}
                  placeholder="Select hubs"
                  unitLabel="hub"
                  aria-label="Hubs"
                  onChange={(hubs) => patch({ hubs })}
                />
              </td>
              <td className={BIN_TD} />
            </tr>
            {shown.map((j, i) => {
              const taken = geo.map((x) => x.state).filter((x, k) => x && k !== i);
              return (
                <tr key={i} className={TR}>
                  {i === 0 && (
                    <>
                      <td rowSpan={shown.length} className="pl-3 pr-0 align-middle">
                        <RadioGroupItem value="geo" aria-label="Apply on state and county" />
                      </td>
                      <td rowSpan={shown.length} className="pl-1 pr-3 align-middle text-sm">
                        State and county
                      </td>
                    </>
                  )}
                  <td className="relative border-l border-border p-0">
                    {/* SEVERAL STATES AT ONCE (Yash, 2026-12-10) — this row keeps
                        one, each other state ticked becomes a row of its own,
                        its counties picked there. */}
                    <TableCellMultiSelect
                      values={on && j.state ? [stateLabel(j.state)] : []}
                      placeholder="Select states"
                      unitLabel="state"
                      disabled={!on}
                      options={STATE_CODES.filter((c) => !taken.includes(c)).map((c) => STATE_NAME[c])}
                      autoFocus={i === added}
                      aria-label={`States, row ${i + 1}`}
                      onChange={(v) => {
                        const codes = v.map(stateCode).filter(Boolean);
                        const keep = codes.includes(j.state) ? j.state : (codes[0] ?? "");
                        const extra = codes.filter((c) => c !== keep);
                        const next = geo
                          .map((x, k) => (k === i ? { ...x, state: keep, counties: keep === x.state ? x.counties : [] } : x))
                          .filter((_, k) => !(k === i && !keep && geo.length > 1));
                        patch({ jurisdiction: [...next, ...extra.map((st) => ({ state: st, counties: [] }))] });
                      }}
                    />
                  </td>
                  <td className="relative p-0">
                    <SelectionTabsMultiSelect
                      values={on ? j.counties : []}
                      options={on && j.state ? COUNTIES[j.state] : []}
                      disabled={!on || !j.state}
                      placeholder="All counties"
                      unitLabel="county"
                      aria-label={`Counties, row ${i + 1}`}
                      onChange={(counties) => setRow(i, { counties })}
                    />
                  </td>
                  <td className={BIN_TD}>
                    {on && geo.length > 1 && <TableRowRemove aria-label={`Remove ${stateLabel(j.state) || `state row ${i + 1}`}`} onRemove={() => patch({ jurisdiction: geo.filter((_, k) => k !== i) })} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </RadioGroup>
    </SheetSection>
  );
}

const stateLabel = (c: string) => (c === ALL_STATES ? ALL_ST : (STATE_NAME[c] ?? ""));
const stateCode = (n: string) => (n === ALL_STATES ? ALL_STATES : n === ALL_ST ? ALL_STATES : (STATE_CODES.find((c) => STATE_NAME[c] === n) ?? ""));

/* --------------------------------------------------------------- distance -- */

function DistanceSection({ d, patch }: { d: Freight; patch: Patch }) {
  return (
    <SheetSection title="Distance and calculation" id="fr-distance">
      <SheetField label={tip("Where should freight start from?", "Choose the origin point used to calculate freight distance.")}>
        <OptionCards<FreightStart>
          id="fr-start"
          value={d.start}
          options={(["actual", "benchmark", "hub"] as FreightStart[]).map((v) => ({ value: v, title: START_LABEL[v] }))}
          onChange={(start) => patch({ start, benchmark: start === "benchmark" ? d.benchmark : "" })}
        />
      </SheetField>
      {d.start === "benchmark" && (
        <SheetField label="Benchmark terminal" required>
          <Combobox className="w-full" value={d.benchmark} placeholder="Select terminal" options={PLANTS.filter((p) => plantType(p) === "Terminal")} onValueChange={(benchmark) => patch({ benchmark })} aria-label="Benchmark terminal" />
        </SheetField>
      )}
      <SheetField label={tip("Miles calculation", "How mileage is counted for freight.")}>
        <OptionCards<MilesCalc> id="fr-miles" value={d.miles} options={(["oneway", "round"] as MilesCalc[]).map((v) => ({ value: v, title: MILES_LABEL[v] }))} onChange={(miles) => patch({ miles })} />
      </SheetField>
      <SheetField label={tip("Multiple deliveries", "How freight is calculated when an order has multiple deliveries.")}>
        <OptionCards<MultiDrop>
          id="fr-multi"
          value={d.multi}
          options={[
            { value: "each", title: MULTI_LABEL.each },
            { value: "sum", title: MULTI_LABEL.sum, disabled: true },
          ]}
          onChange={(multi) => patch({ multi })}
        />
      </SheetField>
    </SheetSection>
  );
}

/* ----------------------------------------------------- fees and adjustments -- */

const ALL_OF = (cat: string) => `All ${catName(cat)}`;

/** FEES AND ADJUSTMENTS — dev's toggles: fuel surcharge and pump fee
 *  (standard only), header fee (both). */
function FeesSection({ d, patch }: { d: Freight; patch: Patch }) {
  const contract = d.kind === "contract";
  const charge = (id: string, type: FeeType, pct: number, set: (p: { type?: FeeType; pct?: number }) => void, label: string) => (
    <div className="flex flex-col gap-4">
      <OptionCards<FeeType>
        id={id}
        value={type}
        options={[
          { value: "fixed", title: "Fixed" },
          { value: "percent", title: "% of base rate" },
        ]}
        onChange={(t) => set({ type: t })}
      />
      {type === "percent" && (
        <SheetField label="Percentage of base rate" required className="w-1/2 pr-2">
          <NumField value={pct} unit="%" label={`${label} percentage of base rate`} onChange={(v) => set({ pct: v })} />
        </SheetField>
      )}
    </div>
  );
  return (
    <SheetSection title="Fees and adjustments" id="fr-fees">
      <div className="flex flex-col gap-6">
        {!contract && (
          <>
            <ToggleRow title="Fuel surcharge" text="Additional charge applied on top of the base rate." on={d.fuelOn} onChange={(fuelOn) => patch({ fuelOn })}>
              {charge("fr-fuel", d.fuelType, d.fuelPct, (p) => patch({ fuelType: p.type ?? d.fuelType, fuelPct: p.pct ?? d.fuelPct }), "Fuel surcharge")}
            </ToggleRow>
            <ToggleRow title="Pump fee" text="Additional handling fee per gallon." on={d.pumpOn} onChange={(pumpOn) => patch({ pumpOn })}>
              {charge("fr-pump", d.pumpType, d.pumpPct, (p) => patch({ pumpType: p.type ?? d.pumpType, pumpPct: p.pct ?? d.pumpPct }), "Pump fee")}
            </ToggleRow>
          </>
        )}
        <HeaderFee d={d} patch={patch} />
      </div>
    </SheetSection>
  );
}

function HeaderFee({ d, patch }: { d: Freight; patch: Patch }) {
  const h = d.header;
  const setH = (p: Partial<HeaderFee>) => patch({ header: { ...h, ...p } });
  const setRow = (i: number, p: Partial<HeaderFee["rows"][number]>) => setH({ rows: h.rows.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  const [added, setAdded] = React.useState<number | null>(null);
  return (
    <ToggleRow
      title="Header fee"
      text="Apply a fee when the total delivered quantity for the order is below the required minimum gallons."
      on={h.on}
      onChange={(on) => setH({ on, rows: on && !h.rows.length ? [{ category: "", product: "", minGal: 0, fee: 0 }] : h.rows })}
    >
      <div id="fr-header" className="flex flex-col gap-4">
        <OptionCards<HeaderLevel>
          id="fr-header-level"
          value={h.level}
          options={[
            { value: "order", title: "Order level" },
            { value: "product", title: "Product level" },
          ]}
          onChange={(level) => setH({ level })}
        />
        {h.level === "order" ? (
          <div className="grid grid-cols-2 gap-4">
            <SheetField label="Minimum load quantity" required>
              <NumField value={h.minGal} unit="gal" label="Minimum load quantity" onChange={(minGal) => setH({ minGal })} />
            </SheetField>
            <SheetField label="Shortfall fee per gal" required>
              <NumField value={h.fee} unit="$/gal" label="Shortfall fee per gal" onChange={(fee) => setH({ fee })} />
            </SheetField>
          </div>
        ) : (
          <div className="flex flex-col items-start">
            <div data-table-variant="T2" className="w-full overflow-hidden rounded-md rounded-bl-none border border-border">
              <table className="w-full table-fixed border-collapse">
                <colgroup>
                  <col className="w-[26%]" />
                  <col />
                  <col className="w-[20%]" />
                  <col className="w-[20%]" />
                  <col className="w-[52px]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border bg-fp-table-header">
                    <th className={TH}>
                      <TableRequiredLabel required>Product category</TableRequiredLabel>
                    </th>
                    <th className={TH}>
                      <TableRequiredLabel required>Product</TableRequiredLabel>
                    </th>
                    <th className={TH}>
                      <TableRequiredLabel required>Minimum load</TableRequiredLabel>
                    </th>
                    <th className={TH}>
                      <TableRequiredLabel required>Shortfall fee</TableRequiredLabel>
                    </th>
                    <th aria-hidden className={BIN_TH} />
                  </tr>
                </thead>
                <tbody>
                  {h.rows.map((r, i) => {
                    const prods = PRODUCTS.filter((p) => p.categoryId === r.category);
                    const taken = h.rows.filter((x, k) => k !== i && x.category === r.category).map((x) => x.product);
                    return (
                      <tr key={i} className={TR}>
                        <td className="relative p-0">
                          {/* ONE VALUE — a row is one category; its product is picked beside it. */}
                          <TableCellSelect
                            autoFocus={i === added}
                            value={r.category ? catName(r.category) : ""}
                            placeholder="Select category"
                            options={CATEGORIES.map((c) => c.name)}
                            aria-label={`Category, row ${i + 1}`}
                            onChange={(n) => setRow(i, { category: CATEGORIES.find((c) => c.name === n)?.id ?? "", product: "" })}
                          />
                        </td>
                        <td className="relative p-0">
                          {/* ONE VALUE — each product carries its own minimum and fee. */}
                          <TableCellSelect
                            value={r.category ? (r.product ? (PRODUCTS.find((p) => p.id === r.product)?.name ?? "") : ALL_OF(r.category)) : ""}
                            placeholder="Select product"
                            disabled={!r.category}
                            options={r.category ? [...(taken.includes("") ? [] : [ALL_OF(r.category)]), ...prods.filter((p) => !taken.includes(p.id)).map((p) => p.name)] : []}
                            aria-label={`Product, row ${i + 1}`}
                            onChange={(n) => setRow(i, { product: prods.find((p) => p.name === n)?.id ?? "" })}
                          />
                        </td>
                        <td className="relative p-0">
                          <NumCell value={r.minGal} blank suffix="gal" placeholder="0" label={`Minimum load, row ${i + 1}`} onChange={(v) => setRow(i, { minGal: v ?? 0 })} />
                        </td>
                        <td className="relative p-0">
                          <NumCell value={r.fee} blank prefix="$" suffix="/gal" placeholder="0.00" label={`Shortfall fee, row ${i + 1}`} onChange={(v) => setRow(i, { fee: v ?? 0 })} />
                        </td>
                        <td className={BIN_TD}>
                          {h.rows.length > 1 && (
                            <TableRowRemove
                              aria-label={`Remove ${r.product ? (PRODUCTS.find((p) => p.id === r.product)?.name ?? "") : r.category ? ALL_OF(r.category) : `product row ${i + 1}`}`}
                              onRemove={() => setH({ rows: h.rows.filter((_, k) => k !== i) })}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <HangingAdd
              label="Add product"
              onClick={() => {
                setAdded(h.rows.length);
                setH({ rows: [...h.rows, { category: "", product: "", minGal: 0, fee: 0 }] });
              }}
            />
          </div>
        )}
      </div>
    </ToggleRow>
  );
}

/* ------------------------------------------------------------------ rates -- */

const blankBand = (): Band => ({ start: 0, end: null, base: 0, fuel: 0, pump: 0 });

/** PRICING — dev's two cards, then the mileage ranges: one table, or a tab
 *  per rate group (rename, delete, add), each with its categories. */
function RateSection({ d, patch, tab, setTab }: { d: Freight; patch: Patch; tab: number; setTab: (n: number) => void }) {
  const byCategory = d.rateMode === "category";
  const [renaming, setRenaming] = React.useState<number | null>(null);
  const [gen, setGen] = React.useState(false);
  const ti = Math.max(0, Math.min(tab, d.groups.length - 1));
  const cur = byCategory ? d.groups[ti] : undefined;
  const claimed = d.groups.flatMap((g, k) => (k === ti ? [] : g.categories));
  const setGroup = (i: number, p: Partial<RateGroup>) => patch({ groups: d.groups.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const bands = byCategory ? (cur?.bands ?? []) : d.bands;
  const setBands = (b: Band[]) => (byCategory ? setGroup(ti, { bands: b }) : patch({ bands: b }));
  const last = bands[bands.length - 1];
  const addGroup = () => {
    patch({ groups: [...d.groups, { name: `Rate group ${d.groups.length + 1}`, categories: [], bands: [] }] });
    setTab(d.groups.length);
  };
  return (
    <>
      <SheetSection title="Pricing" id="fr-rates">
        <OptionCards<RateMode>
          id="fr-rate-mode"
          value={d.rateMode}
          options={[
            { value: "one", title: "One rate for everything", text: "Every product category is priced on one table." },
            { value: "category", title: "Different rates by product category", text: "Each rate group prices the categories it covers." },
          ]}
          onChange={(rateMode) =>
            patch({
              rateMode,
              /* A FIRST GROUP COPIES THE ONE TABLE'S MILES AND RATES. */
              groups: rateMode === "category" && !d.groups.length ? [{ name: "Rate group 1", categories: [], bands: d.bands.map((b) => ({ ...b })) }] : d.groups,
            })
          }
        />
      </SheetSection>
      <SheetSection
        title="Mileage ranges"
        id="fr-bands"
        flush
        action={
          bands.length ? (
            <span className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setGen(true)}>
                <Sparkles />
                Generate ranges
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setBands([])}>
                Reset
              </Button>
            </span>
          ) : undefined
        }
        hanging={bands.length ? <HangingAdd label="Add range" disabled={!last || last.end === null} onClick={() => setBands(chainBands([...bands, blankBand()]))} /> : undefined}
      >
        {byCategory && (
          <>
            <div className="flex items-center gap-1 border-b border-border px-2">
              <Tabs value={String(ti)} onValueChange={(v) => setTab(Number(v))} className="min-w-0">
                <TabsList variant="line" aria-label="Rate groups" className="h-11 max-w-full overflow-x-auto">
                  {d.groups.map((g, i) =>
                    renaming === i ? (
                      <Input
                        key={i}
                        autoFocus
                        className="h-7 w-40"
                        value={g.name}
                        aria-label="Rate group name"
                        onChange={(e) => setGroup(i, { name: e.target.value })}
                        onBlur={() => setRenaming(null)}
                        onKeyDown={(e) => e.key === "Enter" && setRenaming(null)}
                      />
                    ) : (
                      <TabsTrigger key={i} value={String(i)}>
                        {g.name || `Rate group ${i + 1}`}
                      </TabsTrigger>
                    ),
                  )}
                </TabsList>
              </Tabs>
              {cur && (
                <>
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Rename ${cur.name}`} onClick={() => setRenaming(ti)}>
                    <Pencil />
                  </Button>
                  {d.groups.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground"
                      aria-label={`Delete ${cur.name}`}
                      onClick={() => {
                        patch({ groups: d.groups.filter((_, k) => k !== ti) });
                        setTab(Math.max(0, ti - 1));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </>
              )}
              <Button variant="ghost" size="sm" className="ml-auto" disabled={d.groups.flatMap((g) => g.categories).length >= CATEGORIES.length} onClick={addGroup}>
                <Plus />
                Add rate group
              </Button>
            </div>
            {cur && (
              <div className="border-b border-border p-4">
                <SheetField label="Product categories" required>
                  <ChipPicker
                    label="Product categories"
                    values={cur.categories.map(catName)}
                    options={CATEGORIES.filter((c) => !claimed.includes(c.id)).map((c) => c.name)}
                    onChange={(v) => setGroup(ti, { categories: v.map((n) => CATEGORIES.find((c) => c.name === n)!.id) })}
                  />
                </SheetField>
              </div>
            )}
          </>
        )}
        {bands.length ? (
          <BandTable d={d} bands={bands} onChange={setBands} label={cur?.name ?? "Ranges"} />
        ) : (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyTitle>No mileage ranges yet</EmptyTitle>
              <EmptyDescription>Generate ranges to get started, or create one manually.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row justify-center gap-2">
              <Button size="sm" onClick={() => setGen(true)}>
                <Sparkles />
                Generate ranges
              </Button>
              <Button size="sm" variant="outline" onClick={() => setBands([blankBand()])}>
                <Plus />
                Create manually
              </Button>
            </EmptyContent>
          </Empty>
        )}
      </SheetSection>
      {gen && (
        <GenerateDialog
          d={d}
          onClose={() => setGen(false)}
          onGenerate={(b) => {
            setBands(b);
            setGen(false);
            toast.success(`${b.length} ranges generated`);
          }}
        />
      )}
    </>
  );
}

const chainBands = (bs: Band[]) => bs.map((b, i) => (i === 0 ? { ...b, start: 0 } : { ...b, start: (bs[i - 1].end ?? bs[i - 1].start) + 1 }));
const RO = "flex h-11 items-center px-3 tabular-nums text-muted-foreground";

/** MILEAGE RANGES — the first starts at 0, each next one past the last end;
 *  the last may run on (No limit). Every column left-aligned (FPDS). */
function BandTable({ d, bands, onChange, label }: { d: Freight; bands: Band[]; onChange: (b: Band[]) => void; label: string }) {
  const setBand = (i: number, p: Partial<Band>) => onChange(chainBands(bands.map((b, k) => (k === i ? { ...b, ...p } : b))));
  const fixedFuel = d.fuelOn && d.fuelType === "fixed";
  const fixedPump = d.pumpOn && d.pumpType === "fixed";
  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <thead>
        <tr className="border-b border-border bg-fp-table-header">
          <th className={TH}>Start (mi)</th>
          <th className={TH}>End (mi)</th>
          <th className={TH}>
            <TableRequiredLabel required>Base rate</TableRequiredLabel>
          </th>
          {d.fuelOn && <th className={TH}>Fuel surcharge</th>}
          {d.pumpOn && <th className={TH}>Pump fee</th>}
          <th className={TH}>Total freight</th>
          <th aria-hidden className={`${BIN_TH} w-[52px]`} />
        </tr>
      </thead>
      <tbody>
        {bands.map((b, i) => (
          <tr key={i} className={TR}>
            <td className="relative p-0">
              <span className={RO}>{b.start}</span>
            </td>
            <td className="relative p-0">
              <NumCell value={b.end} placeholder="No limit" label={`End, ${label} range ${i + 1}`} onChange={(v) => setBand(i, { end: v })} />
            </td>
            <td className="relative p-0">
              <NumCell value={b.base} blank prefix="$" placeholder="0.000" label={`Base rate, ${label} range ${i + 1}`} onChange={(v) => setBand(i, { base: v ?? 0 })} />
            </td>
            {d.fuelOn && (
              <td className="relative p-0">
                {fixedFuel ? (
                  <NumCell value={b.fuel} blank prefix="$" placeholder="0.000" label={`Fuel surcharge, ${label} range ${i + 1}`} onChange={(v) => setBand(i, { fuel: v ?? 0 })} />
                ) : (
                  <span className={RO}>${fuelOf(d, b).toFixed(3)}</span>
                )}
              </td>
            )}
            {d.pumpOn && (
              <td className="relative p-0">
                {fixedPump ? (
                  <NumCell value={b.pump} blank prefix="$" placeholder="0.000" label={`Pump fee, ${label} range ${i + 1}`} onChange={(v) => setBand(i, { pump: v ?? 0 })} />
                ) : (
                  <span className={RO}>${pumpOf(d, b).toFixed(3)}</span>
                )}
              </td>
            )}
            <td className="px-3 tabular-nums">{rateOf(bandTotal(d, b))}</td>
            <td className={BIN_TD}>{bands.length > 1 && <TableRowRemove aria-label={`Remove ${rangeText(b)}`} onRemove={() => onChange(chainBands(bands.filter((_, k) => k !== i)))} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* --------------------------------------------------------- generate ranges -- */

type Step = { from: number; by: number; pct: boolean };
const stepAt = (s: Step, i: number) => Math.round((s.pct ? s.from * Math.pow(1 + s.by / 100, i) : s.from + s.by * i) * 1000) / 1000;

/** DEV'S GENERATOR — 0 to the end mileage in steps of the interval (0–25,
 *  26–50 …), an optional No limit range last; each rate starts somewhere and
 *  rises by a $ amount (linear) or a % (compounding) per interval. */
export function generateBands(end: number, every: number, open: boolean, base: Step, fuel: Step | null, pump: Step | null): Band[] {
  if (!(end > 0 && every > 0)) return [];
  const out: Band[] = [];
  let s = 0;
  for (let i = 0; s < end && i < 200; i++) {
    const e = Math.min(i === 0 ? every : s + every - 1, end);
    out.push({ start: s, end: e, base: stepAt(base, i), fuel: fuel ? stepAt(fuel, i) : 0, pump: pump ? stepAt(pump, i) : 0 });
    s = e + 1;
  }
  if (open) {
    const i = out.length;
    out.push({ start: s, end: null, base: stepAt(base, i), fuel: fuel ? stepAt(fuel, i) : 0, pump: pump ? stepAt(pump, i) : 0 });
  }
  return out;
}

function StepFields({ title, step, onChange }: { title: string; step: Step; onChange: (s: Step) => void }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <SheetField label={`Starting ${title.toLowerCase()} ($/gal)`}>
        <NumField value={step.from} unit="$/gal" label={`Starting ${title.toLowerCase()}`} onChange={(from) => onChange({ ...step, from })} />
      </SheetField>
      <SheetField label="Increase per interval">
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <NumField value={step.by} unit={step.pct ? "%" : "$"} label={`${title} increase per interval`} onChange={(by) => onChange({ ...step, by })} />
          </div>
          <ToggleGroup type="single" variant="outline" value={step.pct ? "%" : "$"} onValueChange={(v) => v && onChange({ ...step, pct: v === "%" })} aria-label={`${title} increase in`}>
            <ToggleGroupItem value="$">$</ToggleGroupItem>
            <ToggleGroupItem value="%">%</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </SheetField>
    </div>
  );
}

function GenerateDialog({ d, onClose, onGenerate }: { d: Freight; onClose: () => void; onGenerate: (b: Band[]) => void }) {
  const fixedFuel = d.fuelOn && d.fuelType === "fixed";
  const fixedPump = d.pumpOn && d.pumpType === "fixed";
  const [end, setEnd] = React.useState(100);
  const [every, setEvery] = React.useState(25);
  const [open, setOpen] = React.useState(true);
  const [base, setBase] = React.useState<Step>({ from: 0, by: 0, pct: false });
  const [fuel, setFuel] = React.useState<Step>({ from: 0, by: 0, pct: false });
  const [pump, setPump] = React.useState<Step>({ from: 0, by: 0, pct: false });
  const bands = generateBands(end, every, open, base, fixedFuel ? fuel : null, fixedPump ? pump : null);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      {/* NOTHING FOCUSED ON OPEN — the defaults are read before one is typed over. */}
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Generate ranges</DialogTitle>
        </DialogHeader>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-1">
          <div className="flex flex-col gap-4">
            <span className="text-sm font-medium">Mileage range</span>
            <div className="grid grid-cols-3 gap-4">
              <SheetField label="Start mileage (mi)">
                <Input value="0" disabled aria-label="Start mileage" />
              </SheetField>
              <SheetField label="End mileage (mi)" required>
                <NumField value={end} unit="mi" label="End mileage" onChange={setEnd} />
              </SheetField>
              <SheetField label="Interval (mi)" required>
                <NumField value={every} unit="mi" label="Interval" onChange={setEvery} />
              </SheetField>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="fr-gen-open" className="font-normal">
                Add a No limit range
              </Label>
              <Switch id="fr-gen-open" checked={open} onCheckedChange={setOpen} />
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <span className="text-sm font-medium">Base rate</span>
            <StepFields title="Base rate" step={base} onChange={setBase} />
          </div>
          {fixedFuel && (
            <div className="flex flex-col gap-4">
              <span className="text-sm font-medium">Fuel surcharge</span>
              <StepFields title="Fuel surcharge" step={fuel} onChange={setFuel} />
            </div>
          )}
          {fixedPump && (
            <div className="flex flex-col gap-4">
              <span className="text-sm font-medium">Pump fee</span>
              <StepFields title="Pump fee" step={pump} onChange={setPump} />
            </div>
          )}
          {bands.length > 0 && (
            <div data-table-variant="T2" className="shrink-0 overflow-hidden rounded-lg border border-border">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-fp-table-header">
                    <th className={TH}>Range (mi)</th>
                    <th className={TH}>Base rate</th>
                    {fixedFuel && <th className={TH}>Fuel surcharge</th>}
                    {fixedPump && <th className={TH}>Pump fee</th>}
                  </tr>
                </thead>
                <tbody>
                  {bands.map((b, i) => (
                    <tr key={i} className="h-9 border-b border-border last:border-b-0">
                      <td className="px-3">{rangeText(b)}</td>
                      <td className="px-3 tabular-nums">{rateOf(b.base)}</td>
                      {fixedFuel && <td className="px-3 tabular-nums">{rateOf(b.fuel)}</td>}
                      {fixedPump && <td className="px-3 tabular-nums">{rateOf(b.pump)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!bands.length} onClick={() => onGenerate(bands)}>
            Generate {bands.length} ranges
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------- freight preview -- */

const SAMPLE_MILES = 91;
const SAMPLE_GAL = [3000, 2000, 1500, 1200, 800, 600, 400];
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** FREIGHT PREVIEW (the old mock's) — one sample delivery priced with what the
 *  sheet says now: the range it lands in, the per-gallon parts, each category
 *  on its own volume, the total. Only the open rate group's categories. */
function FreightPreview({ d, group }: { d: Freight; group: number }) {
  const g = d.rateMode === "category" ? d.groups[Math.max(0, Math.min(group, d.groups.length - 1))] : undefined;
  const bands = g ? g.bands : d.bands;
  const miles = d.miles === "round" ? SAMPLE_MILES * 2 : SAMPLE_MILES;
  const band = bands.find((b) => miles >= b.start && (b.end === null || miles <= b.end));
  const cats = g ? g.categories : CATEGORIES.slice(0, 2).map((c) => c.id);
  const per = band ? bandTotal(d, band) : 0;
  const lines = cats.map((c) => ({ c, gal: SAMPLE_GAL[CATEGORIES.findIndex((x) => x.id === c)] ?? 500 }));
  const gal = lines.reduce((n, l) => n + l.gal, 0);
  const short = d.header.on && d.header.level === "order" && gal < d.header.minGal ? (d.header.minGal - gal) * d.header.fee : 0;
  const total = lines.reduce((n, l) => n + l.gal * per, 0) + short;
  return (
    <SummaryCard title={g ? `Freight preview · ${g.name}` : "Freight preview"}>
      <dl className="flex flex-col">
        <RailRow variant="line" label="Distance" value={`${miles} mi${d.miles === "round" ? " · round trip" : ""}`} />
        <RailRow variant="line" label="Range" value={band ? rangeText(band) : "None"} />
        {band && (
          <>
            <RailRow variant="line" label="Base rate" value={rateOf(band.base)} />
            {d.fuelOn && <RailRow variant="line" label="Fuel surcharge" value={rateOf(fuelOf(d, band))} />}
            {d.pumpOn && <RailRow variant="line" label="Pump fee" value={rateOf(pumpOf(d, band))} />}
            <RailRow variant="line" label="Rate per gallon" value={rateOf(per)} />
            {lines.map((l) => (
              <RailRow key={l.c} variant="line" label={`${catName(l.c)} · ${l.gal.toLocaleString()} gal`} value={money(l.gal * per)} />
            ))}
            {short > 0 && <RailRow variant="line" label="Shortfall fee" value={money(short)} />}
          </>
        )}
        <RailRow variant="total" label="Total freight" value={money(total)} />
      </dl>
    </SummaryCard>
  );
}

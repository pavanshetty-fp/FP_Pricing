import * as React from "react";
import { toast } from "sonner";
import { ChevronDown, Copy, History, MoreHorizontal, Pencil, Plus, Power, Sparkles, Trash2, TriangleAlert, Truck } from "lucide-react";
import { BannerInline } from "@/components/ui/banner";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { HangingPick, addPicked } from "./HangingPick";
import { TwoLineCell, type ListColumn } from "../ListTable";
import { ScrollX } from "@/components/ui/scroll-x";
import { ListFilters, type ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, RailCard, RailRow, SheetRail, SummaryCard, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { uniq } from "./changeLog";
import { MARKET_NAMES } from "./bulkRules";
import { takeFreightToOpen } from "./pricingNav";
import { FreightRateTable, RatesCount } from "./FreightRates";
import { ReachCount, type ReachRow } from "./ShiptoFreight";
import { useChangeLog } from "./changeLogStore";
import { factsOf } from "./pricingConfig";
import { VENDORS, useHubMap } from "./fees";
import { HistorySheet, type HistoryItem } from "./HistorySheet";
import { fitColumns } from "./fitColumns";
import { CountList, countText } from "./CountList";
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
  blankLane,
  countyName,
  DEST_LABEL,
  laneBands,
  laneOverlap,
  ALL_AREAS,
  laneLevel,
  laneSpan,
  lanesOn,
  spanText,
  RATES_BY,
  ratesText,
  createFreight,
  createOrigin,
  freightEdits,
  fuelOf,
  galText,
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
  type DestType,
  type FeeType,
  type FuelType,
  type Freight,
  type FreightKind,
  type FreightStart,
  type GallonRange,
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
type CK = "customer" | "origin" | "destination" | "carrier" | "rates" | "rate" | "group" | "actions";
const CF_COLUMNS: ListColumn<CK>[] = [
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "origin", label: "Origin", width: 200, sortable: true },
  { key: "destination", label: "Destination", width: 140, sortable: true },
  { key: "carrier", label: "Carrier", width: 150, sortable: true },
  { key: "rates", label: "Rates by", width: 170, sortable: true },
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
            shiptos: l.destType === "geo" ? [...places.values()].filter((p) => p.customerId === f.customer && laneLevel(l, p)).length : l.shiptos.length || SHIPTOS.filter((s) => s.customerId === f.customer).length,
            carrier: "—",
            rate: laneSpan(f, [l]),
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
      case "rates":
        return ratesText(r.freight, catName);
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
        if (key === "rates") return <RatesCount f={r.freight} />;
        if (key === "carrier" || key === "origin") return r[key] === "—" ? <span className="text-muted-foreground">—</span> : r[key];
        return text(r, key);
      }}
      facets={facets}
      facetValues={(r, k) => [text(r, k as CK)]}
      /* GROUP BY (Yash, 2026-12-24) — dev's, less Destination: a row here is a
         count of ship-tos, not one ship-to. */
      groupDims={[
        { key: "customer", label: "Customer", hides: "customer", valuesOf: (r: CfRow) => [cname(r.customer)] },
        { key: "origin", label: "Origin", hides: "origin", valuesOf: (r: CfRow) => (r.origin === "—" ? [] : [r.origin]) },
        { key: "group", label: "Freight group", hides: "group", valuesOf: (r: CfRow) => [r.freight.name] },
        { key: "carrier", label: "Carrier", hides: "carrier", valuesOf: (r: CfRow) => (r.carrier === "—" ? [] : [r.carrier]) },
      ]}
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

/** A lane's base rate, before its fees. */
const laneRateText = (l: Lane) => spanText(laneBands(l).map((b) => b.base));

// ------------------------------------------------------ contract / standard --

type FK = "name" | "customer" | "lanes" | "apply" | "rates" | "carrier" | "rate" | "header" | "status" | "actions";
const CONTRACT_COLUMNS: ListColumn<FK>[] = [
  { key: "name", label: "Freight group", width: 240, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "lanes", label: "Pricing", width: 110, sortable: true },
  { key: "rate", label: "Rate", width: 190, sortable: true },
  { key: "header", label: "Header fee", width: 180, sortable: true },
  { key: "status", label: "Status", width: 120, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const STANDARD_COLUMNS: ListColumn<FK>[] = [
  { key: "name", label: "Freight group", width: 240, sortable: true },
  { key: "apply", label: "Apply to", width: 220, sortable: true },
  { key: "rates", label: "Rates by", width: 170, sortable: true },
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
        return `${f.lanes.length} ${f.lanes.length === 1 ? "rate" : "rates"}`;
      case "apply":
        return applyText(f);
      case "rates":
        return ratesText(f, catName);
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
  /* RATES BY filters on the kind, not the count: "Gallon ranges". */
  const facetText = (f: Freight, key: FK) => (key === "rates" ? RATES_BY[f.rateMode] : text(f, key));
  const facets: ListFacet[] = ((kind === "contract" ? ["customer", "status"] : ["rates", "carrier", "status"]) as FK[]).map((key) => ({
    key,
    label: base.find((c) => c.key === key)!.label,
    options: uniq(rows.map((f) => facetText(f, key))).sort(),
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
          if (key === "rates") return <RatesCount f={f} />;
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
        facetValues={(f, k) => [facetText(f, k as FK)]}
        groupDims={
          kind === "contract"
            ? [
                { key: "customer", label: "Customer", hides: "customer", valuesOf: (f: Freight) => [cname(f.customer)] },
                { key: "status", label: "Status", hides: "status", order: ["Active", "Deactivated"], valuesOf: (f: Freight) => [text(f, "status")] },
              ]
            : [
                { key: "rates", label: "Rates by", order: [RATES_BY.gallons, RATES_BY.category, RATES_BY.one], valuesOf: (f: Freight) => [RATES_BY[f.rateMode]] },
                { key: "carrier", label: "Carrier", hides: "carrier", valuesOf: (f: Freight) => (f.carrierOn ? [f.carrier] : []) },
                { key: "status", label: "Status", hides: "status", order: ["Active", "Deactivated"], valuesOf: (f: Freight) => [text(f, "status")] },
              ]
        }
        startViews={kind === "standard" ? [{ id: "by-rates", name: "Grouped by rates", groupBy: ["rates"] }] : undefined}
        renderExpanded={kind === "standard" ? (f) => <FreightRateTable f={f} /> : undefined}
        expandLabel={(f, open) => `${open ? "Hide" : "Show"} rates for ${f.name}`}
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
  { key: "lanes", label: "Contract rates", width: 160, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const lanesFrom = (freights: Freight[], name: string) => freights.reduce((n, f) => n + f.lanes.filter((l) => l.origin === name).length, 0);

function OriginList({ onOpen, onHistory }: { onOpen: (id: string | null) => void; onHistory: (id: string) => void }) {
  const store = useFreight();
  const text = (o: OriginGroup, key: OK): string =>
    key === "name"
      ? o.name
      : key === "plants"
        ? o.plants.join(", ")
        : key === "lanes"
          ? String(lanesFrom(store.freights, o.name))
          : "";
  const columns = React.useMemo(() => fitColumns(ORIGIN_COLUMNS, store.origins, (o, k) => [k === "plants" ? countText(o.plants, "location") : text(o, k)], []), [store.origins]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <StandardList<OriginGroup, OK>
      rows={store.origins}
      columns={columns}
      rowId={(o) => o.id}
      text={text}
      sortValue={(o, k) => (k === "plants" ? o.plants.length : k === "lanes" ? lanesFrom(store.freights, o.name) : undefined)}
      renderCell={(o, key) => (key === "plants" ? <CountList one="location" title={`${o.name}: terminals and bulk plants`} items={o.plants} /> : text(o, key))}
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
    /* SHIP-TO ROWS FIRST, THEN STATE/COUNTY (z97h2mqc5z) — as the sheet opens; rows hold still while it is edited. */
    const own = { ...src, lanes: [...src.lanes].sort((a, b) => DEST_TYPES.indexOf(a.destType) - DEST_TYPES.indexOf(b.destType)) };
    return id ? own : { ...own, id: "", name: `${src.name} (copy)` };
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
      ? !!f.customer && f.lanes.length > 0 && f.lanes.every((l) => l.origin && (l.destType === "shipto" || l.areas.length > 0) && (l.rateType === "flat" ? l.flat > 0 : l.ranges.length > 0))
      : applyText(f) !== "Not set" && (!f.carrierOn || !!f.carrier) && (f.start !== "benchmark" || !!f.benchmark) && (f.rateMode === "one" ? f.bands.length > 0 : f.rateMode === "gallons" ? f.groups.some((g) => g.bands.length) && gallonsRise(f.groups) : f.groups.some((g) => g.categories.length)));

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
    contract && d.lanes.some((l) => !l.origin) && { key: "origin", label: "Choose an origin", target: "fr-rates" },
    contract && d.lanes.some((l) => l.destType === "geo" && !l.areas.length) && { key: "dest", label: "Choose a destination", target: "fr-rates" },
    contract && d.lanes.some((l) => (l.rateType === "flat" ? !(l.flat > 0) : !l.ranges.length)) && { key: "rate", label: "Enter a rate", target: "fr-rates" },
    !contract && d.carrierOn && !d.carrier && { key: "carrier", label: "Choose a carrier", target: "fr-details" },
    !contract && d.start === "benchmark" && !d.benchmark && { key: "bench", label: "Choose a benchmark terminal", target: "fr-distance" },
    !contract && d.rateMode === "category" && !d.groups.some((g) => g.categories.length) && { key: "groups", label: "Choose categories", target: "fr-rates" },
    !contract && (d.rateMode === "one" ? d.bands : d.groups.flatMap((g) => g.bands)).some((b) => !b.quoted && !(b.base > 0)) && { key: "base", label: "Enter base rates", target: "fr-rates" },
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
      if (contract) level = lanesOn(d, p).length && !(store.excluded[p.shiptoId] ?? []).includes(d.id) ? "contract" : null;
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
      fit={{ tables: contract ? [laneWidths(d)] : [[90, 90, 110, 110, 110, 110, 52]], rail: true }}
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
            <>
              {/* FEES FIRST, AS ON STANDARD (Yash, 2026-12-28) — they add columns to the table below. */}
              <FeesSection d={d} patch={patch} />
              <LaneSection d={d} patch={patch} />
              {/* RANGE BASED ROWS ONLY (z97h2mqd7a) — a flat row has no use for miles. */}
              {d.lanes.some((l) => l.rateType === "range") && (
                <SheetSection title="Distance and calculation" id="fr-distance">
                  <MilesField d={d} patch={patch} />
                </SheetSection>
              )}
            </>
          ) : (
            <>
              <ApplyToSection d={d} patch={patch} />
              <DistanceSection d={d} patch={patch} />
            </>
          )}
          {!contract && <FeesSection d={d} patch={patch} />}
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
function NumCell({ value, prefix, suffix, label, placeholder, blank, autoFocus, unit, onChange }: { value: number | null; prefix?: string; suffix?: string; label: string; placeholder?: string; blank?: boolean; autoFocus?: boolean; unit?: { value: string; options: readonly string[]; onChange: (u: string) => void }; onChange: (v: number | null) => void }) {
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
      unit={unit}
      onChange={(v) => {
        setT(v);
        onChange(v.trim() === "" ? null : num(v));
      }}
    />
  );
}

/* ------------------------------------------------------------------ lanes -- */

const RATE_TYPE: Record<Lane["rateType"], string> = { flat: "Flat", range: "Range based" };

const DEST_TYPES: DestType[] = ["shipto", "geo"];
const ALL_C = "All categories";
/** THE STATES AND COUNTIES A LANE CAN GO TO — "TX", "TX|Harris". */
const AREA_ABOUT: Record<string, { label: string; lines: string[] }> = Object.fromEntries(
  STATE_CODES.flatMap((st) => [
    [st, { label: STATE_NAME[st], lines: ["All counties"] }],
    ...COUNTIES[st].map((c) => [`${st}|${c}`, { label: countyName(c, st), lines: [STATE_NAME[st]] }]),
  ]),
);
const areaIds = (areas: JurisdictionRow[]) => areas.flatMap((j) => (j.state === ALL_STATES ? [ALL_AREAS] : j.counties.length ? j.counties.map((c) => `${j.state}|${c}`) : [j.state]));
/** A STATE TICKED TAKES IN ITS COUNTIES — they are dropped beside it. */
const areasOf = (ids: string[]): JurisdictionRow[] =>
  ids.includes(ALL_AREAS) ? [{ state: ALL_STATES, counties: [] }] : STATE_CODES.filter((st) => ids.some((x) => x === st || x.startsWith(`${st}|`))).map((state) => ({
    state,
    counties: ids.includes(state) ? [] : ids.filter((x) => x.startsWith(`${state}|`)).map((x) => x.split("|")[1]),
  }));
/** Origin · destination type · destination · category · rate type · rate · fuel · pump · total · bin. */
const laneWidths = (d: Freight) => [170, 160, 220, 170, 150, 180, ...(d.fuelOn ? [150] : []), ...(d.pumpOn ? [140] : []), ...(d.fuelOn || d.pumpOn ? [180] : []), 52];

function LaneSection({ d, patch }: { d: Freight; patch: Patch }) {
  const store = useFreight();
  const setLane = (i: number, p: Partial<Lane>) => patch({ lanes: d.lanes.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const [added, setAdded] = React.useState<number | null>(null);
  const [ranges, setRanges] = React.useState<number | null>(null);
  /* A NEW DESTINATION TYPE CLEARS WHAT WAS PICKED — it asks first (z97h2mqc5z). */
  const [retype, setRetype] = React.useState<{ i: number; to: DestType } | null>(null);
  const [sel, setSel] = React.useState<ReadonlySet<string>>(new Set());
  const ships = SHIPTOS.filter((s) => s.customerId === d.customer);
  /* THE CUSTOMER'S OWN STATES LEAD THE LIST. */
  const mine = new Set(ships.map(stateOf));
  const areaOptions = [...STATE_CODES].sort((a, b) => Number(mine.has(b)) - Number(mine.has(a))).flatMap((st) => [st, ...COUNTIES[st].map((c) => `${st}|${c}`)]);
  const groups = store.origins.map((o) => o.name);
  const origins = [...groups, ...PLANTS];
  const originKinds = [
    { label: "Origin groups", options: groups },
    { label: "Terminals", options: PLANTS.filter((p) => plantType(p) === "Terminal") },
    { label: "Bulk plants", options: PLANTS.filter((p) => plantType(p) === "Bulk plant") },
  ];
  const facetOf: Record<string, (l: Lane) => string[]> = { type: (l) => [DEST_LABEL[l.destType]], category: (l) => (l.categories.length ? l.categories.map(catName) : [ALL_C]), origin: (l) => (l.origin ? [l.origin] : []) };
  const facets: ListFacet[] = [
    { key: "type", label: "Destination type", options: uniq(d.lanes.flatMap(facetOf.type)) },
    { key: "category", label: "Product category", options: uniq(d.lanes.flatMap(facetOf.category)) },
    { key: "origin", label: "Origin", options: uniq(d.lanes.flatMap(facetOf.origin)) },
  ];
  const kept = (l: Lane, on: ReadonlySet<string>) => facets.every((f) => ![...on].some((x) => x.startsWith(`${f.key}:`)) || facetOf[f.key](l).some((v) => on.has(`${f.key}:${v}`)));
  /* THE ROWS SHOWN ARE FIXED BY APPLY — editing one never takes it out of view. */
  const [shown, setShown] = React.useState<ReadonlySet<number> | null>(null);
  const setType = (i: number, to: DestType) => {
    setLane(i, { destType: to, shiptos: [], areas: [] });
    setRetype(null);
  };
  const w = laneWidths(d);
  const fees = d.fuelOn || d.pumpOn;
  /** A fee worked out for the row — read-only, as on standard freight. */
  const feeText = (l: Lane, of: typeof fuelOf) => spanText(laneBands(l).map((b) => of(d, b))).replace("/gal", "");
  return (
    <SheetSection
      title="Pricing"
      id="fr-rates"
      flush
      action={
        d.lanes.length > 1 && (
          <ListFilters
            facets={facets}
            value={sel}
            align="end"
            historyKey="freight-contract-rates"
            countFor={(on) => d.lanes.filter((l) => kept(l, on)).length}
            onApply={(on) => {
              setSel(on);
              setShown(on.size ? new Set(d.lanes.flatMap((l, i) => (kept(l, on) ? [i] : []))) : null);
            }}
          />
        )
      }
      hanging={
        <HangingAdd
          label="Add rate"
          onClick={() => {
            /* THE NEW ROW IS ALWAYS IN VIEW. */
            setSel(new Set());
            setShown(null);
            setAdded(d.lanes.length);
            patch({ lanes: [...d.lanes, blankLane()] });
          }}
        />
      }
    >
      <ScrollX>
      <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: w.reduce((a, b) => a + b, 0) }}>
        <colgroup>
          {w.map((x, i) => (
            <col key={i} style={{ width: x }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>
              <TableRequiredLabel required>Origin</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Destination type</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Destination</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Product category</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>Rate type</TableRequiredLabel>
            </th>
            <th className={TH}>
              <TableRequiredLabel required>{fees ? "Base rate" : "Rate per gal"}</TableRequiredLabel>
            </th>
            {d.fuelOn && <th className={TH}>Fuel surcharge</th>}
            {d.pumpOn && <th className={TH}>Pump fee</th>}
            {fees && <th className={TH}>Total freight</th>}
            <th aria-hidden className={BIN_TH} />
          </tr>
        </thead>
        <tbody>
          {d.lanes.map((l, i) => {
            if (shown && !shown.has(i)) return null;
            const overlap = laneOverlap(d.lanes, i);
            return (
            <React.Fragment key={i}>
            <tr className={cn(TR, overlap && "border-b-0")}>
              <td className="relative p-0">
                {/* ONE VALUE — a rate starts from one origin; an origin group holds several. */}
                <SelectionTabsMultiSelect
                  single
                  wide
                  kinds={originKinds}
                  autoFocus={i === added}
                  values={l.origin ? [l.origin] : []}
                  placeholder="Select origin"
                  options={origins}
                  aria-label={`Origin, row ${i + 1}`}
                  onChange={([origin]) => setLane(i, { origin })}
                />
              </td>
              <td className="relative p-0">
                {/* ONE VALUE — it decides what the destination lists. */}
                <TableCellSelect
                  value={DEST_LABEL[l.destType]}
                  options={DEST_TYPES.map((t) => DEST_LABEL[t])}
                  aria-label={`Destination type, row ${i + 1}`}
                  onChange={(v) => {
                    const to = DEST_TYPES.find((t) => DEST_LABEL[t] === v)!;
                    if (to === l.destType) return;
                    if (l.shiptos.length || l.areas.length) return setRetype({ i, to });
                    setType(i, to);
                  }}
                />
              </td>
              <td className="relative p-0">
                {l.destType === "shipto" ? (
                  <SelectionTabsMultiSelect
                    values={d.customer ? toAll(l.shiptos.map(sname), ALL_S) : []}
                    options={ships.map((s) => s.name)}
                    allOption={ALL_S}
                    disabled={!d.customer}
                    placeholder="Select ship-tos"
                    unitLabel="ship-to"
                    about={Object.fromEntries(ships.map((s) => [s.name, { label: s.name, lines: [s.address] }]))}
                    aria-label={`Destination, row ${i + 1}`}
                    onChange={(v) => setLane(i, { shiptos: fromAll(v, ALL_S).map((n) => ships.find((s) => s.name === n)!.id) })}
                  />
                ) : (
                  <SelectionTabsMultiSelect
                    values={areaIds(l.areas)}
                    options={areaOptions}
                    about={AREA_ABOUT}
                    allOption={ALL_AREAS}
                    parentOf={(o) => (o.includes("|") ? o.split("|")[0] : undefined)}
                    noBulk
                    placeholder="Select states or counties"
                    unitLabel="area"
                    aria-label={`Destination, row ${i + 1}`}
                    onChange={(v) => setLane(i, { areas: areasOf(v) })}
                  />
                )}
              </td>
              <td className="relative p-0">
                <SelectionTabsMultiSelect
                  values={toAll(l.categories.map(catName), ALL_C)}
                  options={CATEGORIES.map((c) => c.name)}
                  allOption={ALL_C}
                  unitLabel="category"
                  aria-label={`Product category, row ${i + 1}`}
                  onChange={(v) => setLane(i, { categories: fromAll(v, ALL_C).map((n) => CATEGORIES.find((c) => c.name === n)!.id) })}
                />
              </td>
              <td className="relative p-0">
                {/* ONE VALUE — a lane is priced one way. */}
                <TableCellSelect
                  value={RATE_TYPE[l.rateType]}
                  options={[RATE_TYPE.flat, RATE_TYPE.range]}
                  aria-label={`Rate type, row ${i + 1}`}
                  onChange={(v) => setLane(i, { rateType: v === RATE_TYPE.range ? "range" : "flat" })}
                />
              </td>
              <td className="relative p-0">
                {l.rateType === "flat" ? (
                  <NumCell value={l.flat} blank prefix="$" suffix="/gal" placeholder="0.000" label={`Rate per gal, row ${i + 1}`} onChange={(v) => setLane(i, { flat: v ?? 0 })} />
                ) : (
                  <RangeCell label={`Rates, row ${i + 1}`} onClick={() => setRanges(i)}>
                    {l.ranges.length ? laneRateText(l) : "Configure rates"}
                  </RangeCell>
                )}
              </td>
              {d.fuelOn && (
                <td className="relative p-0">
                  {d.fuelType === "fixed" && l.rateType === "range" ? (
                    <RangeCell label={`Fuel surcharge, row ${i + 1}`} onClick={() => setRanges(i)}>
                      {l.ranges.length ? feeText(l, fuelOf) : "—"}
                    </RangeCell>
                  ) : d.fuelType === "fixed" ? (
                    <NumCell value={l.fuel} blank prefix="$" placeholder="0.000" label={`Fuel surcharge, row ${i + 1}`} onChange={(v) => setLane(i, { fuel: v ?? 0 })} />
                  ) : (
                    <span className={cn(RO, "whitespace-nowrap")}>{feeText(l, fuelOf)}</span>
                  )}
                </td>
              )}
              {d.pumpOn && (
                <td className="relative p-0">
                  {d.pumpType === "fixed" && l.rateType === "range" ? (
                    <RangeCell label={`Pump fee, row ${i + 1}`} onClick={() => setRanges(i)}>
                      {l.ranges.length ? feeText(l, pumpOf) : "—"}
                    </RangeCell>
                  ) : d.pumpType === "fixed" ? (
                    <NumCell value={l.pump} blank prefix="$" placeholder="0.000" label={`Pump fee, row ${i + 1}`} onChange={(v) => setLane(i, { pump: v ?? 0 })} />
                  ) : (
                    <span className={cn(RO, "whitespace-nowrap")}>{feeText(l, pumpOf)}</span>
                  )}
                </td>
              )}
              {fees && <td className="px-3 text-sm tabular-nums">{laneSpan(d, [l])}</td>}
              <td className={BIN_TD}>
                {d.lanes.length > 1 && (
                  <TableRowRemove
                    aria-label={`Remove rate ${i + 1}`}
                    onRemove={() => {
                      setSel(new Set());
                      setShown(null);
                      patch({ lanes: d.lanes.filter((_, k) => k !== i) });
                    }}
                  />
                )}
              </td>
            </tr>
            {/* THE OVERLAP UNDER THE LATER ROW — it says which one is used; nothing is
                blocked. The DS's inline alert without its fill, on the
                row's own text edge (Yash, 2026-12-28). */}
            {overlap && (
              <tr className="border-b border-border last:border-b-0">
                <td colSpan={w.length} className="px-3 pb-3">
                  <BannerInline status="caution" icon={<TriangleAlert />} className="sticky left-3 h-auto w-fit bg-transparent px-0">
                    {`${[overlap.what, overlap.categories.map(catName).join(", ") || ALL_C].join(" · ")} is on two rows. This one applies.`}
                  </BannerInline>
                </td>
              </tr>
            )}
            </React.Fragment>
            );
          })}
        </tbody>
      </table>
      </ScrollX>
      <AlertDialog open={!!retype} onOpenChange={(v) => !v && setRetype(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change destination type?</AlertDialogTitle>
            <AlertDialogDescription>The destinations picked on this row will be cleared.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => retype && setType(retype.i, retype.to)}>Change type</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {ranges !== null && (
        <RangeDialog
          d={d}
          lane={d.lanes[ranges]}
          title={d.lanes[ranges]?.origin || `Row ${ranges + 1}`}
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

/** A cell of a range based row — its span; pressing it opens the ranges. */
function RangeCell({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-11 w-full items-center px-3 text-left text-sm whitespace-nowrap tabular-nums underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** CONFIGURE RATES — a row's mileage ranges, in standard freight's own table:
 *  the fees that are on are set per range too (Yash, 2026-12-28). */
function RangeDialog({ d, lane, title, onClose, onSave }: { d: Freight; lane: Lane; title: string; onClose: () => void; onSave: (r: LaneRange[]) => void }) {
  const [rows, setRows] = React.useState<Band[]>(lane.ranges.length ? laneBands(lane) : [{ ...blankBand(), fuel: lane.fuel, pump: lane.pump }]);
  const ok = rows.every((r, i) => r.base > 0 && (i === rows.length - 1 || (r.end !== null && r.end > r.start)));
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className={d.fuelOn || d.pumpOn ? "sm:max-w-4xl" : "sm:max-w-2xl"}>
        <DialogHeader>
          <DialogTitle>Configure rates · {title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col items-start">
          <div data-table-variant="T2" className="w-full overflow-hidden rounded-md rounded-bl-none border border-border">
            <BandTable d={d} bands={rows} onChange={setRows} label={title} noQuote />
          </div>
          <HangingAdd label="Add range" disabled={rows[rows.length - 1].end === null} onClick={() => setRows(chainBands([...rows, blankBand()]))} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ok} onClick={() => onSave(rows.map((b) => ({ start: b.start, end: b.end, rate: b.base, fuel: b.fuel, pump: b.pump })))}>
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
function OptionCards<T extends string>({ id, value, options, onChange, oneLine }: { id: string; value: T; options: Opt<T>[]; onChange: (v: T) => void; oneLine?: boolean }) {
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
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className={cn("flex gap-y-3", oneLine ? "flex-nowrap gap-x-8" : "flex-wrap gap-x-10")}>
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
          <HangingPick
            label="Add state"
            unitLabel="state"
            options={STATE_CODES.map((c) => STATE_NAME[c])}
            taken={geo.filter((x) => x.state).map((x) => stateLabel(x.state))}
            onPick={(names) => patch({ jurisdiction: addPicked(geo, (x) => !x.state, names.map((n) => ({ state: stateCode(n), counties: [] }))) })}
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

function MilesField({ d, patch }: { d: Freight; patch: Patch }) {
  return (
    <SheetField label={tip("Miles calculation", "How mileage is counted for freight.")}>
      <OptionCards<MilesCalc> id="fr-miles" value={d.miles} options={(["oneway", "round"] as MilesCalc[]).map((v) => ({ value: v, title: MILES_LABEL[v] }))} onChange={(miles) => patch({ miles })} />
    </SheetField>
  );
}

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
      <MilesField d={d} patch={patch} />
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
  const charge = <T extends FuelType>(id: string, type: T, options: Opt<T>[], pct: number, set: (p: { type?: T; pct?: number }) => void, label: string) => (
    <div className="flex flex-col gap-4">
      <OptionCards<T> id={id} value={type} options={options} onChange={(t) => set({ type: t })} />
      {type === "percent" && (
        <SheetField label="Percentage of base rate" required className="w-1/2 pr-2">
          <NumField value={pct} unit="%" label={`${label} percentage of base rate`} onChange={(v) => set({ pct: v })} />
        </SheetField>
      )}
      {type === "same" && (
        <SheetField label={`${label} for all rows`} required className="w-1/2 pr-2">
          <NumField value={d.fuelSame} unit="$/gal" label={`${label} for all rows`} onChange={(fuelSame) => patch({ fuelSame })} />
        </SheetField>
      )}
    </div>
  );
  const fixed = { value: "fixed" as const, title: contract ? "Fixed per row" : "Fixed" };
  const percent = { value: "percent" as const, title: "% of base rate" };
  return (
    <SheetSection title="Fees and adjustments" id="fr-fees">
      <div className="flex flex-col gap-6">
        <ToggleRow title="Fuel surcharge" text="Additional charge applied on top of the base rate." on={d.fuelOn} onChange={(fuelOn) => patch({ fuelOn })}>
          {/* ONE VALUE FOR EVERY ROW — contract only, for a surcharge that moves weekly (z97h2mqd78). */}
          {charge<FuelType>("fr-fuel", d.fuelType, contract ? [fixed, { value: "same", title: "Fixed, same for all rows" }, percent] : [fixed, percent], d.fuelPct, (p) => patch({ fuelType: p.type ?? d.fuelType, fuelPct: p.pct ?? d.fuelPct }), "Fuel surcharge")}
        </ToggleRow>
        <ToggleRow title="Pump fee" text="Additional handling fee per gallon." on={d.pumpOn} onChange={(pumpOn) => patch({ pumpOn })}>
          {charge<FeeType>("fr-pump", d.pumpType, [fixed, percent], d.pumpPct, (p) => patch({ pumpType: p.type ?? d.pumpType, pumpPct: p.pct ?? d.pumpPct }), "Pump fee")}
        </ToggleRow>
        <HeaderFee d={d} patch={patch} />
      </div>
    </SheetSection>
  );
}

function HeaderFee({ d, patch }: { d: Freight; patch: Patch }) {
  const h = d.header;
  const setH = (p: Partial<HeaderFee>) => patch({ header: { ...h, ...p } });
  const setRow = (i: number, p: Partial<HeaderFee["rows"][number]>) => setH({ rows: h.rows.map((r, k) => (k === i ? { ...r, ...p } : r)) });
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
            <HangingPick
              label="Add product category"
              unitLabel="product category"
              options={CATEGORIES.map((c) => c.name)}
              /* Every product of it has a row, or one row takes them all. */
              taken={CATEGORIES.filter((c) => {
                const own = h.rows.filter((r) => r.category === c.id).map((r) => r.product);
                return own.includes("") || (own.length > 0 && PRODUCTS.every((p) => p.categoryId !== c.id || own.includes(p.id)));
              }).map((c) => c.name)}
              onPick={(names) => setH({ rows: addPicked(h.rows, (r) => !r.category, names.map((n) => ({ category: CATEGORIES.find((c) => c.name === n)!.id, product: "", minGal: 0, fee: 0 }))) })}
            />
          </div>
        )}
      </div>
    </ToggleRow>
  );
}

/* ------------------------------------------------------------------ rates -- */

const blankBand = (): Band => ({ start: 0, end: null, base: 0, fuel: 0, pump: 0 });

/** GALLON RANGES CHAIN like mileage ranges — each starts past the last end. */
/** GALLON RANGES RUN BACK TO BACK AND ONLY RISE (Yash, 2026-12-18) — each
 *  starts the gallon after the last one ends and ends past its own start; only
 *  the last may run on. Out of the list counts as fine. */
const gallonRangeOk = (gs: RateGroup[], i: number) => {
  const r = gs[i]?.gallons;
  if (i < 0 || i >= gs.length || !r) return true;
  const prev = gs[i - 1]?.gallons;
  return (r.end === null ? i === gs.length - 1 : r.end > r.start) && (!prev || (prev.end !== null && r.start === prev.end + 1));
};
const gallonsRise = (gs: RateGroup[]) => gs.every((_, i) => gallonRangeOk(gs, i));
const gallonGroupOf = (end: number | null, bands: Band[]): RateGroup => ({ name: "", categories: [], gallons: { start: 0, end }, bands: bands.map((b) => ({ ...b })) });

/** PRICING — dev's two cards and by gallons (Yash, 2026-12-17), then the
 *  mileage ranges: one table, or a tab per rate group (rename, delete, add)
 *  with its categories, or a tab per gallon range with its gallons. */
function RateSection({ d, patch, tab, setTab }: { d: Freight; patch: Patch; tab: number; setTab: (n: number) => void }) {
  const byCategory = d.rateMode === "category";
  const byGallons = d.rateMode === "gallons";
  const grouped = byCategory || byGallons;
  const [renaming, setRenaming] = React.useState<number | null>(null);
  const [gen, setGen] = React.useState(false);
  const [genGal, setGenGal] = React.useState(false);
  /* A GALLON RANGE IS PUT IN ON ITS OWN TAB (Yash, 2026-12-17), as a rate group is renamed. */
  const [editingGal, setEditingGal] = React.useState<number | null>(null);
  /* THE TABS RUN OVER when they and the full add button don't fit the row. */
  const galRow = React.useRef<HTMLDivElement>(null);
  const galList = React.useRef<HTMLDivElement>(null);
  const [galCrowded, setGalCrowded] = React.useState(false);
  const galTools = React.useRef<HTMLSpanElement>(null);
  /* THE OPEN RANGE'S EDIT AND DELETE STAY IN VIEW. */
  React.useEffect(() => {
    galTools.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, editingGal, d.groups.length]);
  React.useLayoutEffect(() => {
    const row = galRow.current;
    const list = galList.current;
    if (!row || !list) return;
    const check = () => setGalCrowded(list.scrollWidth + 170 > row.clientWidth);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    return () => ro.disconnect();
  });
  const ti = Math.max(0, Math.min(tab, d.groups.length - 1));
  const cur = grouped ? d.groups[ti] : undefined;
  const claimed = d.groups.flatMap((g, k) => (k === ti ? [] : g.categories));
  const setGroup = (i: number, p: Partial<RateGroup>) => patch({ groups: d.groups.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const bands = grouped ? (cur?.bands ?? []) : d.bands;
  const setBands = (b: Band[]) => (grouped ? setGroup(ti, { bands: b }) : patch({ bands: b }));
  const last = bands[bands.length - 1];
  const lastGal = d.groups[d.groups.length - 1]?.gallons;
  const addGroup = () => {
    /* A NEW GALLON RANGE COPIES THE FIRST ONE'S MILEAGE RANGES. */
    /* A NEW GALLON RANGE OPENS FOR ITS START AND END (Yash, 2026-12-17). */
    const from = lastGal ? (lastGal.end ?? lastGal.start) + 1 : 0;
    const next = byGallons ? [...d.groups, { ...gallonGroupOf(null, d.groups[0]?.bands ?? []), gallons: { start: from, end: null } }] : [...d.groups, { name: `Rate group ${d.groups.length + 1}`, categories: [], bands: [] }];
    patch({ groups: next });
    setTab(d.groups.length);
    if (byGallons) setEditingGal(d.groups.length);
  };
  const groupLabel = (g: RateGroup, i: number) => (byGallons && g.gallons ? galText(g.gallons) : g.name || `Rate group ${i + 1}`);
  /* START AND END ARE BOTH PUT IN (Yash, 2026-12-17); THEY RUN BACK TO BACK
     AND ONLY RISE, as the miles do (2026-12-18) — no gaps, no overlaps: a new
     end moves the next range's start, a new start the last range's end. */
  const setGal = (i: number, p: Partial<GallonRange>) =>
    patch({
      groups: d.groups.map((g, k) => {
        const cur = { start: g.gallons?.start ?? 0, end: g.gallons?.end ?? null };
        if (k === i) return { ...g, gallons: { ...cur, ...p } };
        if (k === i + 1 && p.end != null) return { ...g, gallons: { ...cur, start: p.end + 1 } };
        if (k === i - 1 && p.start != null) return { ...g, gallons: { ...cur, end: Math.max(0, p.start - 1) } };
        return g;
      }),
    });
  const galBad = (i: number) => !gallonRangeOk(d.groups, i) || !gallonRangeOk(d.groups, i - 1) || !gallonRangeOk(d.groups, i + 1);
  const removeGal = (i: number) => {
    /* THE NEXT RANGE TAKES OVER THE GALLONS LEFT — no gap. */
    const gone = d.groups[i].gallons;
    patch({
      groups: d.groups.flatMap((g, k) =>
        k === i ? [] : k === i + 1 && g.gallons && gone ? [{ ...g, gallons: { ...g.gallons, start: gone.start } }] : [g],
      ),
    });
    setTab(Math.max(0, Math.min(ti, d.groups.length - 2)));
  };
  const setMode = (rateMode: RateMode) => {
    /* A GROUP IS OF ITS MODE — rate groups and gallon ranges never mix;
       a first one copies the one table's miles and rates. */
    const kept = rateMode === "one" ? d.groups : d.groups.filter((g) => !!g.gallons === (rateMode === "gallons"));
    const first =
      rateMode === "category"
        ? { name: "Rate group 1", categories: [], bands: d.bands.map((b) => ({ ...b })) }
        : gallonGroupOf(1000, d.bands);
    patch({ rateMode, groups: rateMode !== "one" && !kept.length ? [first] : kept });
    setTab(0);
    setEditingGal(null);
  };
  const galTabs = () => (
    <div ref={galRow} className="flex items-center gap-1 border-b border-border px-2">
      <Tabs value={String(ti)} onValueChange={(v) => setTab(Number(v))} className="min-w-0">
        <TabsList ref={galList} variant="line" aria-label="Gallon ranges" className="h-11 max-w-full overflow-x-auto">
          {d.groups.map((g, i) => (
            <React.Fragment key={i}>
            {editingGal === i && g.gallons ? (
              <span
                key={i}
                className="flex shrink-0 items-center gap-1.5 px-2 text-sm"
                onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && !galBad(i) && setEditingGal(null)}
                onKeyDown={(e) => e.key === "Enter" && !galBad(i) && setEditingGal(null)}
              >
                {/* ONE SMALL FIELD (Yash, 2026-12-17) — start – end gal, the tab's own size. */}
                <InputGroup className="h-7 w-auto shrink-0" aria-invalid={galBad(i) || undefined}>
                  <GallonInput value={g.gallons.start} label="Start gallons" placeholder="0" invalid={galBad(i)} onChange={(start) => setGal(i, { start: start ?? 0 })} />
                  <span aria-hidden className="text-sm text-muted-foreground">–</span>
                  <GallonInput value={g.gallons.end} label="End gallons" placeholder={i === d.groups.length - 1 ? "No limit" : "0"} invalid={galBad(i)} autoFocus onChange={(end) => setGal(i, { end: i === d.groups.length - 1 ? end : (end ?? 0) })} />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>gal</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
              </span>
            ) : (
              <TabsTrigger value={String(i)}>{groupLabel(g, i)}</TabsTrigger>
            )}
            {/* EDIT AND DELETE SIT ON THE OPEN RANGE (Yash, 2026-12-18). */}
            {i === ti && (
              <span ref={galTools} className="flex shrink-0 items-center">
                {editingGal === null && (
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Edit ${groupLabel(g, i)}`} onClick={() => setEditingGal(i)}>
                    <Pencil />
                  </Button>
                )}
                {d.groups.length > 1 && (
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Delete ${groupLabel(g, i)}`} onClick={() => removeGal(i)}>
                    <Trash2 />
                  </Button>
                )}
              </span>
            )}
            </React.Fragment>
          ))}
        </TabsList>
      </Tabs>
      {/* JUST + WHEN THE TABS RUN OVER (Yash, 2026-12-18) — the label opens on hover. */}
      <Button variant="ghost" size="sm" className={cn("group/add ml-auto shrink-0", galCrowded && "gap-0")} aria-label="Add gallon range" disabled={!lastGal || lastGal.end === null} onClick={addGroup}>
        <Plus />
        <span className={cn(galCrowded && "max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover/add:ml-1.5 group-hover/add:max-w-40 group-hover/add:opacity-100 group-focus-visible/add:ml-1.5 group-focus-visible/add:max-w-40 group-focus-visible/add:opacity-100")}>Add gallon range</span>
      </Button>
    </div>
  );
  return (
    <>
      <SheetSection title="Pricing" id="fr-rates">
        <OptionCards<"one" | "category">
          id="fr-rate-mode"
          oneLine
          value={byCategory ? "category" : "one"}
          options={[
            { value: "one", title: "One rate for everything", text: "One table for every category." },
            { value: "category", title: "Different rates by product category", text: "A table per group of categories." },
          ]}
          onChange={setMode}
        />
        {/* BY GALLONS IS A TOGGLE OF THE CHOICE ABOVE (Yash, 2026-12-22) — product
            category gets its own later. */}
        {!byCategory && (
          /* THE PASS-THROUGH'S BOX (Yash, 2026-12-22) — label, the switch hard right (UX-105). */
          <div className="flex items-center justify-between gap-4 rounded-md border border-fp-outline-1 bg-fp-surface-1a px-4 py-3">
            <label htmlFor="fr-by-gallons" className="text-sm font-medium">
              Group rates by gallons
            </label>
            <Switch id="fr-by-gallons" checked={byGallons} onCheckedChange={(on) => setMode(on ? "gallons" : "one")} />
          </div>
        )}
      </SheetSection>
      <SheetSection
        title="Mileage ranges"
        id="fr-bands"
        flush
        action={
          bands.length ? (
            <span className="flex items-center gap-2">
              {byGallons ? (
                /* ONE GENERATE (Yash, 2026-12-17) — gallon ranges or this tab's mileage ranges. */
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Sparkles />
                      Generate ranges
                      <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setGenGal(true)}>Gallon ranges</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setGen(true)}>Mileage ranges</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setGen(true)}>
                  <Sparkles />
                  Generate ranges
                </Button>
              )}
            </span>
          ) : undefined
        }
        hanging={
          /* A QUOTED RANGE IS THE LAST — nothing is added after it. */
          bands.length ? <HangingAdd label="Add range" disabled={!last || last.end === null || !!last.quoted} onClick={() => setBands(chainBands([...bands, blankBand()]))} /> : undefined
        }
      >
        {byGallons && galTabs()}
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
          <BandTable d={d} bands={bands} onChange={setBands} label={cur ? groupLabel(cur, ti) : "Ranges"} />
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
      {genGal && (
        <GenerateGallonsDialog
          onClose={() => setGenGal(false)}
          onGenerate={(rs) => {
            /* EACH NEW GALLON RANGE TAKES THE FIRST ONE'S MILEAGE RANGES. */
            patch({ groups: rs.map((r) => ({ ...gallonGroupOf(r.end, d.groups[0]?.bands ?? d.bands), gallons: r })) });
            setTab(0);
            setGenGal(false);
            toast.success(`${rs.length} gallon ranges generated`);
          }}
        />
      )}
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
function BandTable({ d, bands, onChange, label, noQuote }: { d: Freight; bands: Band[]; onChange: (b: Band[]) => void; label: string; /** A contract's ranges are never quoted. */ noQuote?: boolean }) {
  const canQuote = (i: number) => !noQuote && i === bands.length - 1;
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
            {b.quoted ? (
              /* A QUOTED RANGE HAS NO RATES (Yash, 2026-12-17) — one cell across
                 every rate column says so; fuel and pump on it are open with Akshay. */
              <td className="relative p-0" colSpan={2 + (d.fuelOn ? 1 : 0) + (d.pumpOn ? 1 : 0)}>
                <RateKind quoted onChange={(quoted) => setBand(i, { quoted, base: 0, fuel: 0, pump: 0 })} />
              </td>
            ) : (
            <>
            <td className={cn("relative p-0", canQuote(i) && "[&>label]:right-[72px]")}>
              {/* QUOTED IS PICKED IN THE LAST RANGE'S RATE — its unit reads /gal. */}
              <NumCell value={b.base} blank prefix="$" placeholder="0.000" label={`Base rate, ${label} range ${i + 1}`} onChange={(v) => setBand(i, { base: v ?? 0 })} />
              {canQuote(i) && <RateKind quoted={false} onChange={(quoted) => setBand(i, { quoted, base: 0, fuel: 0, pump: 0 })} />}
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
            </>
            )}
            <td className={BIN_TD}>{bands.length > 1 && <TableRowRemove aria-label={`Remove ${rangeText(b)}`} onRemove={() => onChange(chainBands(bands.filter((_, k) => k !== i)))} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** RATE OR QUOTED — on a rate, the unit after the figure ("/gal"); on a
 *  quoted range, the whole rate cell ("Quoted"). Both open the same choice. */
function RateKind({ quoted, onChange }: { quoted: boolean; onChange: (quoted: boolean) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={quoted ? "Rate, Quoted. Change" : "Rate per gallon. Change"}
          className={cn(
            "flex items-center gap-1 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
            quoted ? "h-11 w-full px-3 text-sm" : "absolute inset-y-0 right-0 w-[72px] justify-end px-3 text-sm text-muted-foreground",
          )}
        >
          <span>{quoted ? "Quoted" : "/gal"}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={quoted ? "start" : "end"} className="w-44">
        <DropdownMenuRadioGroup value={quoted ? "quoted" : "rate"} onValueChange={(v) => onChange(v === "quoted")}>
          <DropdownMenuRadioItem value="rate">Rate per gallon</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="quoted">Quoted</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A GALLON RANGE'S START OR END — inside the tab's one field; blank is No
 *  limit on the last end. */
function GallonInput({ value, label, placeholder, invalid, autoFocus, onChange }: { value: number | null; label: string; placeholder: string; invalid?: boolean; autoFocus?: boolean; onChange: (v: number | null) => void }) {
  const [t, setT] = React.useState(value === null ? "" : String(value));
  React.useEffect(() => setT(value === null ? "" : String(value)), [value]);
  return (
    <InputGroupInput
      inputMode="numeric"
      value={t}
      autoFocus={autoFocus}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={invalid || undefined}
      className="w-16 flex-none px-2 text-center tabular-nums"
      onChange={(e) => {
        const v = e.target.value.replace(/[^0-9]/g, "");
        setT(v);
        onChange(v === "" ? null : Number(v));
      }}
    />
  );
}

/** GENERATE GALLON RANGES — 0 to the end gallons in steps of the interval
 *  (0–1,000, 1,001–2,000 …), an optional No limit range last. */
export function generateGallons(end: number, every: number, open: boolean): GallonRange[] {
  if (!(end > 0 && every > 0)) return [];
  const out: GallonRange[] = [];
  let s = 0;
  for (let i = 0; s < end && i < 100; i++) {
    const e = Math.min(i === 0 ? every : s + every - 1, end);
    out.push({ start: s, end: e });
    s = e + 1;
  }
  if (open) out.push({ start: s, end: null });
  return out;
}

function GenerateGallonsDialog({ onClose, onGenerate }: { onClose: () => void; onGenerate: (r: GallonRange[]) => void }) {
  const [end, setEnd] = React.useState(4000);
  const [every, setEvery] = React.useState(1000);
  const [open, setOpen] = React.useState(false);
  const ranges = generateGallons(end, every, open);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Generate gallon ranges</DialogTitle>
        </DialogHeader>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-1">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-4">
              <SheetField label="Start (gal)">
                <Input value="0" disabled aria-label="Start gallons" />
              </SheetField>
              <SheetField label="End (gal)" required>
                <NumField value={end} unit="gal" label="End gallons" onChange={setEnd} />
              </SheetField>
              <SheetField label="Interval (gal)" required>
                <NumField value={every} unit="gal" label="Interval" onChange={setEvery} />
              </SheetField>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="fr-gen-gal-open" className="font-normal">
                Add a No limit range
              </Label>
              <Switch id="fr-gen-gal-open" checked={open} onCheckedChange={setOpen} />
            </div>
          </div>
          {ranges.length > 0 && (
            <div data-table-variant="T2" className="shrink-0 overflow-hidden rounded-lg border border-border">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-fp-table-header">
                    <th className={TH}>Gallon range</th>
                  </tr>
                </thead>
                <tbody>
                  {ranges.map((r, i) => (
                    <tr key={i} className="h-9 border-b border-border last:border-b-0">
                      <td className="px-3 tabular-nums">{galText(r)}</td>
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
          <Button disabled={!ranges.length} onClick={() => onGenerate(ranges)}>
            Generate {ranges.length} gallon ranges
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  const g = d.rateMode !== "one" ? d.groups[Math.max(0, Math.min(group, d.groups.length - 1))] : undefined;
  const bands = g ? g.bands : d.bands;
  const miles = d.miles === "round" ? SAMPLE_MILES * 2 : SAMPLE_MILES;
  const band = bands.find((b) => miles >= b.start && (b.end === null || miles <= b.end));
  const cats = g && d.rateMode === "category" ? g.categories : CATEGORIES.slice(0, 2).map((c) => c.id);
  const per = band ? bandTotal(d, band) : 0;
  const lines = cats.map((c) => ({ c, gal: SAMPLE_GAL[CATEGORIES.findIndex((x) => x.id === c)] ?? 500 }));
  const gal = lines.reduce((n, l) => n + l.gal, 0);
  const short = d.header.on && d.header.level === "order" && gal < d.header.minGal ? (d.header.minGal - gal) * d.header.fee : 0;
  const total = lines.reduce((n, l) => n + l.gal * per, 0) + short;
  return (
    <SummaryCard title={g ? `Freight preview · ${g.gallons ? galText(g.gallons) : g.name}` : "Freight preview"}>
      <dl className="flex flex-col">
        <RailRow variant="line" label="Distance" value={`${miles} mi${d.miles === "round" ? " · round trip" : ""}`} />
        <RailRow variant="line" label="Range" value={band ? rangeText(band) : "None"} />
        {band?.quoted && <RailRow variant="line" label="Rate per gallon" value="Quoted" />}
        {band && !band.quoted && (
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

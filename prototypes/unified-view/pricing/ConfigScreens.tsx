import * as React from "react";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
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
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Pill } from "@/components/ui/pill";
import { BreakdownPopover } from "../BreakdownCard";
import { ShiptoCount } from "./customerShiptoParts";
import { TERM_ICONS } from "@/components/ui/term-icons";
import type { GroupDim } from "@/components/tables-layout";
import { TwoLineCell, type ListColumn } from "../ListTable";
import { PASS_LABEL, passText } from "./PassThrough";
import { customerOf, effectivePrice, fmtWhen, passes, NO_MARGIN, isPercentMargin, isTemplate, marginRate, marginStateOf, marginText, plural, productOf, readSetting, shiptoOf, uniq, type ConfigRow, type Setting } from "./changeLog";
import { MODE_LABEL, customerRecordFor, jobFor, jobMessage, metaOf, modeOf, resetToCustomer, resetToDefault, saveMargin, useChangeLog, type MarketJob } from "./changeLogStore";
import { MarginListCell, marginLines } from "./MarginInput";

/** MARKETS BEING UPDATED on the list's banner (Yash, 2026-12-03) — as a bulk run's. */
const jobAlerts = (jobs: Record<string, MarketJob>) =>
  Object.values(jobs).map((j) => ({
    id: `market-job-${j.customerId}`,
    status: "caution" as const,
    tag: "In progress",
    title: `Markets for ${customerOf(j.customerId).name}`,
    detail: `· ${j.progress.toLocaleString()} of ${j.total.toLocaleString()} records updated`,
  }));
import { AddShiptoSheet } from "./AddShiptoSheet";
import { viaText } from "./nearestMarket";
import { bulkRunAlert, lockMessage, useBulkLock } from "./bulkRules";
import { ConfigList } from "./ConfigList";
import { PricingSheet } from "./PricingSheet";
import { openFeedFor, takeReopen } from "./pricingNav";
import { FeeApplicationSheet, FeeCellButton, useRowFees, type FeeTarget } from "./FeeApplication";
import { CustomerFreightCell, ShiptoFreightCell, customerFreights, freightCellText, type CustomerFreight } from "./ShiptoFreight";
import { placeOfRow, usePlaces } from "./FreightSetup";
import { useFreight } from "./freight";
import { feeCell, feeGroupText, feesOnCustomer, isCharged, perGallon, useFees, useHubMap } from "./fees";
import {
  CHANNEL_LABEL,
  VENDOR_BASE,
  channelOf,
  fpIdOf,
  isVendorRate,
  marginRange,
  marginRowCount,
  ownFor,
  onVendorText,
  vendorMarginLines,
  vendorMarginTexts,
  ownKeyOf,
  percentOf,
  rangeText,
  type Channel,
} from "./vendorPricing";
import {
  APPLIED_LABEL,
  UNCONFIGURED,
  centsOf,
  customerPricing,
  factsOf,
  listCell,
  perGal,
  type CustomerPricing,
  type PricingTarget,
} from "./pricingConfig";
import { contractPricing, useContracts } from "./contracts";

/*
  PRICING CONFIGURATION › SHIP-TO AND CUSTOMER (Yash, 2026-11-17).
  Ship-to: one row per ship-to × product, the production table's columns
  (screenshots, 2026-11-17) — per-gallon figures say "$/gal" in the header
  instead of the production note (UX-96). Customer: v2's Customer pricing,
  one record per customer that its ship-tos inherit. Cells read only; a row
  opens its pricing sheet (bulk and inline edits come later).
*/

/** HISTORY GOES TO THE ACTIVITY FEED (Yash, 2026-12-03; Unified View) — the
 *  row menu's History and the pricing sheet's View all open the Activity feed
 *  filtered to the customer or ship-to, with the path back in the header. */
function openHistory(t: PricingTarget) {
  if (t.kind === "row") {
    const name = shiptoOf(t.shiptoId).name;
    openFeedFor({ from: "pricing-config-shipto", fromLabel: "Ship-to", record: t, recordLabel: name, facet: `shipto:${name}` });
  } else {
    const name = customerOf(t.customerId).name;
    openFeedFor({ from: "pricing-config-customer", fromLabel: "Customer", record: t, recordLabel: name, facet: `customer:${name}` });
  }
}

/** READY-MADE VIEWS (Yash, 2026-12-24) — one per channel, beside Table view; a
 *  view like any other, so it can be renamed, changed or removed. */
const CHANNEL_VIEWS = (["first", "3pl"] as const).map((c) => ({ id: `channel-${c}`, name: CHANNEL_LABEL[c], facets: [`channel:${CHANNEL_LABEL[c]}`] }));

/** The pricing sheet a configuration page opens. */
function useSheets() {
  const [pricing, setPricing] = React.useState<PricingTarget | null>(takeReopen);
  const sheets = <PricingSheet target={pricing} onClose={() => setPricing(null)} onHistory={openHistory} />;
  return { setPricing, setHistory: openHistory, sheets };
}

// ------------------------------------------------------------------ ship-to --

type SKey =
  | "shipto"
  | "channel"
  | "customer"
  | "fee"
  | "freight"
  | "product"
  | "category"
  | "market"
  | "rateType"
  | "base"
  | "margin"
  | "tax"
  | "adders"
  | "effective"
  | "lastDelivery"
  | "hub"
  | "state"
  | "county"
  | "applied"
  | "actions";

const SHIPTO_COLUMNS: ListColumn<SKey>[] = [
  /* THE NAMES KEEP THEIR WIDTH (Yash, 2026-12-16) — spare room goes to the
     figures, not to Ship-to, Customer, Product or Channel (grow 0). */
  { key: "shipto", label: "Ship-to", width: 220, sortable: true, grow: 0 },
  { key: "customer", label: "Customer", width: 200, sortable: true, grow: 0 },
  /* PRODUCT BESIDE CUSTOMER (Yash, 2026-12-16) — what the record is, read together. */
  { key: "product", label: "Product", width: 200, sortable: true, grow: 0 },
  /* CHANNEL — which of the ship-to's two records the row is. */
  { key: "channel", label: "Channel", width: 120, sortable: true, grow: 0 },
  { key: "fee", label: "Fee", width: 180, sortable: true },
  /* FREIGHT (Yash, 2026-12-07) — the freight an order here gets, as on dev. */
  { key: "freight", label: "Freight", width: 200, sortable: true },
  { key: "market", label: "Market", width: 140, sortable: true },
  { key: "rateType", label: "Rate type", width: 150, sortable: true },
  { key: "base", label: "Base price ($/gal)", width: 150, sortable: true },
  { key: "margin", label: "Margin", width: 200, sortable: true },
  { key: "tax", label: "Tax", width: 200, sortable: true },
  { key: "adders", label: "Adders", width: 140, sortable: true },
  { key: "effective", label: "Effective price ($/gal)", width: 170, sortable: true },
  { key: "lastDelivery", label: "Last delivery", width: 170, sortable: true },
  /* A HUB COLUMN OF ITS OWN (Yash, 2026-11-24) — every ship-to sits under a
     hub (its market's), whatever it prices from. */
  { key: "hub", label: "Hub", width: 170, sortable: true },
  { key: "applied", label: "Applied pricing", width: 150, sortable: true },
  { key: "actions", label: "", width: 44, grow: 0 },
];

const appliedBase = (r: ConfigRow) => (r.configured ? APPLIED_LABEL[r.applied] : UNCONFIGURED);
/** CONTRACT PRICING (Yash, 2026-12-21) — a ship-to's product a live contract
 *  covers takes the contract's price, first and not overridable here. */
export const CONTRACT_APPLIED = "Contract";

const VIA_FACET = { system: "Nearest market", manual: "Manual" } as const;

const LIST_SETTING: Record<string, Setting | undefined> = { fee: "fee", tax: "tax", adders: "adder" };

/** A fee, tax or adder cell: the amounts, then the count — press the
 *  count for which ones apply (the shared breakdown card; ON CLICK, Pavan
 *  2026-10-14 — one way everywhere). */
function ListValueCell({ row, setting, title, count }: { row: ConfigRow; setting: Setting; title: string; count: string }) {
  const { entityMap } = useChangeLog();
  const ids = readSetting(row, setting, entityMap).ids;
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-sm text-foreground tabular-nums">{title}</span>
      {ids.length ? (
        <span onClick={(e) => e.stopPropagation()} className="w-fit">
          <BreakdownPopover
            label={`Show the ${count}`}
            className="rounded-sm"
            card={{
              title: count,
              rows: ids.map((id) => ({ label: entityMap.get(id)?.name ?? id, value: perGal(entityMap.get(id)?.value ?? 0) })),
              total: ids.length > 1 ? { label: "Total ($/gal)", value: perGal(ids.reduce((t, id) => t + (entityMap.get(id)?.value ?? 0), 0)) } : undefined,
            }}
            trigger={<span className="text-xs text-muted-foreground underline decoration-dotted underline-offset-2">{count}</span>}
          />
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">{count}</span>
      )}
    </div>
  );
}

/** Nothing to sort by — below any negative margin. */
const NONE = -1e6;

/** A Vendor pricing record's margin: the range, then how many margins —
 *  pressed, each vendor and what it gets (the mock's hover, as the shared
 *  breakdown card on click). */
function MarginsCell({ card, lines, title, count }: { card: string; lines: { who: string; value: string }[]; title: string; count: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-sm text-foreground tabular-nums">{title}</span>
      <span onClick={(e) => e.stopPropagation()} className="w-fit">
        <BreakdownPopover
          label={`Show the ${count}`}
          className="rounded-sm"
          card={{ title: card, rows: lines.map((x) => ({ label: x.who, value: x.value })) }}
          trigger={<span className="text-xs text-muted-foreground underline decoration-dotted underline-offset-2">{count}</span>}
        />
      </span>
    </div>
  );
}

const VendorMarginCell = ({ row, title, count }: { row: ConfigRow; title: string; count: string }) => (
  <MarginsCell card="Margin by vendor" lines={vendorMarginLines(row)} title={title} count={count} />
);

const possessive = (n: string) => (n.endsWith("s") ? `${n}'` : `${n}'s`);

export function ShiptoPricingScreen() {
  const log = useChangeLog();
  const ents = log.entityMap;
  const { setPricing, setHistory, sheets } = useSheets();
  /* ONE PLAIN ROW PER RECORD (Yash, 2026-12-24, from the PM) — first party and
     3PL are values of Channel, a column and a filter; anyone who wants only
     one saves it as a view. A record's two rows sit together, unmerged. */
  const rows = React.useMemo(() => {
    const tpl = new Map(log.tplRows.map((r) => [fpIdOf(r.id), r]));
    return log.rows.flatMap((r) => (tpl.get(r.id) ? [r, tpl.get(r.id)!] : [r]));
  }, [log.rows, log.tplRows]);
  const fpById = React.useMemo(() => new Map(log.rows.map((r) => [r.id, r])), [log.rows]);
  /** Fees reach a 3PL record by the same scope as its first-party twin. */
  const feeRow = React.useCallback((r: ConfigRow) => (r.channel === "3pl" ? fpById.get(fpIdOf(r.id)) ?? r : r), [fpById]);
  /* RESET TO CUSTOMER PRICING (Yash, 2026-11-17) — a ship-to priced on its
     own goes back to its customer's pricing. Asks first; logged as a change. */
  const [resetting, setResetting] = React.useState<ConfigRow | null>(null);
  /* RESET TO DEFAULT (Yash, 2026-12-02) — a ship-to of a customer on Nearest
     market goes back to its default: the customer's pricing, the nearest market. */
  const [defaulting, setDefaulting] = React.useState<ConfigRow | null>(null);
  const [adding, setAdding] = React.useState(false);
  const bulkLock = useBulkLock();
  /* A DEACTIVATED MARKET STILL PRICING SHIP-TOS (Yash, 2026-12-02) — flagged
     here, one alert per market, narrowing the list to its prices. */
  const offMarkets = React.useMemo(() => {
    const out = new Map<string, number>();
    for (const r of rows) {
      if (!r.configured || !r.market) continue;
      const e = ents.get(r.market);
      if (e && !metaOf(e, log.meta).active) out.set(e.name, (out.get(e.name) ?? 0) + 1);
    }
    return [...out.entries()];
  }, [rows, log.meta, ents]);
  const facts = React.useMemo(() => new Map(rows.map((r) => [r.id, factsOf(r, ents)])), [rows, ents]);
  const contractStore = useContracts();
  const contractOf = React.useMemo(() => {
    const m = new Map<string, ReturnType<typeof contractPricing>>();
    return (r: ConfigRow) => {
      if (!m.has(r.id)) m.set(r.id, contractPricing(r.customerId, r.shiptoId, r.productId));
      return m.get(r.id)!;
    };
  }, [contractStore]); // eslint-disable-line react-hooks/exhaustive-deps
  const appliedOf = (r: ConfigRow) => (contractOf(r) ? CONTRACT_APPLIED : appliedBase(r));
  /* FEES FROM THE FEE RULE ENGINE (Yash, 2026-11-24) — what reaches the price
     by scope, less what was removed; the cell opens them. */
  const rowFees = useRowFees();
  const hubOfShipto = useHubMap(log.rows, ents);
  const [feeTarget, setFeeTarget] = React.useState<FeeTarget | null>(null);
  const feeOf = React.useCallback((r: ConfigRow) => feeCell(rowFees(feeRow(r))), [rowFees, feeRow]);
  const freightStore = useFreight();
  const places = usePlaces();
  /* A CONTRACT'S PRICE IS THE BASE — a % margin is of it. */
  const onContract = React.useCallback((r: ConfigRow) => (contractOf(r) ? { ...r, base: contractOf(r)!.price } : r), [contractOf]);
  const effective = React.useCallback(
    (r: ConfigRow) => effectivePrice(onContract(r), ents) + (passes(r, "fee") ? 0 : feeOf(r).perGal - readSetting(r, "fee", ents).value),
    [ents, feeOf, onContract]
  );
  /* VENDOR PRICING — no base price here, and the margin is per vendor, so
     the price is what goes on top of the vendor's, as a range. */
  const onTop = React.useCallback(
    (r: ConfigRow) => {
      const b = onContract(r);
      const rest = effective(r) - b.base - readSetting(b, "margin", ents).value;
      /* A contract sets the fuel price, so the figure is the whole price. */
      return contractOf(r) ? onVendorText(r, b.base + rest) : `Vendor + ${onVendorText(r, rest)}`;
    },
    [effective, ents, contractOf, onContract]
  );

  const lines = React.useCallback(
    (r: ConfigRow, key: SKey): string[] => {
      const s = shiptoOf(r.shiptoId);
      const f = facts.get(r.id)!;
      const dash = !r.configured;
      switch (key) {
        case "shipto":
          return [s.name, s.address];
        case "customer":
          return [customerOf(r.customerId).name];
        case "channel":
          return [CHANNEL_LABEL[channelOf(r)]];
        case "product":
          /* CATEGORY UNDER THE PRODUCT (2026-11-17) — one column, not two. */
          return [productOf(r.productId).name, f.category];
        case "category":
          return [f.category];
        case "state":
          return [f.state];
        case "county":
          return [f.county];
        case "applied":
          /* THE HUB UNDER "Hub" — the Hub column folded in (2026-11-17). The
             contract's code under "Contract". */
          return contractOf(r) ? [CONTRACT_APPLIED, contractOf(r)!.contract.code] : [appliedOf(r)];
        case "base":
          /* No rate type, no base price (Yash, 2026-12-02). */
          if (contractOf(r)) return [perGal(contractOf(r)!.price)];
          return [!r.rateType ? "—" : isVendorRate(r) ? VENDOR_BASE : perGal(r.base)];
        case "market":
          /* A ship-to not priced yet still shows a market the lookup gave it. */
          return dash && !r.market ? ["—"] : [readSetting(r, key, ents).text, log.nearestOn ? viaText(log.marketVia[r.id]) : ""].filter(Boolean);
        case "rateType":
          return [dash ? "—" : readSetting(r, key, ents).text];
        case "fee": {
          if (dash) return ["—"];
          if (passes(r, "fee")) return [passText(r.passThrough!.fee)];
          const c = feeOf(r);
          return [perGal(c.perGal), c.groups];
        }
        case "margin": {
          if (dash) return ["—"];
          if (isVendorRate(r) && marginRowCount(r) > 1) return [onVendorText(r), plural(marginRowCount(r), "margin")];
          return marginLines(onContract(r), ents);
        }
        case "tax": {
          if (dash) return ["—"];
          if (passes(r, "tax")) return [passText(r.passThrough!.tax)];
          const c = listCell(r, "tax", ents, "tax", "taxes");
          return [c.values, c.count];
        }
        case "adders": {
          if (dash) return ["—"];
          const c = listCell(r, "adder", ents, "adder", "adders");
          return [centsOf(c.value), c.count];
        }
        case "effective":
          return [dash && !contractOf(r) ? "—" : isVendorRate(r) ? onTop(r) : perGal(effective(r))];
        case "lastDelivery":
          return [f.lastDelivery ? fmtWhen(f.lastDelivery) : "—"];
        case "hub":
          return [hubOfShipto(r.shiptoId)];
        case "freight":
          if (!dash && passes(r, "freight")) return [passText(r.passThrough!.freight)];
          return freightCellText(placeOfRow(places, r, ents), r.productId);
        default:
          return [""];
      }
    },
    [facts, ents, feeOf, effective, onTop, hubOfShipto, log.marketVia, places, freightStore] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const sortValue = (r: ConfigRow, key: SKey) =>
    key === "base"
      ? contractOf(r)?.price ?? (isVendorRate(r) ? -1 : r.base)
      : key === "fee"
        ? (r.configured ? (passes(r, "fee") ? 0 : feeOf(r).perGal) : -1)
        : key === "margin"
          ? (r.configured ? (isVendorRate(r) ? marginRange(r).min : (marginRate(r.margin, onContract(r), ents) ?? NONE)) : NONE)
          : key === "effective"
            ? (r.configured || contractOf(r) ? (isVendorRate(r) && !contractOf(r) ? effective(r) - r.base : effective(r)) : -1)
            : key === "lastDelivery"
              ? facts.get(r.id)!.lastDelivery ?? 0
              : undefined;

  const values: Record<string, (r: ConfigRow) => string[]> = {
    customer: (r) => [customerOf(r.customerId).name],
    channel: (r) => [CHANNEL_LABEL[channelOf(r)]],
    shipto: (r) => [shiptoOf(r.shiptoId).name],
    product: (r) => [productOf(r.productId).name],
    category: (r) => [facts.get(r.id)!.category],
    rateType: (r) => (r.configured ? [readSetting(r, "rateType", ents).text] : []),
    market: (r) => (r.configured || r.market ? [readSetting(r, "market", ents).text] : []),
    margin: (r) => (!r.configured ? [] : isVendorRate(r) ? vendorMarginTexts(r) : [marginStateOf(r, ents) === "notSet" ? NO_MARGIN : marginText(r.margin)]),
    fee: (r) => r.configured && passes(r, "fee") ? [PASS_LABEL] : rowFees(feeRow(r)).filter((x) => x.state === "applied").map((x) => x.fee.name),
    tax: (r) => r.configured && passes(r, "tax") ? [PASS_LABEL] : readSetting(r, "tax", ents).ids.map((id) => ents.get(id)?.name ?? ""),
    hub: (r) => [hubOfShipto(r.shiptoId)],
    freight: (r) => r.configured && passes(r, "freight") ? [PASS_LABEL] : [freightCellText(placeOfRow(places, r, ents), r.productId)[0]],
    state: (r) => [facts.get(r.id)!.state],
    county: (r) => [facts.get(r.id)!.county],
    applied: (r) => [appliedOf(r)],
    marketVia: (r) => (log.marketVia[r.id] ? [VIA_FACET[log.marketVia[r.id].by]] : []),
  };
  const groupDims: GroupDim<ConfigRow>[] = [
    { key: "customer", label: "Customer", hides: "customer", valuesOf: values.customer },
    { key: "shipto", label: "Ship-to", hides: "shipto", valuesOf: values.shipto },
    { key: "product", label: "Product", hides: "product", valuesOf: values.product },
    { key: "category", label: "Category", hides: "category", valuesOf: values.category },
    { key: "market", label: "Market", hides: "market", valuesOf: (r) => (r.configured || r.market ? values.market(r) : [UNCONFIGURED]) },
    { key: "rateType", label: "Rate type", hides: "rateType", valuesOf: (r) => (r.configured ? values.rateType(r) : [UNCONFIGURED]) },
    { key: "state", label: "State", hides: "state", valuesOf: values.state },
    { key: "applied", label: "Applied pricing", hides: "applied", valuesOf: values.applied },
    { key: "channel", label: "Channel", hides: "channel", valuesOf: values.channel },
  ];

  const renderCell = (r: ConfigRow, key: SKey) => {
    const l = lines(r, key);
    /* PASSED THROUGH (Yash, 2026-12-22) — the vendor's figure and the markup;
       no fees, taxes or freight
       of ours to open. */
    if ((key === "fee" || key === "tax" || key === "freight") && r.configured && passes(r, key)) return <span className="block truncate">{l[0]}</span>;
    if (key === "fee" && r.configured) {
      const c = feeOf(r);
      return <FeeCellButton perGal={c.perGal} count={c.count} groups={c.groups} label={`${productOf(r.productId).name} at ${shiptoOf(r.shiptoId).name}`} onOpen={() => setFeeTarget({ kind: "row", rowId: fpIdOf(r.id) })} />;
    }
    if (key === "channel") return <Pill>{l[0]}</Pill>;
    if (key === "margin" && r.configured) {
      if (isVendorRate(r) && marginRowCount(r) > 1) return <VendorMarginCell row={r} title={l[0]} count={l[1]} />;
      const b = onContract(r);
      const now = marginRate(r.margin, b, ents) ?? 0;
      return (
        <MarginListCell
          lines={l}
          value={r.margin}
          perProduct={isVendorRate(r)}
          label={`${productOf(r.productId).name} at ${shiptoOf(r.shiptoId).name}`}
          locked={!!bulkLock || !!jobFor(r.customerId, log)}
          priceOf={(v) => (isVendorRate(r) ? onTop({ ...r, margin: v }) : perGal(effective(r) - now + (marginRate(v, b, ents) ?? 0)))}
          onSave={(v) => saveMargin({ row: r }, v)}
        />
      );
    }
    if (key === "freight")
      return (
        <ShiptoFreightCell
          productId={r.productId}
          place={placeOfRow(places, r, ents)}
          onOpen={() => {
            setPricing({ kind: "row", rowId: r.id, shiptoId: r.shiptoId });
            /* LANDS ON THE FORM'S FREIGHT SECTION. */
            let n = 0;
            const go = () => {
              const el = document.getElementById("pricing-freight");
              if (el && n > 3) return el.scrollIntoView({ block: "start", behavior: "smooth" });
              if (n++ < 20) window.setTimeout(go, 120);
            };
            go();
          }}
        />
      );
    const set = LIST_SETTING[key];
    if (set && r.configured) return <ListValueCell row={r} setting={set} title={l[0]} count={l[1]} />;
    switch (key) {
      case "shipto":
      case "fee":
      case "tax":
      case "adders":
        return l.length > 1 ? <TwoLineCell title={l[0]} description={l[1]} /> : <span className="text-muted-foreground">—</span>;
      case "product":
        return <TwoLineCell title={l[0]} description={l[1]} />;
      case "market":
        return l.length > 1 ? <TwoLineCell title={l[0]} description={l[1]} /> : l[0] === "—" ? <span className="text-muted-foreground">—</span> : l[0];
      case "applied":
        return (
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            {l[0] === CONTRACT_APPLIED ? <Pill kind="info">{l[0]}</Pill> : r.configured ? <Pill>{l[0]}</Pill> : <Pill kind="caution">{l[0]}</Pill>}
            {l[1] && <span className="truncate text-xs text-muted-foreground">{l[1]}</span>}
          </span>
        );
      default:
        return l[0] === "—" ? <span className="text-muted-foreground">—</span> : l[0];
    }
  };

  const targetOf = (r: ConfigRow) => ({ kind: "row" as const, rowId: r.id, shiptoId: r.shiptoId, channel: r.channel });
  const open = (r: ConfigRow) => setPricing(targetOf(r));
  const unconfigured = rows.filter((r) => appliedOf(r) === UNCONFIGURED).length;
  const noMargin = rows.filter((r) => values.margin(r).includes(NO_MARGIN)).length;

  return (
    <>
      <ConfigList<ConfigRow, SKey>
        storageKey="pricing-config-shipto"
        views={CHANNEL_VIEWS}
        rows={rows}
        rowId={(r) => r.id}
        columns={SHIPTO_COLUMNS}
        lines={lines}
        sortValue={sortValue}
        renderCell={renderCell}
        pillColumns={["applied", "channel"]}
        facets={[
          { key: "customer", label: "Customer", searchable: true },
          { key: "shipto", label: "Ship-to", searchable: true },
          { key: "channel", label: "Channel", order: [CHANNEL_LABEL.first, CHANNEL_LABEL["3pl"]] },
          { key: "product", label: "Product", searchable: true },
          { key: "applied", label: "Applied pricing", order: [CONTRACT_APPLIED, "Ship-to", "Customer", "Hub", UNCONFIGURED] },
          { key: "category", label: "Category" },
          { key: "rateType", label: "Rate type" },
          { key: "market", label: "Market", searchable: true },
          { key: "marketVia", label: "Market source", order: [VIA_FACET.system, VIA_FACET.manual] },
          { key: "margin", label: "Margin", searchable: true },
          { key: "fee", label: "Fee", searchable: true },
          { key: "freight", label: "Freight", searchable: true },
          { key: "tax", label: "Tax" },
          { key: "hub", label: "Hub" },
          { key: "state", label: "State" },
          { key: "county", label: "County", searchable: true },
        ]}
        values={values}
        groupDims={groupDims}
        noun="prices"
        one="price"
        searchPlaceholder="Search ship-tos, customers, products…"
        unconfigured={{ count: unconfigured, title: `${plural(unconfigured, "price")} not configured yet`, facet: `applied:${UNCONFIGURED}` }}
        leadAlerts={[
          ...bulkRunAlert(bulkLock),
          ...jobAlerts(log.jobs),
          ...offMarkets.map(([name, n]) => ({
            id: `market-off-${name}`,
            status: "caution" as const,
            tag: "Deactivated market",
            title: `${plural(n, "ship-to price")} on ${name}`,
            count: n,
            facet: `market:${name}`,
          })),
          /* A PRICE WITH NO MARGIN IS FLAGGED, configured otherwise or not (PRI-265). */
          ...(noMargin
            ? [{ id: "no-margin", status: "caution" as const, tag: "Margin missing", title: `${plural(noMargin, "ship-to price")} without a margin`, count: noMargin, facet: `margin:${NO_MARGIN}` }]
            : []),
        ]}
        cta={{ label: "Add ship-to", onCreate: () => (bulkLock ? toast.warning(lockMessage(bulkLock.name)) : setAdding(true)) }}
        configured={(r) => r.configured}
        nameOf={(r) => `${productOf(r.productId).name} at ${shiptoOf(r.shiptoId).name}`}
        onOpen={open}
        onHistory={(r) => setHistory(targetOf(r))}
        menuExtra={(r) =>
          r.channel === "3pl" ? (
            r.applied === "shipto" && r.configured && customerRecordFor(log.tplRows, log.customerOwn, r) ? (
              <DropdownMenuItem onSelect={() => setResetting(r)}>
                <RotateCcw />
                Reset to customer pricing
              </DropdownMenuItem>
            ) : null
          ) : modeOf(r.customerId, log) === "nearest" ? (
            r.configured && log.marketVia[r.id]?.by !== "system" ? (
              <DropdownMenuItem onSelect={() => setDefaulting(r)}>
                <RotateCcw />
                Reset to default
              </DropdownMenuItem>
            ) : null
          ) : r.applied === "shipto" && customerRecordFor(log.rows, log.customerOwn, r) ? (
            <DropdownMenuItem onSelect={() => setResetting(r)}>
              <RotateCcw />
              Reset to customer pricing
            </DropdownMenuItem>
          ) : null
        }
        exportSummary={(rows) => ({
          tilesTitle: "Overview",
          tiles: [
            { label: "Ship-tos", value: uniq(rows.map((r) => r.shiptoId)).length.toLocaleString(), icon: TERM_ICONS.shipTos },
            { label: "Customers", value: uniq(rows.map((r) => r.customerId)).length.toLocaleString(), icon: TERM_ICONS.customers },
          ],
        })}
      />
      {sheets}
      <FeeApplicationSheet target={feeTarget} onClose={() => setFeeTarget(null)} />
      <AddShiptoSheet open={adding} onClose={() => setAdding(false)} onAdded={(rowId) => setPricing({ kind: "row", rowId, shiptoId: rowId.split("~")[0] })} />
      <AlertDialog open={!!defaulting} onOpenChange={(o) => !o && setDefaulting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset to default?</AlertDialogTitle>
            <AlertDialogDescription>
              {defaulting &&
                `${productOf(defaulting.productId).name} at ${shiptoOf(defaulting.shiptoId).name} takes ${possessive(customerOf(defaulting.customerId).name)} pricing again, with the nearest market. Its own changes are replaced. The reset is logged as a new change.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep as it is</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!defaulting) return;
                if (bulkLock) return void toast.warning(lockMessage(bulkLock.name));
                if (jobFor(defaulting.customerId, log)) return void toast.warning(jobMessage(defaulting.customerId));
                const id = resetToDefault(defaulting.id);
                toast.success(`Reset to default${id ? ` · ${id}` : ""}`);
                setDefaulting(null);
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!resetting} onOpenChange={(o) => !o && setResetting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset to customer pricing?</AlertDialogTitle>
            <AlertDialogDescription>
              {resetting &&
                `${productOf(resetting.productId).name} at ${shiptoOf(resetting.shiptoId).name} takes ${possessive(customerOf(resetting.customerId).name)} pricing again. Its own pricing is replaced. The reset is logged as a new change.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep ship-to pricing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!resetting) return;
                /* ONE BULK RUN AT A TIME HOLDS CONFIGURATION (Yash, 2026-11-26). */
                if (bulkLock) return void toast.warning(lockMessage(bulkLock.name));
                if (jobFor(resetting.customerId, log)) return void toast.warning(jobMessage(resetting.customerId));
                const id = resetToCustomer(resetting.id);
                toast.success(`Reset to customer pricing${id ? ` · ${id}` : ""}`);
                setResetting(null);
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ----------------------------------------------------------------- customer --

type CKey = "customer" | "channel" | "shiptos" | "freight" | "rateType" | "market" | "margin" | "tax" | "fee" | "discount" | "adders" | "status" | "actions";

const CUSTOMER_COLUMNS: ListColumn<CKey>[] = [
  { key: "customer", label: "Customer", width: 220, sortable: true, grow: 0 },
  { key: "channel", label: "Channel", width: 120, sortable: true, grow: 0 },
  { key: "shiptos", label: "Ship-tos", width: 120, sortable: true },
  { key: "fee", label: "Fee", width: 180, sortable: true },
  /* FREIGHT (z97h2mpt6j) — the count; it opens each freight's ship-tos. */
  { key: "freight", label: "Freight", width: 130, sortable: true },
  { key: "rateType", label: "Rate type", width: 150, sortable: true },
  { key: "market", label: "Market", width: 140, sortable: true },
  { key: "margin", label: "Margin", width: 200, sortable: true },
  { key: "tax", label: "Tax", width: 200, sortable: true },
  { key: "adders", label: "Adders", width: 140, sortable: true },
  { key: "actions", label: "", width: 44, grow: 0 },
];
const CONFIGURED = "Configured";
/** A customer's record on one channel. */
type CustRow = CustomerPricing & { channel: Channel };
const custKey = (c: CustRow) => (c.channel === "3pl" ? `${c.customerId}~3pl` : c.customerId);

export function CustomerPricingScreen() {
  const log = useChangeLog();
  const ents = log.entityMap;
  const { setPricing, setHistory, sheets } = useSheets();
  const rows = React.useMemo((): CustRow[] => {
    const fp = customerPricing(log.rows, ownFor(log.customerOwn, "first")).map((c) => ({ ...c, channel: "first" as const }));
    const tpl = customerPricing(log.tplRows, ownFor(log.customerOwn, "3pl")).map((c) => ({ ...c, channel: "3pl" as const }));
    /* EMPTY LAST (Yash, 2026-12-16) — a customer with no ship-to here and no
       pricing of its own sits after the ones with something to show. */
    const has = new Set([...log.rows, ...log.tplRows].map((r) => r.customerId));
    const last = <C extends CustRow>(list: C[]) => [...list.filter((c) => has.has(c.customerId) || c.record), ...list.filter((c) => !has.has(c.customerId) && !c.record)];
    return last(fp).flatMap((c) => [c, tpl.find((t) => t.customerId === c.customerId)!].filter(Boolean));
  }, [log.rows, log.tplRows, log.customerOwn]);
  const rowById = React.useMemo(() => new Map([...log.rows, ...log.tplRows].map((r) => [r.id, r])), [log.rows, log.tplRows]);
  /* PRICED FROM HUBS (Yash, 2026-12-29) — the margin of each hub its
     ship-tos sit under, in place of the customer's own. */
  const hubMargins = (c: CustRow) => {
    const src = c.record ? log.marginSource[ownKeyOf(c.customerId, c.channel)] : undefined;
    if (src?.from !== "hub") return null;
    const under = uniq(c.rowIds.map((id) => hub(rowById.get(id)!.shiptoId)));
    const at = under.length ? under : Object.keys(src.hubs).filter((h) => src.hubs[h]);
    const list = at.sort().map((who) => ({ who, margin: src.hubs[who] ?? "", value: marginText(src.hubs[who] ?? "", ents) }));
    const texts = uniq(list.map((x) => x.value));
    const set = list.filter((x) => x.margin);
    const rates = set.map((x) => (percentOf(x.margin) === null ? marginRate(x.margin, { base: 0 }, ents) : null));
    const nums = rates.filter((n): n is number => n !== null);
    const title = !set.length ? marginText("") : texts.length === 1 && nums.length !== rates.length ? texts[0] : nums.length === rates.length ? rangeText(Math.min(...nums), Math.max(...nums)) : "Varies by hub";
    return { list, texts, title, min: nums.length ? Math.min(...nums) : NONE };
  };
  const statusOf = (c: CustomerPricing) => (c.record ? CONFIGURED : UNCONFIGURED);
  const feeStore = useFees();
  const bulkLock = useBulkLock();
  const hub = useHubMap(log.rows, ents);
  const [feeTarget, setFeeTarget] = React.useState<FeeTarget | null>(null);
  const places = usePlaces();
  const freightStore = useFreight();
  const custFreight = React.useMemo(() => {
    const m = new Map<string, CustomerFreight[]>();
    return (id: string) => m.get(id) ?? (m.set(id, customerFreights(id, places)), m.get(id)!);
  }, [places, freightStore]); // eslint-disable-line react-hooks/exhaustive-deps
  /* A customer's fees: those reaching prices that follow it, less its removals. */
  const custFees = React.useCallback(
    (customerId: string) => {
      const all = feesOnCustomer(customerId, log.rows, (r) => hub(r.shiptoId), feeStore);
      const on = all.filter((x) => x.state === "applied");
      return { perGal: on.filter((x) => isCharged(x.fee)).reduce((t, x) => t + perGallon(x.fee), 0), count: on.length, groups: feeGroupText(all) };
    },
    [log.rows, hub, feeStore]
  );

  const lines = React.useCallback(
    (c: CustRow, key: CKey): string[] => {
      const r = c.record;
      switch (key) {
        case "customer":
          /* NO CUSTOMER ID (Yash, 2026-11-18). */
          return [customerOf(c.customerId).name];
        case "channel":
          return [CHANNEL_LABEL[c.channel]];
        case "shiptos":
          return [c.shiptos ? plural(c.shiptos, "ship-to") : "None inherit"];
        case "status":
          return [statusOf(c)];
        case "freight": {
          if (r && passes(r, "freight")) return [passText(r.passThrough!.freight)];
          const n = custFreight(c.customerId).length;
          return [n ? plural(n, "freight") : "None"];
        }
        case "market":
          /* NEAREST MARKET IS THE CUSTOMER'S MARKET CHOICE (Yash, 2026-12-02). */
          if (c.channel === "first" && modeOf(c.customerId, log) !== "customer") return [MODE_LABEL[modeOf(c.customerId, log)]];
          return [r ? readSetting(r, key, ents).text : "—"];
        case "rateType":
          return [r ? readSetting(r, key, ents).text : "—"];
        case "discount":
          return [r && r.discount ? perGal(r.discount) : "—"];
        case "fee": {
          if (!r) return ["—"];
          if (passes(r, "fee")) return [passText(r.passThrough!.fee)];
          const x = custFees(c.customerId);
          return [perGal(x.perGal), x.groups];
        }
        case "margin": {
          if (!r) return ["—"];
          const h = hubMargins(c);
          if (h) return h.list.length ? [h.title, plural(h.list.length, "hub")] : [h.title];
          if (isVendorRate(r) && marginRowCount(r) > 1) return [onVendorText(r), plural(marginRowCount(r), "margin")];
          /* THE CUSTOMER'S OWN — set here, not inherited; a % has no one price. */
          return isTemplate(r.margin) || !isPercentMargin(r.margin) ? marginLines({ ...r, applied: "shipto" }, ents) : [marginText(r.margin)];
        }
        case "tax": {
          if (!r) return ["—"];
          if (passes(r, "tax")) return [passText(r.passThrough!.tax)];
          const x = listCell(r, "tax", ents, "tax", "taxes");
          return [x.values, x.count];
        }
        case "adders": {
          if (!r) return ["—"];
          const x = listCell(r, "adder", ents, "adder", "adders");
          return [centsOf(x.value), x.count];
        }
        default:
          return [""];
      }
    },
    [ents, custFees, custFreight, log.shiptoMode, log.marginSource, rowById, hub] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const values: Record<string, (c: CustRow) => string[]> = {
    customer: (c) => [customerOf(c.customerId).name],
    channel: (c) => [CHANNEL_LABEL[c.channel]],
    rateType: (c) => (c.record ? [readSetting(c.record, "rateType", ents).text] : []),
    market: (c) => (c.channel === "first" && modeOf(c.customerId, log) !== "customer" ? [MODE_LABEL[modeOf(c.customerId, log)]] : c.record ? [readSetting(c.record, "market", ents).text] : []),
    margin: (c) => (!c.record ? [] : hubMargins(c) ? hubMargins(c)!.texts : isVendorRate(c.record) ? vendorMarginTexts(c.record) : [marginText(c.record.margin)]),
    status: (c) => [statusOf(c)],
  };
  const renderCell = (c: CustRow, key: CKey) => {
    const l = lines(c, key);
    if (key === "channel") return <Pill>{l[0]}</Pill>;
    if (key === "margin" && c.record) {
      const h = hubMargins(c);
      if (h) return h.list.length ? <MarginsCell card="Margin by hub" lines={h.list} title={l[0]} count={l[1]} /> : <span className="text-muted-foreground">{l[0]}</span>;
      if (isVendorRate(c.record) && marginRowCount(c.record) > 1) return <VendorMarginCell row={c.record} title={l[0]} count={l[1]} />;
      return (
        <MarginListCell
          lines={l}
          value={c.record.margin}
          perProduct={isVendorRate(c.record)}
          label={customerOf(c.customerId).name}
          locked={!!bulkLock || !!jobFor(c.customerId, log)}
          onSave={(v) => saveMargin({ customerId: c.customerId, channel: c.channel, rowIds: c.rowIds }, v)}
        />
      );
    }
    if ((key === "fee" || key === "tax" || key === "freight") && c.record && passes(c.record, key)) return <span className="block truncate">{l[0]}</span>;
    if (key === "fee" && c.record) {
      const x = custFees(c.customerId);
      return <FeeCellButton perGal={x.perGal} count={x.count} groups={x.groups} label={customerOf(c.customerId).name} onOpen={() => setFeeTarget({ kind: "customer", customerId: c.customerId })} />;
    }
    const set = LIST_SETTING[key];
    if (set && c.record) return <ListValueCell row={c.record} setting={set} title={l[0]} count={l[1]} />;
    switch (key) {
      case "customer":
        return <span className="block min-w-0 truncate">{l[0]}</span>;
      case "freight":
        return <CustomerFreightCell list={custFreight(c.customerId)} label={customerOf(c.customerId).name} />;
      case "fee":
      case "tax":
      case "adders":
        return l.length > 1 ? <TwoLineCell title={l[0]} description={l[1]} /> : <span className="text-muted-foreground">—</span>;
      case "status":
        return c.record ? <Pill>{l[0]}</Pill> : <Pill kind="caution">{l[0]}</Pill>;
      case "shiptos":
        return c.shiptos ? (
          <ShiptoCount
            inCell
            shiptoIds={uniq(c.rowIds.map((id) => rowById.get(id)!.shiptoId))}
            rowIds={c.rowIds}
            title={`${customerOf(c.customerId).name} ship-tos${c.channel === "3pl" ? " · 3PL" : ""}`}
            subtitle="Ship-tos that inherit this customer's pricing"
          />
        ) : (
          <span className="text-muted-foreground">{l[0]}</span>
        );
      default:
        return l[0] === "—" ? <span className="text-muted-foreground">—</span> : l[0];
    }
  };
  const unconfigured = rows.filter((c) => !c.record).length;
  const targetOf = (c: CustRow) => ({ kind: "customer" as const, customerId: c.customerId, channel: c.channel === "3pl" ? ("3pl" as const) : undefined });

  return (
    <>
      <ConfigList<CustRow, CKey>
        storageKey="pricing-config-customer"
        views={CHANNEL_VIEWS}
        rows={rows}
        rowId={custKey}
        columns={CUSTOMER_COLUMNS}
        lines={lines}
        sortValue={(c, key) => (key === "shiptos" ? c.shiptos : key === "discount" ? c.record?.discount ?? -1 : key === "margin" ? (hubMargins(c) ? hubMargins(c)!.min : c.record ? (isVendorRate(c.record) ? marginRange(c.record).min : (marginRate(c.record.margin, c.record, ents) ?? NONE)) : NONE) : undefined)}
        renderCell={renderCell}
        pillColumns={["status", "channel"]}
        facets={[
          { key: "customer", label: "Customer", searchable: true },
          { key: "channel", label: "Channel", order: [CHANNEL_LABEL.first, CHANNEL_LABEL["3pl"]] },
          { key: "status", label: "Pricing status", order: [CONFIGURED, UNCONFIGURED] },
          { key: "rateType", label: "Rate type" },
          { key: "market", label: "Market", searchable: true },
          { key: "margin", label: "Margin", searchable: true },
        ]}
        values={values}
        groupDims={[
          { key: "channel", label: "Channel", hides: "channel", valuesOf: values.channel },
          { key: "status", label: "Pricing status", hides: "status", valuesOf: values.status },
          { key: "rateType", label: "Rate type", hides: "rateType", valuesOf: (c) => (c.record ? values.rateType(c) : [UNCONFIGURED]) },
          { key: "market", label: "Market", hides: "market", valuesOf: (c) => (c.record ? values.market(c) : [UNCONFIGURED]) },
        ]}
        noun="customers"
        one="customer"
        searchPlaceholder="Search customers…"
        unconfigured={{ count: unconfigured, title: `${plural(unconfigured, "customer")} without customer pricing`, facet: `status:${UNCONFIGURED}` }}
        leadAlerts={[...bulkRunAlert(bulkLock), ...jobAlerts(log.jobs)]}
        configured={(c) => !!c.record}
        nameOf={(c) => customerOf(c.customerId).name}
        onOpen={(c) => setPricing(targetOf(c))}
        onHistory={(c) => setHistory(targetOf(c))}
        exportSummary={(list) => ({
          tilesTitle: "Overview",
          tiles: [
            { label: "Customers", value: list.length.toLocaleString(), icon: TERM_ICONS.customers },
            { label: "Ship-tos", value: list.reduce((n, c) => n + c.shiptos, 0).toLocaleString(), icon: TERM_ICONS.shipTos },
          ],
        })}
      />
      {sheets}
      <FeeApplicationSheet target={feeTarget} onClose={() => setFeeTarget(null)} />
    </>
  );
}

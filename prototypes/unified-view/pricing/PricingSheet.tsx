import * as React from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { FreightSection } from "./ShiptoFreight";
import { placeOfRow, usePlaces } from "./FreightSetup";
import { useFreight } from "./freight";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Pill } from "@/components/ui/pill";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { PocCard } from "../PocDetails";
import { CELL, DraftStatusChip, RecordSheet, useDraftSaveState } from "../RecordSheet";
import { ActivityCard, RailRow, SheetRail, SummaryCard, type TimelineEntry } from "../SheetCards";
import { TableRowRemove } from "@/components/form-layout/table-cells";
import { TokenMultiSelect } from "../TokenMultiSelect";
import {
  SETTING_LABEL,
  changeSummary,
  customerOf,
  marginOf,
  marginRate,
  marginSaid,
  marginText,
  NO_MARGIN,
  isTemplate,
  templateRateOf,
  plural,
  productOf,
  readSetting,
  shiptoOf,
  uniq,
  type ChangeRecord,
  type ConfigRow,
  type Edit,
  type Setting,
} from "./changeLog";
import { useTaxes } from "./taxes";
import { ApplicableTaxesSection } from "./TaxExemptions";
import { inTenant } from "./tenant";
import { VENDOR_BASE, VENDOR_RATE_ID, defaultVendors, fpIdOf, marginRowCount, onVendorText, ownFor, ownKeyOf, percentOf } from "./vendorPricing";
import { VENDORS } from "./vendors";
import { NOW, type PassKind, type PassThrough, type VendorMarginRow } from "./changeLog";
import { HangingAdd } from "../HangingAdd";
import { NO_PASS, PassThroughSection, passNote, passText } from "./PassThrough";
import { BreakdownPopover } from "../BreakdownCard";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { addEntity, logSnapshot, configureTplShiptos, configureShiptos, metaOf, existingOff, jobFor, MARGIN_FROM_LABEL, jobMessage, modeOf, nearestFrom, saveDraftMarket, saveMarginSource, multiFeeRows, saveMultiFee, type MultiFeeTarget, type MarginFrom, type MarginSource, shiptoPoint, savePricing, setShiptoMode, useChangeLog } from "./changeLogStore";
import { MarginCellInput, MarginInput } from "./MarginInput";
import { PendingStrip, attend } from "../PendingStrip";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lockMessage, useBulkLock } from "./bulkRules";
import { BannerInline } from "@/components/ui/banner";
import { CATEGORIES } from "./seed";
import { HUBS } from "./pricingConfig";
import { contractPricing, fmtDay, useContracts } from "./contracts";
import { go } from "./ContractScreens";
import { APPLIED_LABEL, UNCONFIGURED, customerPricing, historyOf, perGal, type PricingTarget } from "./pricingConfig";
import { FeeGroups, useFeeLines } from "./FeeApplication";
import { useFees } from "./fees";
import { ASSUMED_GALLONS, galOf, loadCosts, loadFees, loadMiles, type Basis } from "./noticeQuantity";
import { MultiFeeSection } from "./MultiFeeSection";
import { NO_MULTI, multiNote, type MultiFee } from "./multiFee";
import { miles } from "./nearestMarket";

/*
  A SHIP-TO'S OR A CUSTOMER'S PRICING, ON THE RECORD SHEET (Yash, 2026-11-17)
  — v2's Edit / Configure pricing form (Details: rate type and market; then
  adders, margin, tax and fee as chips), on the shared sheet. It autosaves
  (Unified View interactions §1): no Save, no Cancel. Every save of one open
  sheet is ONE change in the Change log, rewritten as the sheet changes.

  AN UNCONFIGURED RECORD is a draft until it is configured: its picks are
  kept, and the footer's act — Configure pricing — sets it up and writes
  the "Configured" change. A configured record has no next act, so no footer.

  SAVE AS DRAFT AND UPDATE CONFIGURATION (Yash, 2026-12-03) — an
  unconfigured customer's footer has Save as Draft (outline, UX-75) beside
  Configure pricing: it writes the market setting to the unconfigured
  ship-tos, nothing else. A configured customer's market waits for Update
  configuration, and reaches new and unconfigured ship-tos only. While the
  update runs, the button that started it says so ("Configuring…").

  The right column: what the price is made of, and the record's activity.
  The history icon opens the full log for the ship-to or customer.
*/

/* The production form's order (dev site, 2026-11-17): Details, then margin,
   tax and fee, then adders. */
type ListSetting = "fee" | "tax" | "adder";
const LISTS: { setting: ListSetting; title: string; add: string; search: string }[] = [
  { setting: "tax", title: "Tax", add: "Add taxes", search: "Search taxes…" },
  { setting: "fee", title: "Fee", add: "Add fees", search: "Search fees…" },
  { setting: "adder", title: "Adders", add: "Add adders", search: "Search adders…" },
];

/* A customer's margin comes from one of three places; only Customer pricing
   sets it here. FEES LEFT THIS CHOICE (Yash, 2026-11-24): a fee reaches its
   customers, hubs and ship-tos by its own scope (Pricing setup › Fee); this
   sheet only removes one or puts it back. */
const SOURCES = Object.entries(MARGIN_FROM_LABEL) as [MarginFrom, string][];
const SETTINGS: Setting[] = ["rateType", "market", "adder", "margin", "tax", "fee"];
/* NEAREST MARKET IS THE FIRST MARKET (Yash, 2026-12-03) — with the tenant
   setting on, a customer's Market list always opens on it; any other market
   is one market every ship-to inherits. */
const NEAREST = "Nearest market";

type Draft = Record<Setting, string[]>;
const emptyDraft = (): Draft => ({ rateType: [], market: [], adder: [], margin: [], tax: [], fee: [] });

/* An unconfigured record's picks, kept when its sheet closes (the prototype
   has no server). */
const DRAFTS = new Map<string, Draft>();
/** An unconfigured customer's Nearest market pick, kept the same way. */
const NEAREST_DRAFTS = new Set<string>();
const keyOf = (t: PricingTarget) => (t.kind === "row" ? t.rowId : `customer:${t.customerId}${t.channel === "3pl" ? ":3pl" : ""}`);
/** Vendor-specific margin rows kept with an unconfigured record's draft. */
const VENDOR_DRAFTS = new Map<string, VendorMarginRow[]>();
/** Pass-through kept with an unconfigured record's draft. */
const PASS_DRAFTS = new Map<string, PassThrough>();
const sameRows = (a: VendorMarginRow[] | undefined, b: VendorMarginRow[] | undefined) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

function withDraft(r: ConfigRow, d: Draft, vendorMargins?: VendorMarginRow[], passThrough?: PassThrough): ConfigRow {
  return {
    ...r,
    vendorMargins: d.rateType[0] === VENDOR_RATE_ID ? vendorMargins ?? r.vendorMargins : undefined,
    passThrough: passThrough ?? r.passThrough,
    rateType: d.rateType[0] ?? "",
    market: d.market[0] ?? "",
    margin: d.margin.length && d.margin[0].trim() ? marginOf(d.margin[0]) : "",
    fees: d.fee,
    taxes: d.tax,
    adders: d.adder,
  };
}

/** A change, as the record's History card says it. */
const entryOf = (c: ChangeRecord, ents: Parameters<typeof changeSummary>[1]): TimelineEntry => ({
  at: new Date(c.effectiveAt).toISOString(),
  by: c.by,
  changes: [changeSummary(c, ents)],
});

export function PricingSheet({
  target,
  onClose,
  onHistory,
}: {
  target: PricingTarget | null;
  onClose: () => void;
  /** Opens the full log for this record. */
  onHistory: (t: PricingTarget) => void;
}) {
  if (!target) return null;
  return <PricingSheetBody key={keyOf(target)} target={target} onClose={onClose} onHistory={onHistory} />;
}

function PricingSheetBody({
  target,
  onClose,
  onHistory,
}: {
  target: PricingTarget;
  onClose: () => void;
  onHistory: (t: PricingTarget) => void;
}) {
  const log0 = useChangeLog();
  /* A 3PL RECORD (Vendor pricing, 2026-12-16) — the same form, over the 3PL
     records; `log.rows` here is the channel's. */
  const tpl = target.channel === "3pl";
  const log = React.useMemo(() => (tpl ? { ...log0, rows: log0.tplRows } : log0), [tpl, log0]);
  const chOwn = React.useMemo(() => ownFor(log.customerOwn, tpl ? "3pl" : "first"), [log.customerOwn, tpl]);
  const { locationTaxOn } = log;
  const taxStore = useTaxes();
  const ents = log.entityMap;
  const isRow = target.kind === "row";
  /* A BULK RULE IN PROGRESS HOLDS CONFIGURATION (Yash, 2026-11-26) — the
     form reads, nothing changes until the run ends. */
  const bulk = useBulkLock();
  /* MARKETS BEING UPDATED HOLD THE CUSTOMER (Yash, 2026-12-03) — its sheet
     and its ship-tos' read, as under a bulk run. */
  const ownerId = target.kind === "row" ? log.rows.find((r) => r.id === target.rowId)?.customerId : target.customerId;
  const job = jobFor(ownerId, log);
  const lockText = bulk ? lockMessage(bulk.name) : job && ownerId ? jobMessage(ownerId) : null;
  const lock = !!lockText;

  /* WHAT THE SHEET FOUND — read once per open; the sheet's own saves must
     not rebuild the form (interactions §1). */
  const readFound = () => {
    if (target.kind === "row") {
      const row = log.rows.find((r) => r.id === target.rowId)!;
      return { record: row, baseline: [row], configured: row.configured, own: null as ConfigRow | null, customerRows: [] as string[] };
    }
    const cp = customerPricing(log.rows, chOwn).find((c) => c.customerId === target.customerId)!;
    const inh = log.rows.filter((r) => cp.rowIds.includes(r.id));
    return { record: cp.record, baseline: inh, configured: !!cp.record, own: chOwn[target.customerId] ?? null, customerRows: cp.rowIds };
  };
  const [found, setFound] = React.useState(readFound);
  /* AFTER CONFIGURE PRICING the sheet stays and reads the configured record
     (Yash, 2026-12-03) — its update plays out on top, no close and reopen. */
  const [reread, setReread] = React.useState(false);
  /** The footer button whose update is running — its label says so. */
  const [busy, setBusy] = React.useState<"save" | "configure" | "update" | null>(null);
  /** A draft reset from what the store holds now is not an edit to save. */
  const skipSave = React.useRef(false);
  React.useEffect(() => {
    if (!reread) return;
    const f = readFound();
    setFound(f);
    if (f.configured && f.record) {
      const d = emptyDraft();
      for (const st of SETTINGS) d[st] = readSetting(f.record, st, ents).ids;
      skipSave.current = true;
      setDraft(d);
      vendorBefore.current = f.record.vendorMargins;
      passBefore.current = f.record.passThrough;
    }
    setReread(false);
  }, [reread, log]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = (s: Setting) => (found.record && found.configured ? readSetting(found.record, s, ents).ids : []);
  const [draft, setDraft] = React.useState<Draft>(() => {
    if (!found.configured) {
      /* A market the lookup already gave an unpriced ship-to shows in the form. */
      const d = DRAFTS.get(keyOf(target)) ?? emptyDraft();
      const m = target.kind === "row" ? log.rows.find((r) => r.id === target.rowId)?.market : "";
      return m && !d.market.length ? { ...d, market: [m] } : d;
    }
    const d = emptyDraft();
    for (const s of SETTINGS) d[s] = read(s);
    return d;
  });
  const [configured, setConfigured] = React.useState(found.configured);
  /* VENDOR-SPECIFIC MARGINS (Vendor pricing) — rows beside the draft's
     default margin; written with it. */
  const [vendorRows, setVendorRows] = React.useState<VendorMarginRow[]>(() =>
    found.configured ? (found.record?.vendorMargins ?? []) : (VENDOR_DRAFTS.get(keyOf(target)) ?? [])
  );
  const onVendor = draft.rateType[0] === VENDOR_RATE_ID;
  /** What the record's vendor rows were when the sheet opened. */
  const vendorBefore = React.useRef(found.configured ? found.record?.vendorMargins : undefined);
  /* PASS-THROUGH (3PL, any rate type) — the vendor's fees, taxes or freight, marked up,
     in place of the ones that apply here. */
  const [pass, setPass] = React.useState<PassThrough>(() =>
    found.configured ? (found.record?.passThrough ?? NO_PASS) : (PASS_DRAFTS.get(keyOf(target)) ?? NO_PASS)
  );
  const passBefore = React.useRef(found.configured ? found.record?.passThrough : undefined);
  const vendorArg = () => {
    const rows = onVendor ? vendorRows.filter((r) => r.vendors.length || r.margin).map((r) => ({ ...r, margin: r.margin && marginOf(r.margin) })) : undefined;
    const moved = !sameRows(rows, vendorBefore.current);
    const text = (r: VendorMarginRow) => `${r.vendors.join(", ") || "No vendor"}: ${marginSaid(r.margin)}`;
    const passThrough = tpl ? pass : undefined;
    const notes = [moved ? `Vendor margins · ${rows?.length ? rows.map(text).join(" · ") : "None"}` : null, tpl ? passNote(pass, passBefore.current) : null].filter(Boolean);
    return { rows, passThrough, note: notes.length ? notes.join(" · ") : null };
  };
  /* AN UNCONFIGURED CUSTOMER'S MARKET IS A PICK IN THE FORM (Yash,
     2026-12-03) — Nearest market or one market is written on Configure
     pricing, never on the pick. */
  const [draftNearest, setDraftNearestState] = React.useState(() => target.kind === "customer" && !tpl && (NEAREST_DRAFTS.has(keyOf(target)) || modeOf(target.customerId, log) === "nearest"));
  const setDraftNearest = (on: boolean) => {
    setDraftNearestState(on);
    if (on) NEAREST_DRAFTS.add(keyOf(target));
    else NEAREST_DRAFTS.delete(keyOf(target));
  };
  const changeId = React.useRef<string | null>(null);
  /* MARGIN SOURCE AND MARGINS BY HUB (Yash, 2026-12-22) — saved with the
     customer, on the same autosave; a close mid-word saves too. */
  const [margins, setMargins] = React.useState<MarginSource>(() => (target.kind === "customer" ? log0.marginSource[ownKeyOf(target.customerId, tpl ? "3pl" : "first")] : undefined) ?? { from: "customer", hubs: {} });
  const source = margins.from;
  const marginsBefore = React.useRef(margins);
  const marginsSaved = React.useRef(margins);
  const marginsChange = React.useRef<string | null>(null);
  const saveMargins = React.useRef(() => {});
  saveMargins.current = () => {
    if (lock || target.kind !== "customer" || margins === marginsSaved.current) return;
    marginsSaved.current = margins;
    marginsChange.current = saveMarginSource(target.customerId, tpl ? "3pl" : "first", marginsBefore.current, margins, marginsChange.current, configured);
    /* The form's own save starts from the records as this left them. */
    const now = logSnapshot();
    const at = new Map((tpl ? now.tplRows : now.rows).map((r) => [r.id, r]));
    const own = now.customerOwn[ownKeyOf(target.customerId, tpl ? "3pl" : "first")] ?? null;
    setFound((f) => ({ ...f, own, baseline: f.baseline.map((r) => ({ ...r, margin: at.get(r.id)?.margin ?? r.margin, vendorMargins: at.get(r.id)?.vendorMargins })) }));
  };
  React.useEffect(() => {
    const t = window.setTimeout(() => saveMargins.current(), 600);
    return () => window.clearTimeout(t);
  }, [margins]);
  React.useEffect(() => () => saveMargins.current(), []);
  /* MULTIPLE FEES ON ONE ORDER (Yash, 2026-12-24) — on the same autosave. A
     customer's reaches the prices that inherit it; a ship-to's covers all its
     products, and moves them to Ship-to pricing. First party only. */
  const multiTarget: MultiFeeTarget | null = tpl || !ownerId ? null : target.kind === "row" ? { kind: "shipto", customerId: ownerId, shiptoId: target.shiptoId } : { kind: "customer", customerId: ownerId };
  const [multiBase] = React.useState(() => (multiTarget ? multiFeeRows(multiTarget) : []));
  const [multi, setMulti] = React.useState<MultiFee>(() => found.record?.multiFee ?? NO_MULTI);
  const multiBefore = React.useRef(multi);
  const multiSaved = React.useRef(multi);
  const multiChange = React.useRef<string | null>(null);
  const feeStore = useFees();
  const saveMulti = React.useRef(() => {});
  saveMulti.current = () => {
    if (lock || !multiTarget || !configured || multi === multiSaved.current) return;
    multiSaved.current = multi;
    const note = multiNote(multiBefore.current, multi, (id) => feeStore.fees.find((f) => f.id === id)?.name ?? id);
    multiChange.current = saveMultiFee({ target: multiTarget, baseline: multiBase, after: multi, note, changeId: multiChange.current, moved: isRow && changeId.current ? [target.rowId] : [] });
    /* The form's own save starts from the record as this left it. */
    if (isRow) setFound((f) => ({ ...f, baseline: f.baseline.map((r) => ({ ...r, applied: note ? ("shipto" as const) : (multiBase.find((b) => b.id === r.id)?.applied ?? r.applied) })) }));
  };
  React.useEffect(() => {
    const t = window.setTimeout(() => saveMulti.current(), 600);
    return () => window.clearTimeout(t);
  }, [multi]);
  React.useEffect(() => () => saveMulti.current(), []);
  const saveState = useDraftSaveState(React.useMemo(() => ({ draft, margins, multi }), [draft, margins, multi]));

  const rowIds = isRow ? [target.rowId] : found.customerRows;
  const editsFor = React.useCallback(
    (d: Draft, configure: boolean): Edit[] => {
      const out: Edit[] = [];
      for (const s of SETTINGS) {
        /* PRICED FROM HUBS — the customer's own margin reaches no ship-to. */
        if (s === "margin" && !isRow && source === "hub") continue;
        const was = configure ? [] : read(s);
        const now = d[s];
        const added = now.filter((id) => !was.includes(id));
        const removed = was.filter((id) => !now.includes(id));
        if (!added.length && !removed.length) continue;
        /* A TYPED MARGIN IS ITS VALUE — "0.180" is the "0.18" it was. */
        if (s === "margin" && marginOf(was[0]) === marginOf(now[0])) continue;
        const base = { setting: s, rowIds, via: isRow ? undefined : ("customer" as const), configure: configure || undefined };
        if (s === "margin") out.push({ ...base, operation: "set", entityIds: [marginOf(now[0])].filter(Boolean) });
        else if (s === "rateType" || s === "market") out.push({ ...base, operation: "set", entityIds: now });
        else if (!removed.length) out.push({ ...base, operation: "add", entityIds: added });
        else if (!added.length) out.push({ ...base, operation: "remove", entityIds: removed });
        else out.push({ ...base, operation: "replace", entityIds: now });
      }
      return out;
    },
    [rowIds.join("|"), source] // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* THE AUTOSAVE — 600ms after a pick settles. A draft (unconfigured) is
     kept aside; a configured record writes its one change. */
  React.useEffect(() => {
    if (skipSave.current) return void (skipSave.current = false);
    const t = window.setTimeout(() => {
      if (lock) return;
      if (!configured) {
        DRAFTS.set(keyOf(target), draft);
        VENDOR_DRAFTS.set(keyOf(target), vendorRows);
        PASS_DRAFTS.set(keyOf(target), pass);
        return;
      }
      const own = !isRow && found.own;
      const vm = vendorArg();
      changeId.current = savePricing({
        changeId: changeId.current,
        baseline: found.baseline,
        edits: editsFor(draft, false),
        source: isRow ? "shiptoInline" : "customer",
        customer: own ? { id: (target as { customerId: string }).customerId, before: found.own, after: withDraft(found.own!, draft, vm.rows, vm.passThrough) } : undefined,
        channel: tpl ? "3pl" : undefined,
        vendorMargins: tpl ? vm : undefined,
      });
    }, 600);
    return () => window.clearTimeout(t);
  }, [draft, vendorRows, pass]); // eslint-disable-line react-hooks/exhaustive-deps

  /* THE RECORD AS IT STANDS NOW — for the summary. */
  const live = isRow ? log.rows.find((r) => r.id === target.rowId) : undefined;
  /* CONTRACT PRICING COMES FIRST (Yash, 2026-12-21) — a live contract that
     covers this ship-to's product sets its price: the rate type and market
     are locked here, the margin is not. First party and 3PL alike (2026-12-24). */
  useContracts();
  const byContract = live ? contractPricing(live.customerId, live.shiptoId, live.productId) : null;
  const missing = [
    /* A contract sets these two, so they are locked and not asked for. */
    !byContract && !draft.rateType.length && { key: "rateType", label: "Choose a rate type", target: "pricing-details" },
    !byContract && !draft.market.length && !(target.kind === "customer" && !tpl && (configured ? modeOf(target.customerId, log) === "nearest" : draftNearest)) && { key: "market", label: "Choose a market", target: "pricing-details" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const configure = () => {
    if (lockText) return void toast.warning(lockText);
    if (missing.length) return;
    saveMargins.current();
    const customerId = isRow ? undefined : (target as { customerId: string }).customerId;
    const sample = isRow ? found.record! : found.record ?? log.rows.find((r) => r.customerId === customerId)!;
    const vm = vendorArg();
    const id = savePricing({
      changeId: null,
      baseline: found.baseline,
      edits: editsFor(draft, true),
      source: isRow ? "shiptoInline" : "customer",
      configure: true,
      customer: customerId && !found.customerRows.length ? { id: customerId, before: null, after: { ...withDraft(sample, draft, vm.rows, vm.passThrough), configured: true, applied: "customer" } } : undefined,
      channel: tpl ? "3pl" : undefined,
      vendorMargins: tpl ? { rows: vm.rows, passThrough: vm.passThrough, note: null } : undefined,
    });
    /* A CUSTOMER'S PRICING REACHES ITS UNPRICED SHIP-TOS (Yash, 2026-12-02),
       as an update that plays out — on this press, never before (2026-12-03).
       A 3PL customer's reaches its 3PL ship-tos at once. */
    if (customerId) {
      if (tpl) configureTplShiptos(customerId);
      else configureShiptos(customerId, draftNearest);
    }
    vendorBefore.current = vm.rows;
    passBefore.current = vm.passThrough;
    DRAFTS.delete(keyOf(target));
    VENDOR_DRAFTS.delete(keyOf(target));
    PASS_DRAFTS.delete(keyOf(target));
    NEAREST_DRAFTS.delete(keyOf(target));
    setConfigured(true);
    toast.success(`Pricing configured${id ? ` · ${id}` : ""}`);
    /* THE SHEET STAYS while its update runs; the button says "Configuring…". */
    if (customerId && jobFor(customerId)) {
      setBusy("configure");
      setReread(true);
    } else onClose();
  };
  /* SAVE AS DRAFT — the picks are kept (they already are, as typed) and the
     market setting reaches the unconfigured ship-tos. */
  const saveDraft = () => {
    if (lockText) return void toast.warning(lockText);
    DRAFTS.set(keyOf(target), draft);
    const customerId = isRow ? undefined : (target as { customerId: string }).customerId;
    if (customerId) saveDraftMarket(customerId, draftNearest, draftNearest ? undefined : draft.market[0]);
    toast.success("Saved as draft");
    if (customerId && jobFor(customerId)) setBusy("save");
    else onClose();
  };

  const places = usePlaces();
  const sample = live ?? found.record ?? log.rows.find((r) => r.customerId === (target as { customerId: string }).customerId)!;
  const now = withDraft(byContract ? { ...sample, base: byContract.price } : sample, draft);
  /* Fees from the fee rule engine — the charged per-gallon ones that apply here. */
  const feeTarget = isRow ? ({ kind: "row", rowId: fpIdOf(target.rowId) } as const) : ({ kind: "customer", customerId: (target as { customerId: string }).customerId } as const);
  /* A 3PL record shows its fees before it is configured too — the switch that
     replaces them sits on their section. */
  const feeLines = useFeeLines(configured || tpl ? feeTarget : null);
  const passed = (k: PassKind) => !!tpl && pass[k].on;
  const freightSection = (bare?: boolean) => {
    const ids = isRow && live ? [live.shiptoId] : [...places.values()].filter((p) => p.customerId === (target as { customerId: string }).customerId).map((p) => p.shiptoId);
    const here = isRow && live ? placeOfRow(places, live, ents) : undefined;
    return (
      <FreightSection
        bare={bare}
        places={isRow && live ? new Map(here ? [[live.shiptoId, here]] : []) : places}
        shiptoIds={ids}
        who={isRow && live ? shiptoOf(live.shiptoId).name : customerOf((target as { customerId: string }).customerId).name}
      />
    );
  };
  /* THE SUMMARY PRICES A LOAD (Yash, 2026-12-24) — 1,000 gal, as a price
     notice does: fees per delivery and by quantity are spread over it, after
     Multiple fees on one order, and a ship-to's freight is for it. */
  const load: Basis = { gallons: ASSUMED_GALLONS };
  const freightOnLoad = live?.configured ? loadCosts(live, ents, load, NOW) : null;
  /* PASSED THROUGH, the freight here is not charged. */
  const freightPerGal = passed("freight") ? 0 : (freightOnLoad?.freight ?? 0);
  const feesOnLoad = loadFees(feeLines.filter((l) => !l.removed).map((l) => l.fee), load.gallons, live ? loadMiles(live, ents) : null, NOW, multiTarget ? multi : undefined);
  const feePerGal = feesOnLoad.reduce((t, x) => t + x.value, 0);
  const part = (s: Setting) => ((s === "fee" || s === "tax") && passed(s) ? 0 : s === "fee" ? feePerGal : readSetting(now, s, ents).value);
  /* No rate type, no base price. */
  const base = byContract ? byContract.price : isRow && now.rateType && !onVendor ? sample.base : null;
  const effective = (base ?? 0) + part("margin") + part("fee") + part("tax") + part("adder") + freightPerGal - now.discount;
  /** The effective price with another margin, for the $10 question. */
  const priceWith = (v: string) => (base === null ? null : perGal(effective - part("margin") + (marginRate(v, { base, productId: sample.productId }, ents) ?? 0)));
  /* VENDOR PRICING — the vendor's base, and a margin per vendor: a range. */
  const vMargins = { margin: marginOf(draft.margin[0]), vendorMargins: vendorRows, productId: isRow ? live?.productId : undefined };
  const vLong = marginRowCount(vMargins) > 1;
  const vRest = part("fee") + part("tax") + part("adder") + freightPerGal - now.discount;

  /* NOT SET IS SAID, never $0.00; a customer's own % has no one price to be of. */
  const marginSet = marginOf(draft.margin[0]);
  const mRate = base === null && marginSet && percentOf(marginSet) !== null ? undefined : marginRate(marginSet, { base: base ?? 0, productId: isRow ? sample.productId : undefined }, ents);
  const marginShown = onVendor ? onVendorText(vMargins) : mRate === undefined ? (isTemplate(marginSet) ? templateRateOf(marginSet) : marginText(marginSet)) : mRate === null ? NO_MARGIN : perGal(mRate);
  const marginLabel = marginShown.startsWith("$") || marginShown.startsWith("−") ? "Margin ($/gal)" : "Margin";

  /* A DEACTIVATED TAX IS NOT OFFERED (Yash, 2026-12-05) — Pricing setup › Tax. */
  /* A tenant's own tax is offered in that tenant only. */
  const taxTenant = (id: string) => taxStore.taxes.find((t) => t.id === id)?.tenant;
  const names = (s: Setting) =>
    log.changes &&
    [...ents.values()].filter(
      (e) =>
        e.setting === s &&
        (s !== "tax" || (metaOf(e, log.meta).active && inTenant(taxTenant(e.id), log.tenant))) &&
        /* VENDOR PRICING IS 3PL ONLY. */
        (e.id !== VENDOR_RATE_ID || tpl)
    );
  const nameOf = (id: string) => ents.get(id)?.name ?? "";
  const idOf = (s: Setting, name: string) => names(s).find((e) => e.name === name)?.id ?? "";
  const history = historyOf(log.changes, target);
  /* FREIGHT CHANGES ON ITS SHIP-TOS ARE LOGGED HERE TOO (Yash, 2026-12-10). */
  const freightAudit = useFreight().audit;
  const freightShiptos = isRow ? (live ? [live.shiptoId] : []) : [...places.values()].filter((p) => p.customerId === (target as { customerId: string }).customerId).map((p) => p.shiptoId);
  const freightEntries: TimelineEntry[] = [...new Map(freightShiptos.flatMap((id) => freightAudit[`shipto:${id}`] ?? []).map((a) => [`${a.at}|${a.change}`, a])).values()].map((a) => ({
    at: new Date(a.at).toISOString(),
    by: a.by,
    changes: [a.change],
  }));
  /* THE NEAREST MARKET ON TOP (Yash, 2026-12-02) — on a ship-to's pricing the
     market list opens nearest first, each with its road miles, whatever the
     customer's ship-to pricing. */
  const ranked = React.useMemo(
    () => (isRow && live ? nearestFrom(shiptoPoint(live.shiptoId, log), { entities: log.entities, meta: log.meta }) : []),
    [isRow, live?.shiptoId, log.points, log.entities, log.meta] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const via = isRow ? log.marketVia[target.rowId] : undefined;
  const nearestCustomer = isRow && !tpl && !!live && modeOf(live.customerId, log) === "nearest";
  /* The market the lookup picked reads "San Antonio (selected via nearest market)". */
  const picked = via?.by === "system" ? live?.market : undefined;
  const optionsOf = (s: Setting) => {
    if (s !== "market" || !ranked.length) return names(s).map((e) => e.name);
    const near = new Set(ranked.map((c) => c.id));
    return [
      ...ranked.map((c, i) => ({
        value: nameOf(c.id),
        label: c.id === picked && draft.market[0] === picked ? `${nameOf(c.id)} (selected via nearest market)` : undefined,
        /* The first is the nearest — picking it hands the market back to the lookup. */
        description: i === 0 && nearestCustomer ? `Nearest market · ${miles(c.miles)}` : miles(c.miles),
      })),
      ...names(s).filter((e) => !near.has(e.id)).map((e) => e.name),
    ];
  };

  /* Customer-only settings and the POC — held on the sheet for now; the
     change log does not record them. */
  const [byCategory, setByCategory] = React.useState(false);
  const [categories, setCategories] = React.useState<string[]>([]);
  const [maxPricing, setMaxPricing] = React.useState(false);
  const [poc, setPoc] = React.useState("");
  const [deliveryWindow, setWindow] = React.useState({ from: "", to: "" });
  const [creating, setCreating] = React.useState<ListSetting | null>(null);
  /* SHIP-TO PRICING — the pick holds at once (autosave); moving the
     ship-tos already set up is asked after, and logged on its own. */
  const customerId = isRow ? null : (target as { customerId: string }).customerId;
  const mode = customerId && !tpl ? modeOf(customerId, log) : "customer";
  /* A CONFIGURED CUSTOMER'S MARKET WAITS FOR UPDATE CONFIGURATION (Yash,
     2026-12-03) — the pick shows in the field; the press writes it. Nearest
     market reaches new and unconfigured ship-tos only; configured ones keep
     their market, inheriting or not. */
  const [nextMarket, setNextMarket] = React.useState<{ nearest: boolean; market?: string } | null>(null);
  /* WHO GETS IT (Yash, 2026-12-03) — when existing ship-tos would move, the
     press asks first: new and unconfigured only, or all of them. Only new
     and unconfigured leaves the inheriting ones on their market, on Ship-to
     pricing from now. */
  const [asking, setAsking] = React.useState(false);
  const answered = React.useRef(false);
  const offCount = customerId && nextMarket ? uniq(existingOff(customerId, nextMarket.nearest ? "nearest" : "customer", nextMarket.market, log).map((r) => r.shiptoId)).length : 0;
  const nextName = nextMarket ? (nextMarket.nearest ? NEAREST : nameOf(nextMarket.market ?? "")) : "";
  const apply = (existing: boolean) => {
    if (!customerId || !nextMarket) return;
    setShiptoMode(customerId, nextMarket.nearest ? "nearest" : "customer", nextMarket.market, { existing });
    toast.success(`Market: ${nextName}`);
    if (jobFor(customerId)) setBusy("update");
    else {
      setNextMarket(null);
      setReread(true);
    }
  };
  const updateConfiguration = () => {
    if (!customerId || !nextMarket) return;
    if (lockText) return void toast.warning(lockText);
    if (offCount > 0) {
      answered.current = false;
      setAsking(true);
    } else apply(false);
  };
  const answer = (existing: boolean) => {
    if (answered.current) return;
    answered.current = true;
    setAsking(false);
    apply(existing);
  };
  /* THE LABEL GOES BACK when the update is done, and the form reads it. */
  const job2 = jobFor(customerId, log);
  React.useEffect(() => {
    if (!busy || job2) return;
    setBusy(null);
    setNextMarket(null);
    setReread(true);
  }, [busy, job2]);
  /** The customer's Market field: Nearest market on top, then the markets. */
  const marketValue = nextMarket
    ? nextMarket.nearest
      ? NEAREST
      : nameOf(nextMarket.market ?? "")
    : (configured ? mode === "nearest" : draftNearest)
      ? NEAREST
      : nameOf(draft.market[0] ?? "");
  const pickMarket = (v: string) => {
    if (!configured) {
      setDraftNearest(v === NEAREST);
      if (v !== NEAREST) setDraft((d) => ({ ...d, market: [idOf("market", v)].filter(Boolean) }));
      return;
    }
    if (lockText) return void toast.warning(lockText);
    const pick = v === NEAREST ? { nearest: true } : { nearest: false, market: idOf("market", v) };
    /* Picking what is already set clears the change. */
    const same = pick.nearest ? mode === "nearest" : mode !== "nearest" && pick.market === draft.market[0];
    setNextMarket(same ? null : pick);
  };
  /* THE IMPACT — how many ship-tos the customer's market reaches. */
  const reach = customerId && mode === "customer" ? uniq(log.rows.filter((r) => found.customerRows.includes(r.id)).map((r) => r.shiptoId)).length : 0;
  const allShiptos = customerId ? uniq(log.rows.filter((r) => r.customerId === customerId).map((r) => r.shiptoId)).length : 0;
  const nearestOption = { value: NEAREST, description: `${plural(allShiptos, "ship-to")} each get the market closest to their location` };
  /* MARGINS BY HUB — a customer priced from hubs sets a margin per hub. */
  const setMargin = (v: string) => setDraft((d) => ({ ...d, margin: v ? [v] : [] }));
  const [hubQuery, setHubQuery] = React.useState("");
  /* A CUSTOMER WITH NO SHIP-TO HERE (another tenant's) still opens — no blank sheet. */
  const pocRow = isRow ? live! : log.rows.find((r) => r.customerId === (target as { customerId: string }).customerId);
  const pocShipto = pocRow ? shiptoOf(pocRow.shiptoId).name : "";

  const title = isRow ? shiptoOf(live!.shiptoId).name : `${customerOf((target as { customerId: string }).customerId).name}`;
  const subtitle = isRow
    ? `${customerOf(live!.customerId).name} · ${productOf(live!.productId).name}`
    : found.customerRows.length
      ? `${plural(uniq(log.rows.filter((r) => found.customerRows.includes(r.id)).map((r) => r.shiptoId)).length, "ship-to")} inherit this pricing`
      : "No ship-to inherits this pricing";
  const applied = isRow ? APPLIED_LABEL[live!.applied] : "Customer";

  const listNew = (l: (typeof LISTS)[number]) => (
    <Button variant="ghost" size="sm" onClick={() => setCreating(l.setting)}>
      <Plus />
      New
    </Button>
  );
  const listPick = (l: (typeof LISTS)[number]) => (
    <TokenMultiSelect
      options={names(l.setting).map((e) => e.name)}
      value={draft[l.setting].map(nameOf)}
      onChange={(next) => setDraft((d) => ({ ...d, [l.setting]: next.map((n) => idOf(l.setting, n)).filter(Boolean) }))}
      addLabel={l.add}
      searchPlaceholder={l.search}
    />
  );
  const taxList = LISTS.find((l) => l.setting === "tax")!;
  const listSection = (l: (typeof LISTS)[number]) => (
    <SheetSection
      key={l.setting}
      title={l.title}
      action={listNew(l)}
    >
      {listPick(l)}
    </SheetSection>
  );

  /* THE FOOTER — Save as Draft and Configure pricing while unconfigured
     (Configure pricing pressable, raising what it waits on — G25); Update
     configuration once a configured customer's market is changed. */
  const [pendingShown, setPendingShown] = React.useState(false);
  /* COPY FROM FIRST PARTY (Yash, 2026-12-17) — an unconfigured 3PL record
     whose first-party pricing is set up starts from it: its picks fill the
     form, once, and nothing syncs after. Offered only while the form is
     empty; with no first-party pricing it is not offered at all. */
  const fpRecord = React.useMemo(() => {
    if (!tpl) return null;
    if (target.kind === "row") {
      const r = log0.rows.find((x) => x.id === fpIdOf(target.rowId));
      return r?.configured ? r : null;
    }
    return customerPricing(log0.rows, ownFor(log0.customerOwn, "first")).find((c) => c.customerId === target.customerId)?.record ?? null;
  }, [tpl, target, log0.rows, log0.customerOwn]);
  /* A market the lookup gave does not count — nothing has been PICKED yet. */
  const formEmpty = !draft.rateType.length && !draft.margin.length && !draft.adder.length;
  const copyFirstParty = () => {
    if (!fpRecord) return;
    const d = emptyDraft();
    for (const st of SETTINGS) d[st] = readSetting(fpRecord, st, ents).ids;
    setDraft(d);
    toast.success("Copied from first party");
  };
  const footer = configured ? (
    <Button disabled={!!busy} onClick={updateConfiguration}>
      {busy === "configure" ? "Configuring…" : busy === "update" ? "Updating…" : "Update configuration"}
    </Button>
  ) : (
    <div className="flex items-center gap-3">
      {fpRecord && formEmpty && (
        <Button variant="outline" disabled={!!busy} onClick={copyFirstParty}>
          Copy from first party
        </Button>
      )}
      {!isRow && !tpl && (
        <Button variant="outline" disabled={!!busy} onClick={saveDraft}>
          {busy === "save" ? "Saving…" : "Save as Draft"}
        </Button>
      )}
      <Button
        disabled={!!busy}
        onClick={() => {
          if (missing.length) {
            setPendingShown(true);
            const first = missing.find((p) => p.target);
            if (first?.target) attend(first.target);
            return;
          }
          configure();
        }}
      >
        Configure pricing
      </Button>
    </div>
  );

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      size="data"
      fit={{ tables: [[CELL.name, 280, 280]], rail: true }}
      editTitle={title}
      createTitle=""
      createAction=""
      editAction="Configure pricing"
      showCancel={false}
      noFooter={configured && !nextMarket && !busy}
      footerBanner={!configured && pendingShown && missing.length ? <PendingStrip tone="caution" pending={missing} /> : undefined}
      footerPrimary={footer}
      headerAside={
        <span className="flex items-center gap-1.5">
          {tpl && <Pill>3PL</Pill>}
          {byContract ? <Pill kind="info">Contract</Pill> : configured ? <Pill>{applied}</Pill> : <Pill kind="caution">{UNCONFIGURED}</Pill>}
          <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />
        </span>
      }
      headerSubtitle={<span className="text-sm text-muted-foreground">{subtitle}</span>}
      onSubmit={configure}
    >
      {lock && (
        /* STICKY ON TOP WHILE THE FORM SCROLLS (Yash, 2026-11-26) — the sheet's
           white behind it, so rows pass under it, not beside it. */
        <div className="sticky -top-4 z-10 -my-4 flex flex-col gap-2 bg-popover py-4">
          {bulk ? (
            <BannerInline status="caution" title="Bulk rule in progress">
              {lockMessage(bulk.name)}
            </BannerInline>
          ) : job ? (
            <>
              <BannerInline status="caution" title="Markets being updated" split>
                <span className="tabular-nums">{`${job.progress.toLocaleString()} of ${plural(job.total, "record")} updated`}</span>
              </BannerInline>
              <Progress value={(job.progress / job.total) * 100} aria-label="Markets being updated" />
            </>
          ) : null}
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <LockedArea message={lockText}>
        <fieldset disabled={!!lock} className={cn("m-0 min-w-0 border-0 p-0", lock && "pointer-events-none")}>
        <div className="flex min-w-0 flex-col gap-10">
          {byContract && (
            <SheetSection
              title="Contract pricing"
              action={
                <Button variant="ghost" size="sm" onClick={() => go("pricing-contracts-list", [], byContract.contract.id)}>
                  View contract
                </Button>
              }
            >
              <dl className="flex flex-col">
                <RailRow variant="line" label="Contract" value={byContract.contract.code} />
                <RailRow variant="line" label="Contract price" value={`${perGal(byContract.price)}/gal`} />
                <RailRow variant="line" label="Valid through" value={fmtDay(byContract.contract.end)} />
              </dl>
            </SheetSection>
          )}
          <LockedArea message={byContract ? `Priced by contract ${byContract.contract.code}. Contract pricing comes first and can't be overridden here.` : null}>
          <fieldset disabled={!!byContract} className={cn("m-0 min-w-0 border-0 p-0", byContract && "pointer-events-none opacity-60")}>
          <SheetSection title="Details" id="pricing-details">
            <div className="grid grid-cols-2 gap-4">
              {(["rateType", "market"] as const).map((s) => {
                const customerMarket = s === "market" && !isRow;
                return (
                  <SheetField key={s} label={SETTING_LABEL[s]} required>
                    <Combobox
                      value={customerMarket ? marketValue : nameOf(draft[s][0] ?? "")}
                      options={customerMarket && log.nearestOn && !tpl ? [nearestOption, ...optionsOf(s)] : optionsOf(s)}
                      placeholder={`Select ${SETTING_LABEL[s].toLowerCase()}`}
                      searchPlaceholder={`Search ${SETTING_LABEL[s].toLowerCase()}s…`}
                      onValueChange={customerMarket ? pickMarket : (v) => setDraft((d) => ({ ...d, [s]: [idOf(s, v)].filter(Boolean) }))}
                      aria-label={SETTING_LABEL[s]}
                      className="w-full"
                    />
                    {/* WHERE THE MARKET CAME FROM — a state line under the field
                        (ux §helper text: "a value came from somewhere the reader
                        did not put it"); the runner-up behind the info icon. */}
                    {/* (Yash, 2026-12-02) the customer's setting picked it — say so;
                        a market changed by hand offers the way back instead. */}
                    {customerMarket && reach > 0 && (
                      <span className="text-xs text-muted-foreground">{`Inherited by ${plural(reach, "ship-to")}`}</span>
                    )}
                  </SheetField>
                );
              })}
            </div>
            {!isRow && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Product categories</span>
                  <Switch checked={byCategory} onCheckedChange={setByCategory} aria-label="Product categories" />
                </div>
                {byCategory && (
                  <TokenMultiSelect
                    options={CATEGORIES.map((c) => c.name)}
                    value={categories}
                    onChange={setCategories}
                    addLabel="Add categories"
                    searchPlaceholder="Search categories…"
                  />
                )}
              </>
            )}
          </SheetSection>
          </fieldset>
          </LockedArea>
          {!isRow && (
            <SheetSection title="Margin source">
              <RadioGroup value={source} onValueChange={(v) => setMargins((m) => ({ ...m, from: v as MarginFrom }))} className="flex gap-6">
                {SOURCES.map(([v, text]) => (
                  <div key={v} className="flex items-center gap-2">
                    <RadioGroupItem value={v} id={`source-${v}`} />
                    <Label htmlFor={`source-${v}`} className="font-normal">
                      {text}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              {/* A STATE, NOT A GUIDE (ux §helper text — "a value came from
                  somewhere the reader did not put it"): where this customer's
                  margins and fees come from while it is not Customer pricing.
                  In the read-out box the 3PL order sheet uses under its ship-to. */}
              {source === "shipto" && (
                <p className="rounded-md border border-fp-outline-1 bg-fp-surface-1a px-4 py-2.5 text-sm text-muted-foreground">
                  Margins come from each ship-to's own pricing.
                </p>
              )}
            </SheetSection>
          )}
          {/* MARGIN, THEN TAX, THEN FEE (Yash, 2026-11-24) — a customer priced
              from hubs sets its margin per hub right under the source. */}
          {onVendor && (isRow || source === "customer") ? (
            <VendorMarginTable
              value={draft.margin[0] ?? ""}
              rows={vendorRows}
              onValue={setMargin}
              onRows={setVendorRows}
            />
          ) : (
            (isRow || source === "customer") && (
              <SheetSection title="Margin">
                <div className="grid grid-cols-2 gap-4">
                  <MarginInput value={draft.margin[0] ?? ""} onChange={setMargin} priceOf={priceWith} aria-label="Margin" />
                </div>
              </SheetSection>
            )
          )}
          {!isRow && source === "hub" && (
            <SheetSection title="Margins by hub" flush>
              <div className="border-b border-border p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="h-8 pl-8" placeholder="Search hubs…" value={hubQuery} onChange={(e) => setHubQuery(e.target.value)} aria-label="Search hubs" />
                </div>
              </div>
              <div className="max-h-96 overflow-auto">
                <table className="w-full table-fixed text-sm">
                  <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left w-1/3 px-3 py-2 font-medium">Hub</th>
                      <th className="text-left border-l border-border px-3 py-2 font-medium">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {HUBS.filter((h) => h.toLowerCase().includes(hubQuery.trim().toLowerCase())).map((h) => (
                      <tr key={h} className="border-t border-border align-middle">
                        <td className="px-3 py-3">{h}</td>
                        <td className="relative border-l border-border p-0">
                          <MarginCellInput
                            perProduct
                            value={margins.hubs[h] ?? ""}
                            onChange={(v) => setMargins((m) => ({ ...m, hubs: { ...m.hubs, [h]: v } }))}
                            aria-label={`Margin for ${h}`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SheetSection>
          )}
          {/* LOCATION-BASED TAXES (Yash, 2026-12-11) — the taxes come from where
              it delivers: the list of them, with exemptions, replaces the pick. */}
          {tpl ? (
            <PassThroughSection kind="tax" title={locationTaxOn ? "Applicable taxes" : taxList.title} action={locationTaxOn ? undefined : listNew(taxList)} value={pass} onChange={setPass}>
              {locationTaxOn ? (
                <ApplicableTaxesSection bare customerId={isRow ? ownerId! : (target as { customerId: string }).customerId} shiptoId={target.kind === "row" ? target.shiptoId : undefined} />
              ) : (
                listPick(taxList)
              )}
            </PassThroughSection>
          ) : locationTaxOn ? (
            isRow ? (
              ownerId && target.kind === "row" && <ApplicableTaxesSection customerId={ownerId} shiptoId={target.shiptoId} />
            ) : (
              <ApplicableTaxesSection customerId={(target as { customerId: string }).customerId} />
            )
          ) : (
            LISTS.filter((l) => l.setting === "tax").map(listSection)
          )}
          {tpl ? (
            <PassThroughSection kind="fee" title="Fee" value={pass} onChange={setPass}>
              <FeeGroups target={feeTarget} lines={feeLines} />
            </PassThroughSection>
          ) : (
            configured && <FeeGroups target={feeTarget} lines={feeLines} title="Fee" />
          )}
          {configured && multiTarget && (
            <MultiFeeSection value={multi} onChange={setMulti} fees={feeLines.filter((l) => !l.removed).map((l) => l.fee)} products={isRow ? multiBase.length : 0} />
          )}
          {/* FREIGHT ON THE FORM (z97h2mpt6j) — what reaches this ship-to, or
              the customer's ship-tos, and how; added and removed here. */}
          {tpl ? (
            <PassThroughSection kind="freight" title="Freight" value={pass} onChange={setPass}>
              {freightSection(true)}
            </PassThroughSection>
          ) : (
            freightSection()
          )}
          {/* ADDERS AFTER THE MARGINS AND FEES — wherever those come from. */}
          {LISTS.filter((l) => l.setting === "adder").map(listSection)}
          {!isRow && (
            <SheetSection title="Max pricing">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Use the higher of today's or imported price</span>
                <Switch checked={maxPricing} onCheckedChange={setMaxPricing} aria-label="Max pricing" />
              </div>
              {maxPricing && (
                <div className="grid grid-cols-2 gap-4">
                  <SheetField label="Window starts" required>
                    <Input type="time" value={deliveryWindow.from} onChange={(e) => setWindow((w) => ({ ...w, from: e.target.value }))} />
                  </SheetField>
                  <SheetField label="Window ends" required>
                    <Input type="time" value={deliveryWindow.to} onChange={(e) => setWindow((w) => ({ ...w, to: e.target.value }))} />
                  </SheetField>
                </div>
              )}
            </SheetSection>
          )}
        </div>

        </fieldset>
        </LockedArea>
        <SheetRail>
          <SummaryCard title="Price summary">
            <dl className="flex flex-col">
              <RailRow variant="line" label="Based on" value={galOf(load.gallons)} />
              {base !== null && <RailRow variant="line" label={byContract ? "Contract price ($/gal)" : "Base price ($/gal)"} value={perGal(base)} />}
              {onVendor && !byContract && <RailRow variant="line" label="Base price ($/gal)" value={VENDOR_BASE} />}
              {/* A CUSTOMER PRICED FROM ITS SHIP-TOS OR HUBS sets no margin,
                  tax or fee here — the summary shows only what it does set. */}
              {(isRow || source === "customer") && (
                <RailRow variant="line" label={marginLabel} value={marginShown} />
              )}
              <RailRow variant="line" label={passed("tax") ? "Tax" : "Tax ($/gal)"} value={passed("tax") ? passText(pass.tax) : perGal(part("tax"))} />
              <RailRow
                variant="line"
                label={passed("fee") ? "Fee" : "Fee ($/gal)"}
                value={passed("fee") ? passText(pass.fee) : perGal(part("fee"))}
                breakdown={passed("fee") ? undefined : feesOnLoad.map((x) => ({ label: `${x.fee.name}${x.cut ? ` · ${x.cut.kind === "dropped" ? "Dropped" : "Reduced"}` : ""}`, value: perGal(x.value) }))}
              />
              {passed("freight") && <RailRow variant="line" label="Freight" value={passText(pass.freight)} />}
              {!passed("freight") && freightOnLoad && (base !== null || onVendor) && <RailRow variant="line" label="Freight ($/gal)" value={freightOnLoad.quoted ? "Quoted on order" : perGal(freightOnLoad.freight)} />}
              <RailRow variant="line" label="Adders ($/gal)" value={perGal(part("adder"))} />
              {now.discount > 0 && <RailRow variant="line" label="Discount ($/gal)" value={`−${perGal(now.discount)}`} />}
              {base !== null && <RailRow variant="total" label="Effective price ($/gal)" value={onVendor ? onVendorText(vMargins, base + vRest) : perGal(effective)} />}
              {/* ONE LINE (Yash, 2026-12-17) — "Effective price" without the unit
                  leaves room for "Vendor + …" at the total's size; a range
                  (two figures) steps down one size to fit. */}
              {onVendor && !byContract && (
                <RailRow
                  variant="total"
                  label={<span className={vLong ? "text-sm" : undefined}>Effective price</span>}
                  value={<span className={vLong ? "text-sm" : undefined}>{`Vendor + ${onVendorText(vMargins, vRest)}`}</span>}
                />
              )}
            </dl>
          </SummaryCard>
          <PocCard shipTo={pocShipto} value={poc} onChange={setPoc} />
          <ActivityCard
            title="History"
            entries={[...[...history].reverse().map((c) => entryOf(c, ents)), ...freightEntries].sort((a, b) => b.at.localeCompare(a.at))}
            action={
              history.length > 0 && (
                <Button variant="ghost" size="xs" onClick={() => onHistory(target)}>
                  View all
                </Button>
              )
            }
          />
        </SheetRail>
      </div>
      {/* CLOSING IT GOES BACK (Yash, 2026-12-03) — the X or Escape leaves the
          sheet as it was, the market picked but not written. */}
      <Dialog open={asking} onOpenChange={(o) => !o && setAsking(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{nextMarket?.nearest ? "Who should get the nearest market?" : `Who should use ${nextName}?`}</DialogTitle>
            <DialogDescription>
              {`New and unconfigured ship-tos will use ${nextMarket?.nearest ? "their nearest market" : nextName}. ${plural(offCount, "ship-to currently inherits", "ship-tos currently inherit")} the customer's market. Ship-tos with their own pricing won't be affected.`}
            </DialogDescription>
          </DialogHeader>
          {/* THE SAFE CHOICE LEADS — New & unconfigured is the primary. */}
          <DialogFooter>
            <Button variant="outline" onClick={() => answer(true)}>Include inherited ship-tos</Button>
            <Button onClick={() => answer(false)}>New & unconfigured ship-tos only</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewEntitySheet
        setting={creating}
        onClose={() => setCreating(null)}
        onCreated={(s, id) => setDraft((d) => ({ ...d, [s]: [...d[s], id] }))}
      />
    </RecordSheet>
  );
}

const NEW_NOUN: Record<ListSetting, string> = { fee: "fee", tax: "tax", adder: "adder" };

/**
 * + NEW (Yash, 2026-11-17) — make a fee, tax or adder without leaving
 * the pricing: a second sheet over this one, its name and amount; on create it
 * joins Pricing setup and is picked here.
 */
function NewEntitySheet({
  setting,
  onClose,
  onCreated,
}: {
  setting: ListSetting | null;
  onClose: () => void;
  onCreated: (s: ListSetting, id: string) => void;
}) {
  const [f, setF] = React.useState({ name: "", amount: "", desc: "" });
  React.useEffect(() => {
    if (setting) setF({ name: "", amount: "", desc: "" });
  }, [setting]);
  if (!setting) return null;
  const noun = NEW_NOUN[setting];
  const amount = Number(f.amount);
  const missing = [
    !f.name.trim() && { key: "name", label: "Enter a name", target: "new-entity" },
    (!f.amount.trim() || Number.isNaN(amount)) && { key: "amount", label: "Enter an amount", target: "new-entity" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];
  return (
    <RecordSheet
      level={2}
      size="form"
      stepNav={false}
      open
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      createTitle={`New ${noun}`}
      editTitle=""
      createAction={`Create ${noun}`}
      editAction=""
      showCancel={false}
      pending={missing}
      onSubmit={() => {
        if (missing.length) return;
        const id = addEntity(setting, f.name.trim(), amount, f.desc.trim() || undefined);
        onCreated(setting, id);
        toast.success(`${f.name.trim()} created`);
        onClose();
      }}
    >
      <div id="new-entity" className="flex flex-col gap-4">
        <SheetField label="Name" required>
          <Input value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} placeholder={`Enter ${noun} name`} />
        </SheetField>
        <SheetField label="Amount ($/gal)" required>
          <Input inputMode="decimal" value={f.amount} onChange={(e) => setF((x) => ({ ...x, amount: e.target.value }))} placeholder="0.0000" />
        </SheetField>
        <SheetField label="Description">
          <Input value={f.desc} onChange={(e) => setF((x) => ({ ...x, desc: e.target.value }))} placeholder="Enter description" />
        </SheetField>
      </div>
    </RecordSheet>
  );
}



/* THE LOCKED FORM SAYS WHY ON HOVER (Yash, 2026-11-26) — the not-allowed
   arrow over every field and add, and the lock's line beside the pointer, in
   the tooltip's own look. The form ignores the pointer while locked, so this
   box is what the pointer meets. */
function LockedArea({ message, children }: { message: string | null; children: React.ReactNode }) {
  const [at, setAt] = React.useState<{ x: number; y: number } | null>(null);
  if (!message) return <>{children}</>;
  return (
    <div
      className="min-w-0 cursor-not-allowed"
      onMouseMove={(e) => setAt({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setAt(null)}
    >
      {children}
      {at &&
        createPortal(
          <div
            role="tooltip"
            style={{ left: at.x + 14, top: at.y + 18 }}
            className="pointer-events-none fixed z-50 w-72 rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background"
          >
            {message}
          </div>,
          document.body
        )}
    </div>
  );
}

/**
 * MARGIN BY VENDOR (Vendor pricing, Yash 2026-12-16) — the mock's margin
 * table: a Default row every vendor gets, then vendor-specific rows that take
 * named vendors onto their own margin, typed in $/gal (2026-12-22). A vendor
 * sits on one row at most. In the Margins-by-hub table's form.
 */
function VendorMarginTable({
  value,
  rows,
  onValue,
  onRows,
}: {
  value: string;
  rows: VendorMarginRow[];
  onValue: (v: string) => void;
  onRows: (rows: VendorMarginRow[]) => void;
}) {
  const patch = (id: string, p: Partial<VendorMarginRow>) => onRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  /* A VENDOR ON ANOTHER ROW shows ticked and unselectable, not hidden (UX-103). */
  const takenBy = (id: string) => rows.filter((r) => r.id !== id).flatMap((r) => r.vendors);
  const left = defaultVendors(rows).length;
  const marginCell = (v: string, onChange: (v: string) => void, label: string) => (
    <MarginCellInput perProduct value={v} onChange={onChange} aria-label={label} />
  );
  return (
    <SheetSection
      title="Margin"
      flush
      /* THE ADD HANGS OFF THE TABLE (FPDS Hanging add), as on every table that grows. */
      hanging={<HangingAdd label="Add vendor margin" disabled={!left} onClick={() => onRows([...rows, { id: `vm-${Date.now()}`, vendors: [], margin: "" }])} />}
    >
      <table className="w-full table-fixed text-sm">
        <thead className="bg-muted text-left text-xs text-muted-foreground">
          <tr>
            <th className="w-2/5 px-3 py-2 text-left font-medium">Vendors</th>
            <th className="border-l border-border px-3 py-2 text-left font-medium">Margin</th>
            <th className="w-11 text-left" aria-label="Remove" />
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border align-middle">
            <td className="px-3 py-3">
              <span className="flex flex-col">
                <span>Default</span>
                {/* WHO THE DEFAULT REACHES (Yash, 2026-12-16) — the count opens the
                    list, on press, as every breakdown does (Pavan, 2026-10-14). */}
                <BreakdownPopover
                  label={`Show the ${left} default vendors`}
                  className="w-fit rounded-sm"
                  card={{ title: `Default vendors (${left})`, rows: defaultVendors(rows).map((v) => ({ label: v })) }}
                  trigger={<span className="text-xs text-muted-foreground tabular-nums underline decoration-dotted underline-offset-2">{`${left} of ${VENDORS.length} vendors`}</span>}
                />
              </span>
            </td>
            <td className="relative border-l border-border p-0">{marginCell(value, onValue, "Default margin")}</td>
            <td />
          </tr>
          {rows.map((r, i) => (
            <tr key={r.id} className="group/row h-11 border-t border-border align-middle">
              <td className="relative p-0">
                <SelectionTabsMultiSelect
                  values={r.vendors}
                  options={VENDORS}
                  unavailable={takenBy(r.id)}
                  placeholder="Select vendors"
                  unitLabel="vendor"
                  onChange={(vendors) => patch(r.id, { vendors })}
                  aria-label={`Vendors on row ${i + 1}`}
                  autoFocus={!r.vendors.length && i === rows.length - 1}
                />
              </td>
              <td className="relative border-l border-border p-0">{marginCell(r.margin, (margin) => patch(r.id, { margin }), `Margin on row ${i + 1}`)}</td>
              <td className="relative p-0 text-center">
                <TableRowRemove aria-label={r.vendors.length ? `Remove ${r.vendors.join(", ")}` : `Remove vendor margin ${i + 1}`} onRemove={() => onRows(rows.filter((x) => x.id !== r.id))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SheetSection>
  );
}

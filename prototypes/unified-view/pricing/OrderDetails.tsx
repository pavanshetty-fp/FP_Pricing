import * as React from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, FileText, MapPin, Pencil, Receipt, RotateCcw, Trash2, Truck, X } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { PILL_SHAPE, Pill, pillColorClass } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { RecordSheet } from "../RecordSheet";
import { ActivityCard, RailCard, RailRow, SheetRail, type TimelineEntry } from "../SheetCards";
import { kindTone } from "../statusKind";
import { fmtDateTime, plural, productOf, shiptoOf, type ConfigRow } from "./changeLog";
import { CATEGORIES } from "./seed";
import { useChangeLog } from "./changeLogStore";
import { amountAt, feesOnOrder, setOrderFee, setOrderFeeRate, setOrderStatus, syncOwn, useFees, useHubMap, type Fee, type OrderFee } from "./fees";
import { ALL_STATES, useTaxes, type Tax } from "./taxes";
import { customerTenant } from "./tenant";
import { exemptionFor, orderCharged, reaches, reasonText, setOrderExemption, useExemptions } from "./exemptions";
import { holidayOn, periodText, reliefFactor, reliefText, useHolidays, type TaxHoliday } from "./holidays";
import { laneFor, laneBands, matchForProduct, bandTotal, bandsFor, gallonRangeText, entryAmounts, entryOf, orderFreight, orderHasEntries, orderOrigin, rangeText, rateFor, rateOf, rateParts, setOrderFreight, setOrderFreightRate, setOrderOrigin, shortfallFor, sourceText, useFreight, type Match, type OriginOption, type Place, type RateEntry } from "./freight";
import { BannerCallout, bannerSoftAction } from "@/components/ui/banner";
import { MarginMissing } from "./MarginInput";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { attend } from "../PendingStrip";
import { placeOfRow, usePlaces } from "./FreightSetup";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ORDER_STATUS_KIND, buildOrders, money2, orderFactsOf, orderLabel, type FeeComponents, type OrderStatus, type PricedOrder } from "./orderTrace";

/*
  ORDER DETAILS, FOR THE FEE DEMO (Yash, 2026-11-24) — after the earlier
  mock's delivery order (Order-Pricing.html): the ticket, delivery and
  shipment cards, the assets, then Billing details — product-level charges,
  order-level charges (fees and taxes), Applicable items (the review fees,
  with Review & apply fees), and the grand total. History on the right.

  FREIGHT (Yash, 2026-12-07) — an order-level line, as on dev: the freight
  the precedence picks for the ship-to (or the one picked on the order), its
  rate at the delivery's miles, times delivered gallons; a header fee's
  shortfall under it. The pencil opens Applicable freight to pick another;
  the bin takes it off and Applicable items offers it back.

  ROLFSON (Yash, 2026-12-07) — a fee's rate can be put in on the order, in
  Billing details and in Apply fees (a review fee set up at $0 comes up with
  its rate to fill); Manual marks it, Reset goes back to the setup's rate. An
  excise charged on a fee sits under the fee, folding; a per-delivery excise
  is one line, once per ticket.
*/

/** Orders priced with the fee engine — charged fees and applied review fees
 *  in the price; the rest wait on the order. */
export function useFeeOrders(): PricedOrder[] {
  const log = useChangeLog();
  syncOwn(log.rows);
  const store = useFees();
  const hub = useHubMap(log.rows, log.entityMap);
  const { taxes } = useTaxes();
  const freight = useFreight();
  const places = usePlaces();
  const feesFor = React.useCallback<FeeComponents>(
    (id, row, facts) => {
      const gal = Math.max(1, facts.deliveredGallons ?? facts.orderedGallons);
      const line = (key: string, name: string, how: string, amount: number) => ({
        key,
        group: "Fee" as const,
        name,
        how,
        perGal: amount / gal,
        amount,
        history: [],
      });
      const billed = feesOnOrder(id, row, hub(row.shiptoId), facts, store).filter(
        (x) => (x.state === "charged" || x.state === "applied") && x.amount !== null
      );
      /* The total carries the per-delivery taxes too. */
      return [
        ...billed.map((x) => line(`fee-${x.fee.id}`, x.fee.name, x.cut ? `${x.why} · ${x.cut.text}` : x.why, x.amount ?? 0)),
        ...perDeliveryTaxes(taxes, row).map((t) => line(`tax-delivery-${t.id}`, `Tax · ${t.name}`, "Per delivery", t.rate)),
        ...freightLines(id, row, facts.deliveredGallons, facts.miles, facts.vendor ?? null, placeOfRow(places, row, log.entityMap)).map((x) => line(x.key, x.name, x.how, x.amount)),
      ];
    },
    [store, hub, taxes, freight, places, log.entityMap] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const statusFor = React.useCallback((id: string) => store.orderStatus[id], [store.orderStatus]);
  return React.useMemo(
    () => buildOrders(log.changes, log.rows, log.entityMap, feesFor, statusFor),
    [log.changes, log.rows, log.entityMap, feesFor, statusFor]
  );
}

const TH = "px-3 py-2.5 text-left text-sm font-medium";
const THR = "px-3 py-2.5 text-right text-sm font-medium";

/** How many units a fee charges on this order, and the unit its rate is per. */
/** A billing cell — every line's first row on one baseline (old mock). */
const TD = "px-3 py-2.5 align-top";

function qtyOf(f: Fee, o: PricedOrder): { qty: string; per: string } {
  const a = f.amount;
  const hours = Math.ceil(o.minutesOnSite / 60);
  const units = a.per === "gallon" ? o.gallons : a.per === "asset" ? o.assets : a.per === "hour" ? hours : a.per === "mile" ? o.miles : 1;
  const unit = a.per === "gallon" ? "gal" : a.per === "asset" ? "assets" : a.per === "hour" ? "hr" : a.per === "mile" ? "mi" : "nos";
  const per = a.per === "gallon" ? "/gal" : a.per === "asset" ? "/asset" : a.per === "hour" ? "/hr" : a.per === "mile" ? "/mi" : "/delivery";
  if (a.unit === "%") return { qty: "—", per: "%" };
  return { qty: `${units.toLocaleString()} ${unit}`, per };
}

/* ---------------------------------------------------- per-delivery taxes -- */

const stateOfShipto = (shiptoId: string) => shiptoOf(shiptoId).address.split(", ").slice(-1)[0] ?? "";
/** A tax for this ticket: active, the customer's tenant's, and the ship-to's state. */
function taxReaches(t: Tax, row: ConfigRow) {
  if (!t.active || t.type !== "excise") return false;
  if (t.tenant && t.tenant !== customerTenant(row.customerId)) return false;
  const st = stateOfShipto(row.shiptoId);
  /* Counties are not on the sample ship-tos — a state match stands in. */
  return t.jurisdiction.some((j) => j.state === ALL_STATES || j.state === st);
}
/** The per-delivery excise taxes on a ticket: once, when its product is one picked. */
export function perDeliveryTaxes(taxes: Tax[], row: ConfigRow): Tax[] {
  const cat = productOf(row.productId).categoryId;
  return taxes.filter(
    (t) =>
      t.per === "delivery" &&
      taxReaches(t, row) &&
      t.products.some((p) => (!p.category || p.category === cat) && (!p.products.length || p.products.includes(row.productId))),
  );
}

/* ------------------------------------------------------------- sales tax -- */

/** SALES TAX ON A TICKET (Yash, 2026-12-11) — a % of the product line. With
 *  location-based taxes on it follows the ship-to's state and county; off, the
 *  tax's own ship-to scope. Its products include or exclude as set. */
export function salesTaxesOn(taxes: Tax[], row: ConfigRow, located: boolean): Tax[] {
  const s = shiptoOf(row.shiptoId);
  const cat = productOf(row.productId).categoryId;
  const hit = (p: { category: string; products: string[] }) => (!p.category || p.category === cat) && (!p.products.length || p.products.includes(row.productId));
  return taxes.filter((t) => {
    if (!t.active || t.type !== "sales") return false;
    if (t.tenant && t.tenant !== customerTenant(row.customerId)) return false;
    const where = located
      ? reaches(t, s)
      : t.shiptos.some((x) => !x.customer || (x.customer === row.customerId && (!x.shiptos.length || x.shiptos.includes(row.shiptoId))));
    if (!where) return false;
    if (t.productMode === "exclude") return !t.products.some((p) => (p.category || p.products.length) && hit(p));
    return t.products.some(hit);
  });
}

/* ---------------------------------------------------------------- freight -- */

/** The freight on a delivered order, as charges: the freight, then any shortfall. */
function freightLines(orderId: string, row: ConfigRow, delivered: number | null | undefined, miles: number, vendor: string | null, place: Place | undefined) {
  if (!place || !delivered) return [];
  const { match: top, all } = orderFreight(orderId, place, vendor);
  if (!top) return [];
  const match = matchForProduct(top, all, row.productId, place);
  const from = orderOrigin(orderId, match, place, miles);
  const r = rateFor(match, from.miles, row.productId, delivered);
  const gal = gallonRangeText(match.freight, delivered);
  /* A QUOTE OR A RATE PUT IN ON THE ORDER WINS. */
  const e = entryOf(orderId, row.productId);
  const short = shortfallFor(match.freight, delivered, row.productId);
  return [
    { key: `freight-${match.freight.id}`, name: `Freight · ${match.freight.name}`, how: `${from.origin} · ${gal ? `${gal} · ` : ""}${r.band ?? "No range"}`, amount: e ? entryAmounts(e, delivered).amount : r.rate * delivered },
    ...(short ? [{ key: `freight-short-${match.freight.id}`, name: `Shortfall fee · ${match.freight.name}`, how: `${short.short} gal short`, amount: short.amount }] : []),
  ];
}

/** A FEE'S RATE, PUT IN ON THE ORDER — the table's own number cell, "$"
 *  before and the unit it is per after. `commit` runs on leaving the cell or
 *  Enter, so History keeps one line; `live` sends every keystroke (the dialog). */
function RateCell({ value, per, label, onCommit, live }: { value: number; per: string; label: string; onCommit: (v: number) => void; live?: boolean }) {
  const [t, setT] = React.useState(String(value));
  React.useEffect(() => setT(String(value)), [value]);
  const commit = () => {
    const n = Number(t);
    if (t.trim() !== "" && Number.isFinite(n) && n >= 0 && n !== value) onCommit(n);
    else setT(String(value));
  };
  return (
    <td className="relative p-0" onBlur={live ? undefined : commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).blur()}>
      <TableCellInput
        numeric
        prefix={per === "%" ? undefined : "$"}
        suffix={per}
        value={t}
        aria-label={label}
        onChange={(v) => {
          setT(v);
          const n = Number(v);
          if (live && v.trim() !== "" && Number.isFinite(n) && n >= 0) onCommit(n);
        }}
      />
    </td>
  );
}

/** THE FREIGHT ON THE ORDER, PUT IN (Yash, 2026-12-17) — the rate per gallon
 *  in the Rate cell and the line's total in the Amount cell, each with its own
 *  pencil; a quoted line shows both fields. Enter or leaving keeps it; Escape
 *  drops it. */
function FreightRateField({
  per,
  quoted,
  gallons,
  entry,
  rate,
  name,
  hint,
  onSave,
}: {
  per: RateEntry["per"];
  quoted: boolean;
  gallons: number;
  entry: RateEntry | undefined;
  rate: number;
  name: string;
  hint?: string;
  onSave: (e: RateEntry) => void;
}) {
  const pending = quoted && !entry;
  const [editing, setEditing] = React.useState(false);
  const [t, setT] = React.useState("");
  const field = React.useRef<HTMLInputElement>(null);
  const open = pending || editing;
  const perGal = entry ? (entry.per === "gal" ? entry.value : gallons ? entry.value / gallons : 0) : rate;
  const shown = per === "gal" ? perGal : entry?.per === "total" ? entry.value : perGal * gallons;
  /* THE FIGURE IS FILLED IN WITH THE PENCIL — the field then takes focus with it selected. */
  React.useEffect(() => {
    if (pending) setT("");
  }, [pending]);
  const n = Number(t);
  const ok = t.trim() !== "" && Number.isFinite(n) && n >= 0;
  const keep = () => {
    if (ok && !(entry && entry.per === per && entry.value === n)) onSave({ per, value: n });
    setEditing(false);
  };
  const what = per === "gal" ? "rate per gallon" : "total";
  if (!open) {
    const text = per === "gal" ? rateOf(shown) : money2(shown);
    const pencil = (
      <Button variant="ghost" size="icon-xs" className="-my-1 text-muted-foreground" aria-label={`Edit ${name} freight ${what}`} title={`Edit freight ${what}`} onClick={() => {
          setT(String(Number(shown.toFixed(per === "gal" ? 4 : 2))));
          setEditing(true);
        }}>
        <Pencil />
      </Button>
    );
    const value = hint ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="tabular-nums underline decoration-dotted underline-offset-2">
            {text}
          </span>
        </TooltipTrigger>
        <TooltipContent>{hint}</TooltipContent>
      </Tooltip>
    ) : (
      <span className="tabular-nums">{text}</span>
    );
    /* THE TOTAL'S PENCIL SITS BEFORE IT — the amounts stay right-aligned. */
    return per === "gal" ? (
      <>
        {value}
        {pencil}
      </>
    ) : (
      <>
        {pencil}
        {value}
      </>
    );
  }
  return (
    <InputGroup className={cn("mb-1 h-8", per === "gal" ? "w-36" : "w-32")}>
      <InputGroupAddon>
        <InputGroupText>$</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        ref={field}
        autoFocus={editing}
        inputMode="decimal"
        value={t}
        placeholder={per === "gal" ? "0.00" : "Total"}
        className={cn(per === "total" && "text-right")}
        aria-label={`${name} freight ${quoted ? "quote" : ""} ${what}`.replace("  ", " ")}
        onFocus={(ev) => ev.currentTarget.select()}
        onChange={(ev) => setT(ev.target.value)}
        onBlur={keep}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") keep();
          if (ev.key === "Escape" && editing) {
            ev.stopPropagation();
            setEditing(false);
          }
        }}
      />
      {per === "gal" && (
        <InputGroupAddon align="inline-end">
          <InputGroupText>/gal</InputGroupText>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/** Reset to the setup's rate — only when the setup had one. */
function ResetRate({ name, onReset }: { name: string; onReset: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Reset ${name} to its setup rate`} title="Reset rate" onClick={onReset}>
      <RotateCcw />
    </Button>
  );
}

/** WHAT AN ORDER COMES TO — its products, freight, fees and taxes, with
 *  exemptions and tax holidays (Yash, 2026-12-24). The order's details and the
 *  Order well total both read this, so they cannot disagree. */
export function useOrderBill() {
  const log = useChangeLog();
  const store = useFees();
  const hub = useHubMap(log.rows, log.entityMap);
  const { taxes: allTaxes } = useTaxes();
  const fstate = useFreight();
  const places = usePlaces();
  const ex = useExemptions();
  const hol = useHolidays();
  return React.useCallback((o: PricedOrder) => {
    const row = log.rows.find((r) => r.id === o.rowId);
    const n = orderLabel(o);
    const scheduled = o.status === "Scheduled";
    const fees = row ? feesOnOrder(o.id, row, hub(row.shiptoId), orderFactsOf(o), store) : [];
    const billed = fees.filter((x) => x.state === "charged" || x.state === "applied" || x.state === "pending");
    const toReview = fees.filter((x) => x.state === "offered");
    const sum = (keep: (g: string) => boolean) => o.components.filter((c) => keep(c.group)).reduce((t, c) => t + c.amount, 0);
    const productTotal = sum((g) => g !== "Fee" && g !== "Tax");
    /* SALES TAX SITS WITH THE EXCISE LINES — same pill, same remove and re-apply. */
    const sales = row ? salesTaxesOn(allTaxes, row, log.locationTaxOn) : [];
    const taxes: { key: string; name: string; perGal: number; amount: number; pct?: number }[] = [
      ...o.components.filter((c) => c.group === "Tax"),
      ...sales.map((t) => ({ key: `tax-${t.id}`, name: t.name, pct: t.rate, perGal: (productTotal * t.rate) / 100 / o.gallons, amount: (productTotal * t.rate) / 100 })),
    ];
    /* EXEMPT ON THE ORDER (ClickUp 86ey1de6y) — an exempt tax stays on its line
       at $0. Removed on this order (a reason asked), it is charged at its rate;
       re-applied, it is $0 again. Both until the order is invoiced. */
    const taxIdOf = (c: { key: string }) => c.key.replace(/^tax-/, "");
    const exemptOf = (c: { key: string }) => (row ? exemptionFor(ex, row.customerId, taxIdOf(c)) : undefined);
    const chargedOf = (c: { key: string }) => orderCharged(ex, o.id, taxIdOf(c));
    /* TAX HOLIDAY (PRD: Tax Holidays §5.4, §6) — the ship-to inside the
       holiday's jurisdiction and the delivery (planned until delivered) inside
       its period: the line stays, at $0. It wins over an exemption. A frozen
       (invoiced) order keeps what it was billed: only a holiday made before
       its delivery is on it. */
    const shipto = row ? shiptoOf(row.shiptoId) : null;
    const holidayOf = (taxId: string): TaxHoliday | undefined => {
      if (!shipto) return undefined;
      const h = holidayOn(hol, taxId, shipto, o.deliveredAt);
      return h && (o.status !== "Invoiced" || h.createdAt <= o.deliveredAt) ? h : undefined;
    };
    /* RELIEF ON THE LINE (Yash, 2026-12-21) — not charged wins over an
       exemption (both $0, the holiday is jurisdiction-wide); a reduced
       holiday gives way to it, so an exempt customer still pays nothing. */
    const taxRec = (id: string) => allTaxes.find((t) => t.id === id);
    const exemptRaw = (c: { key: string }) => !!exemptOf(c) && !chargedOf(c);
    const lineHoliday = (c: { key: string }) => {
      const h = holidayOf(taxIdOf(c));
      return h && !(h.relief.mode !== "suspend" && exemptRaw(c)) ? h : undefined;
    };
    const factorOf = (h: TaxHoliday | undefined) => (h ? reliefFactor(h.relief, taxRec(h.taxId)) : 1);
    const holidayPill = (h: TaxHoliday) => (h.relief.mode === "suspend" ? "Not applicable – Tax holiday" : `Tax holiday · ${reliefText(h.relief, taxRec(h.taxId))}`);
    const isExempt = (c: { key: string }) => !lineHoliday(c) && exemptRaw(c);
    const taxAmount = (c: { key: string; amount: number }) => (isExempt(c) ? 0 : c.amount * factorOf(lineHoliday(c)));

    /* PER DELIVERY — once on the ticket; in the estimate before delivery too. */
    const perDelivery = row ? perDeliveryTaxes(allTaxes, row) : [];
    /* FREIGHT — the precedence's pick, or the one picked on the order. */
    const place = row ? placeOfRow(places, row, log.entityMap) : undefined;
    const fr = place ? orderFreight(o.id, place, o.vendor) : null;
    const fm = fr?.match ?? null;
    /* THE ORIGIN — the freight's own, or one picked on the order. */
    const fo = fm && place ? orderOrigin(o.id, fm, place, o.miles) : null;
    const fMiles = fo?.miles ?? o.miles;
    /* THE ORDER'S PRODUCTS — its own (priced in components) and the rest. */
    const prods = [
      {
        key: o.rowId,
        productId: o.productId,
        name: n.product,
        gallons: o.gallons,
        perGal: productTotal / o.gallons,
        amount: productTotal,
        lines: o.components
          .filter((c) => c.group !== "Fee" && c.group !== "Tax")
          .map((c) => (c.key === "base" && o.source.kind === "contract" ? { key: c.key, group: "Contract price", name: o.source.code, perGal: c.perGal, amount: c.amount, missing: undefined } : { key: c.key, group: c.group as string, name: c.name, perGal: c.perGal, amount: c.amount, missing: c.missing })),
        source: o.source,
      },
      ...o.extras.map((x) => ({ key: x.rowId, productId: x.productId, name: productOf(x.productId).name, gallons: x.gallons, perGal: x.perGal, amount: x.amount, lines: x.parts, source: x.source })),
    ];
    const totalGal = prods.reduce((t, x) => t + x.gallons, 0);
    const productsAmount = prods.reduce((t, x) => t + x.amount, 0);
    /* FREIGHT IS ONE ORDER RATE — the distance gives the rate per gallon, and
       each product carries that rate × its own gallons. Before delivery it is
       an estimate. */
    /* EACH PRODUCT AT ITS CATEGORY'S TABLE (Yash, 2026-12-10) — same miles; a
       category the freight has no table for gets $0 and says why. */
    /* BY GALLONS (Yash, 2026-12-17) — the order's gallons pick the range. A
       QUOTE, or a rate adjusted by hand, is put in per product. */
    const shares = prods.map((x) => {
      /* THE PRODUCT'S OWN FREIGHT (z97h2mqc5z) — a contract row can price one
         category; the others go to the next freight that does. */
      const lm = fm && place ? matchForProduct(fm, fr?.all ?? [], x.productId, place) : fm;
      const from = lm && place ? orderOrigin(o.id, lm, place, o.miles) : null;
      const lMiles = from?.miles ?? fMiles;
      const rate = lm ? rateFor(lm, lMiles, x.productId, totalGal) : null;
      const reach = lm && (fr?.all.find((y) => y.freight.id === lm.freight.id)?.level ?? lm.level);
      const source = lm && reach ? (reach === "override" ? "Applied on order" : [sourceText(reach, place, lm.freight, lm.lane), !!lm.lane?.categories.length && CATEGORIES.find((c) => c.id === productOf(x.productId).categoryId)?.name].filter(Boolean).join(" · ")) : "";
      const entry = entryOf(o.id, x.productId, fstate);
      const put = entry ? entryAmounts(entry, x.gallons) : null;
      return { ...x, fm: lm, from, fMiles: lMiles, fSource: source, rate, entry, put, parts: lm && !entry ? rateParts(lm, lMiles, x.productId, totalGal) : [], freight: put ? put.amount : rate ? rate.rate * x.gallons : 0 };
    });
    /* QUOTED AND NOT YET PUT IN — the sheet says so on top; never blocks. */
    const toQuote = fm ? shares.filter((x) => x.rate?.quoted && !x.entry) : [];
    /* A RATE PUT IN HOLDS THE ORIGIN (Yash, 2026-12-17 — to confirm). */
    const fAmount = fm ? shares.reduce((t, x) => t + x.freight, 0) : null;
    /* MANUALLY ADJUSTED — another freight or origin; the original value stays in view. */
    const fAdjusted = !!(fr?.picked || fo?.changed);
    const fFirst = fr?.all[0];
    const fOriginal = fAdjusted && fFirst ? prods.reduce((t, x) => t + rateFor(place ? matchForProduct(fFirst, fr?.all ?? [], x.productId, place) : fFirst, o.miles, x.productId, totalGal).rate * x.gallons, 0) : null;
    /* THE TERMINAL CHANGES ONLY ON A STANDARD FREIGHT (Yash, 2026-12-10). */
    const canMove = fm?.freight.kind === "standard";
    const fShort = fm && row && !scheduled ? shortfallFor(fm.freight, totalGal, row.productId) : null;
    const freightTotal = (fAmount ?? 0) + (fShort?.amount ?? 0);
    const orderLevel =
      billed.reduce((t, x) => t + (x.amount ?? 0), 0) +
      taxes.reduce((t, c) => t + taxAmount(c), 0) +
      perDelivery.reduce((t, x) => t + x.rate * factorOf(holidayOf(x.id)), 0) +
      (fShort?.amount ?? 0);
    const productWithFreight = productsAmount + (fAmount ?? 0);
    return { billed, toReview, taxes, taxIdOf, exemptOf, chargedOf, holidayOf, lineHoliday, factorOf, holidayPill, isExempt, taxAmount, perDelivery, place, fr, fm, fo, fMiles, prods, totalGal, productsAmount, shares, toQuote, fAdjusted, fFirst, fOriginal, canMove, fShort, freightTotal, orderLevel, productWithFreight, total: productWithFreight + orderLevel };
  }, [log, store, hub, allTaxes, fstate, places, ex, hol]);
}

export function OrderDetailsSheet({ order: o, onClose, level }: { order: PricedOrder | null; onClose: () => void; level?: 1 | 2 }) {
  const log = useChangeLog();
  const store = useFees();
  const hub = useHubMap(log.rows, log.entityMap);
  const [reviewing, setReviewing] = React.useState(false);
  const [pickingFreight, setPickingFreight] = React.useState(false);
  const [pickingOrigin, setPickingOrigin] = React.useState(false);
  /* THE BILL FOLDS (old mock) — the product and order sections, each product. */
  const [shut, setShut] = React.useState<Set<string>>(new Set());
  const fold = (k: string, name: string) => {
    const open = !shut.has(k);
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        className="-my-1 -ml-1.5 shrink-0"
        aria-expanded={open}
        aria-label={`${open ? "Fold" : "Unfold"} ${name}`}
        onClick={() =>
          setShut((f) => {
            const n = new Set(f);
            if (n.has(k)) n.delete(k);
            else n.add(k);
            return n;
          })
        }
      >
        {open ? <ChevronDown /> : <ChevronRight />}
      </Button>
    );
  };
  const fstate = useFreight();
  const freightAudit = fstate.audit;
  const ex = useExemptions();
  const [unexempt, setUnexempt] = React.useState<{ taxId: string; name: string } | null>(null);
  const [why, setWhy] = React.useState("");
  const billFor = useOrderBill();
  if (!o) return null;
  const row = log.rows.find((r) => r.id === o.rowId);
  const n = orderLabel(o);
  const scheduled = o.status === "Scheduled";
  const { billed, toReview, taxes, taxIdOf, exemptOf, chargedOf, holidayOf, lineHoliday, factorOf, holidayPill, isExempt, taxAmount, perDelivery, place, fr, fm, fo, fMiles, prods, totalGal, productsAmount, shares, toQuote, fAdjusted, fFirst, fOriginal, canMove, fShort, freightTotal, orderLevel, productWithFreight, total } = billFor(o);
  const setRate = (x: OrderFee, rate: number | null) => setOrderFeeRate(o.id, x.fee.id, rate, x.fee.amount.unit);
  const apply = (xs: OrderFee[], rates: Record<string, number>) => {
    xs.forEach((x) => {
      if (rates[x.fee.id] !== undefined && rates[x.fee.id] !== x.rate) setRate(x, rates[x.fee.id] === x.setupRate && x.setupRate > 0 ? null : rates[x.fee.id]);
      setOrderFee(o.id, x.fee.id, true);
    });
    toast.success(xs.length === 1 ? `${xs[0].fee.name} applied` : `${plural(xs.length, "fee")} applied`);
  };
  /* THE ASSETS FILLED — one row per asset, the gallons shared out. */
  const assets = o.assets
    ? Array.from({ length: o.assets }, (_, i) => ({ name: `${o.assetTypes[0] ?? "Asset"} ${i + 1}`, gal: Math.round(o.gallons / o.assets) }))
    : [{ name: "Tank 1", gal: o.gallons }];
  /* EACH MORE PRODUCT GOES INTO A TANK OF ITS OWN. */
  const moreAssets = o.extras.map((x, i) => ({ name: `Tank ${i + 2}`, product: productOf(x.productId).name, gal: x.gallons }));
  const history: TimelineEntry[] = [
    { at: new Date(o.placedAt).toISOString(), by: "Dispatch", changes: ["Order placed"] },
    ...(!scheduled ? [{ at: new Date(o.deliveredAt).toISOString(), by: "Driver", changes: ["Delivered"] }] : []),
    ...(ex.orderAudit[o.id] ?? []).map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change] })),
    ...(freightAudit[`order:${o.id}`] ?? []).map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change.replace(` on order ${o.id}`, "").replace(` off order ${o.id}`, " off")] })),
    ...Object.values(store.audit)
      .flat()
      .filter((a) => a.change.includes(o.id))
      .map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change.replace(` on order ${o.id}`, "").replace(` · order ${o.id}`, "").replace(` order ${o.id}`, "")] })),
    /* OLDEST FIRST — the card shows the six latest, newest on top. */
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <RecordSheet
      size="full"
      level={level}
      open
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      editTitle={`Delivery order ${o.id}`}
      createTitle=""
      createAction=""
      showCancel={false}
      stepNav={false}
      noFooter
      headerAside={
        /* STATUS BY HAND, FOR THE DEMO (Yash, 2026-11-24) — move the order
           along and watch its fees change. */
        <Select value={o.status} onValueChange={(v) => setOrderStatus(o.id, v as OrderStatus)}>
          <SelectTrigger size="sm" className="h-7 w-auto gap-1.5 border-0 bg-transparent px-0 shadow-none" aria-label="Order status">
            <StatusChip tone={kindTone(ORDER_STATUS_KIND[o.status])} variant="soft">
              {o.status}
            </StatusChip>
          </SelectTrigger>
          <SelectContent>
            {(["Scheduled", "Delivered", "Invoiced"] as OrderStatus[]).map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
      headerSubtitle={
        <span className="text-sm text-muted-foreground">
          {n.customer} | {n.shipto}
        </span>
      }
      onSubmit={onClose}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          {toQuote.length > 0 && (
            /* FREIGHT TO QUOTE (Yash, 2026-12-17) — the press travels to the
               freight line and points at it; nothing is blocked. */
            <BannerCallout
              variant="soft"
              status="caution"
              title="Freight needs a quote"
              action={
                <Button size="sm" className={bannerSoftAction} onClick={() => {
                  /* TO THE LINE, CURSOR IN ITS QUOTE. */
                  attend(`fr-line-${toQuote[0].key}`);
                  document.querySelector<HTMLInputElement>(`#fr-line-${toQuote[0].key} input`)?.focus({ preventScroll: true });
                }}>
                  Enter quote
                </Button>
              }
            >
              {toQuote.length === 1 ? toQuote[0].name : plural(toQuote.length, "product")}
            </BannerCallout>
          )}
          <div className="grid gap-4 md:grid-cols-3">
            <RailCard title="Delivery ticket" icon={<FileText />}>
              <dl className="flex flex-col py-1">
                <RailRow label="Order no." value={o.id} />
                <RailRow label="Invoice" value={o.invoice ?? "—"} />
                <RailRow label="Vendor" value={o.vendor ?? "First party"} />
                <RailRow label="Order type" value={o.orderType} />
              </dl>
            </RailCard>
            <RailCard title="Delivery details" icon={<Truck />}>
              <dl className="flex flex-col py-1">
                <RailRow label="Hub" value={row ? hub(row.shiptoId) : "—"} />
                <RailRow label="Ordered" value={fmtDateTime(o.placedAt)} />
                <RailRow label={scheduled ? "Planned" : "Delivered"} value={fmtDateTime(o.deliveredAt)} />
                <RailRow label="Time on site" value={scheduled ? "—" : `${o.minutesOnSite} min`} />
              </dl>
            </RailCard>
            <RailCard title="Shipment details" icon={<MapPin />}>
              <dl className="flex flex-col py-1">
                <RailRow label="Ship-to" value={shiptoOf(o.shiptoId).address.split(", ").slice(-2).join(", ")} />
                <RailRow label="Distance" value={`${fMiles} mi`} />
                <RailRow label="Rate type" value={o.rateType} />
                <RailRow label="Market" value={o.market} />
              </dl>
            </RailCard>
          </div>

          <SheetSection title="Assets" flush>
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th className={TH}>Asset</th>
                  <th className={TH}>Product</th>
                  <th className={TH}>Status</th>
                  <th className={THR}>Ordered (gal)</th>
                  <th className={THR}>Delivered (gal)</th>
                </tr>
              </thead>
              <tbody>
                {[...assets.map((a) => ({ ...a, product: n.product })), ...moreAssets].map((a) => (
                  <tr key={a.name} className="h-11 border-b border-border last:border-b-0">
                    <td className="px-3">{a.name}</td>
                    <td className="px-3">{a.product}</td>
                    <td className="px-3">{scheduled ? "Scheduled" : "Completed"}</td>
                    <td className="px-3 text-right tabular-nums">{a.gal.toLocaleString()}</td>
                    <td className="px-3 text-right tabular-nums">{scheduled ? "—" : a.gal.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SheetSection>

          <SheetSection title="Billing details" flush>
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col style={{ width: 96 }} />
                <col style={{ width: 196 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 88 }} />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th className={TH}>Charge</th>
                  <th className={TH}>Quantity</th>
                  <th className={TH}>Rate</th>
                  <th className={THR}>Amount</th>
                  <th aria-hidden className={TH} />
                </tr>
              </thead>
              <tbody>
                <tr className="h-11 border-b border-border bg-muted/40">
                  <td colSpan={3} className="px-3 font-medium">
                    <span className="flex items-center gap-1.5">
                      {fold("products", "product level charges")}
                      Product level charges
                    </span>
                  </td>
                  <td className="px-3 text-right font-medium tabular-nums">{money2(productWithFreight)}</td>
                  <td />
                </tr>
                {!shut.has("products") && shares.map((x) => (
                  <React.Fragment key={x.key}>
                    {/* THE PRODUCT — its gallons and everything it carries. */}
                    <tr className="border-b border-border">
                      <td className="px-3 py-1.5 align-top font-medium">
                        <span className="flex min-w-0 items-start gap-1.5 py-1">
                          {fold(x.key, x.name)}
                          <span className="flex min-w-0 flex-col items-start gap-1">
                            <span className="max-w-full truncate">{x.name}</span>
                            {/* WHERE THE FUEL PRICE CAME FROM (Yash, 2026-12-21) — under the
                                name, so the name keeps its width; the contract's code is on
                                the Contract price line below. */}
                            <Pill kind={x.source.kind === "contract" ? "info" : "neutral"} className="shrink-0">
                              {x.source.kind === "contract" ? "Contract" : "Configuration"}
                            </Pill>
                          </span>
                        </span>
                      </td>
                      <td className={`${TD} tabular-nums`}>{x.gallons.toLocaleString()} gal</td>
                      <td className={`${TD} tabular-nums`}>${((x.amount + x.freight) / x.gallons).toFixed(4)}/gal</td>
                      <td className={`${TD} text-right font-medium tabular-nums`}>{money2(x.amount + x.freight)}</td>
                      <td />
                    </tr>
                    {!shut.has(x.key) && x.lines.map((l) => (
                      <tr key={l.key} className="border-b border-border">
                        <td className={`${TD} pl-12`}>
                          <span className="flex min-w-0 flex-col">
                            <span className="flex items-center gap-1.5">
                              {l.group}
                              {l.missing && <MarginMissing />}
                            </span>
                            {l.name !== l.group && <span className="truncate text-xs text-muted-foreground">{l.name}</span>}
                          </span>
                        </td>
                        <td className={`${TD} tabular-nums`}>{x.gallons.toLocaleString()} gal</td>
                        <td className={`${TD} tabular-nums`}>{l.perGal < 0 ? "−" : ""}${Math.abs(l.perGal).toFixed(4)}/gal</td>
                        <td className={`${TD} text-right tabular-nums`}>{money2(l.amount)}</td>
                        <td />
                      </tr>
                    ))}
                    {!shut.has(x.key) && x.fm && x.rate && x.from && (() => { const fm = x.fm; const fo = x.from; const { fMiles, fSource } = x; const fRate = x.rate; const fParts = x.parts; const fGal = gallonRangeText(fm.freight, totalGal); const cat = CATEGORIES.find((c) => c.id === productOf(x.productId).categoryId)?.name ?? "this category"; const quoted = !!fRate.quoted; const e = x.entry; const plain = quoted || !!e; const save = (v: RateEntry | null) => { setOrderFreightRate(o.id, x.productId, v, x.name, quoted); if (v) toast.success(quoted ? `${x.name} freight quoted` : `${x.name} freight rate adjusted`); }; return (
                      /* FREIGHT — this product's rate × its gallons. The origin
                         sits under the rate: the distance from it gives the
                         rate, and on a standard freight it can be changed. */
                      <tr id={`fr-line-${x.key}`} className="group/row border-b border-border">
                        <td className={`${TD} pl-12`}>
                          <span className="flex min-w-0 flex-col">
                            {/* RESET THE GROUP BESIDE ITS NAME (Yash, 2026-12-10), as the
                                terminal's sits beside the terminal; the terminal keeps. */}
                            <span className="flex min-w-0 items-center gap-1">
                              {/* QUOTED OR PUT IN BY HAND — the name alone (Yash, 2026-12-17). */}
                              <span className="truncate">{plain ? "Freight" : `Freight · ${fm.freight.name}`}</span>
                              {/* CHANGE THE FREIGHT GROUP BESIDE ITS NAME (Yash, 2026-12-17) — the whole order's. */}
                              <Button variant="ghost" size="icon-xs" className="-my-1 shrink-0 text-muted-foreground" aria-label="Change freight group" title="Change freight group" onClick={() => setPickingFreight(true)}>
                                <Pencil />
                              </Button>
                              {fr?.picked && (
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  className="-my-1 shrink-0 text-muted-foreground"
                                  aria-label={`Reset freight group to ${fFirst?.freight.name ?? "the system's pick"}`}
                                  title="Reset freight group"
                                  onClick={() => setOrderFreight(o.id, undefined)}
                                >
                                  <RotateCcw />
                                </Button>
                              )}
                            </span>
                            {!plain && (
                              <span className="truncate text-xs text-muted-foreground">
                                {fRate.why === "category" ? `No ${cat} rates` : fRate.why === "distance" ? `No range for ${fRate.miles} mi` : fSource}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className={`${TD} tabular-nums`}>{x.gallons.toLocaleString()} gal</td>
                        <td className={TD}>
                          <span className="flex min-w-0 flex-col items-start">
                            {/* THE RATE OPENS ITS EDIT (Yash, 2026-12-17) — per gallon or
                                the line's total; a quoted line asks for its quote. The
                                reset sits beside it. */}
                            <span className="flex max-w-full items-center gap-1">
                              <FreightRateField
                                per="gal"
                                quoted={quoted}
                                gallons={x.gallons}
                                entry={e}
                                rate={x.put?.rate ?? fRate.rate}
                                name={x.name}
                                hint={
                                  /* THE GALLON RANGE IT USED leads (Yash, 2026-12-24). */
                                  !e && fRate.band && !quoted && (fGal || fParts.length > 1)
                                    ? [fGal, fRate.band, fParts.length > 1 && fParts.map((y) => `${y.label} ${rateOf(y.rate).replace("/gal", "")}`).join(" + ")].filter(Boolean).join(" · ")
                                    : undefined
                                }
                                onSave={save}
                              />
                              {e && (
                                <Button variant="ghost" size="icon-xs" className="-my-1 text-muted-foreground" aria-label={`Reset ${x.name} freight rate`} title="Reset freight rate" onClick={() => save(null)}>
                                  <RotateCcw />
                                </Button>
                              )}
                            </span>
                            {/* A RATE PUT IN HIDES THE ORIGIN (Yash, 2026-12-17) — it no longer gives the price. */}
                            {e ? null : canMove ? (
                              <span className="flex max-w-full items-center gap-1">
                              <button
                                type="button"
                                className="max-w-full truncate rounded-sm text-left text-xs text-muted-foreground underline decoration-dotted underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                                onClick={() => setPickingOrigin(true)}
                                aria-label={`Origin ${fo.origin}, ${fRate.miles} miles. Change origin`}
                              >
                                {fo.origin} · {fRate.miles} mi{fRate.miles !== fMiles ? " RT" : ""}
                              </button>
                              {/* RESET THE TERMINAL ON ITS OWN — the group keeps. */}
                              {fo.changed && (
                                <Button variant="ghost" size="icon-xs" className="-my-1 text-muted-foreground" aria-label={`Reset terminal to ${fo.configured}`} title="Reset terminal" onClick={() => setOrderOrigin(o.id, undefined, fo.origin)}>
                                  <RotateCcw />
                                </Button>
                              )}
                              </span>
                            ) : (
                              <span className="max-w-full truncate text-xs text-muted-foreground">
                                {fo.origin} · {fRate.miles} mi{fRate.miles !== fMiles ? " RT" : ""}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className={`${TD} text-right tabular-nums`}>
                          {/* UNDER THE AMOUNT (Yash, 2026-12-10) — the group or the
                              terminal changed by hand; the original on hover. */}
                          <span className="flex flex-col items-end">
                            <span className="flex items-center justify-end gap-1">
                              <FreightRateField per="total" quoted={quoted} gallons={x.gallons} entry={e} rate={x.put?.rate ?? fRate.rate} name={x.name} onSave={save} />
                            </span>
                            {e ? (
                              quoted ? (
                                <span className="whitespace-nowrap text-xs text-muted-foreground">Quoted</span>
                              ) : (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span tabIndex={0} className="whitespace-nowrap text-xs text-muted-foreground underline decoration-dotted underline-offset-2">
                                      Manually adjusted
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    Original: {rateOf(fRate.rate)} · {money2(fRate.rate * x.gallons)}
                                  </TooltipContent>
                                </Tooltip>
                              )
                            ) : fAdjusted && !quoted && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span tabIndex={0} className="whitespace-nowrap text-xs text-muted-foreground underline decoration-dotted underline-offset-2">
                                    Manually adjusted
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  Original: {fFirst?.freight.name ?? "None"}
                                  {fo.changed ? ` · ${fo.configured}` : ""} · {fOriginal === null ? "—" : money2(fOriginal)}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <span className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                              aria-label={`Take ${fm.freight.name} off`}
                              title="Take off"
                              onClick={() => {
                                setOrderFreight(o.id, null);
                                toast.success(`${fm.freight.name} taken off`);
                              }}
                            >
                              <Trash2 />
                            </Button>
                          </span>
                        </td>
                      </tr>
                    ); })()}
                  </React.Fragment>
                ))}
                <tr className="h-11 border-b border-border bg-muted/40">
                  <td colSpan={3} className="px-3 font-medium">
                    <span className="flex items-center gap-1.5">
                      {fold("orders", "order level charges")}
                      Order level charges <span className="font-normal text-muted-foreground">· Fees & order tax</span>
                    </span>
                  </td>
                  <td className="px-3 text-right font-medium tabular-nums">{money2(orderLevel)}</td>
                  <td />
                </tr>
                {!shut.has("orders") && billed.map((x) => {
                  const q = qtyOf(x.fee, o);
                  return (
                    <React.Fragment key={x.fee.id}>
                    <tr className="group/row h-12 border-b border-border">
                      <td className="px-3 py-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="flex min-w-0 flex-col">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate">Fee · {x.fee.name}</span>
                              {x.manual && <Pill className="shrink-0">Manual</Pill>}
                              {/* REDUCED OR DROPPED (Yash, 2026-12-24) — by multiple fees on
                                  one order; the line stays, with what is charged. */}
                              {x.cut && <Pill kind={x.cut.kind === "dropped" ? "caution" : "info"} className="shrink-0">{x.cut.kind === "dropped" ? "Dropped" : "Reduced"}</Pill>}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {x.state === "applied" ? "Applied on review" : x.why}
                              {x.cut && ` · ${x.cut.text}`}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="px-3 tabular-nums">{q.qty}</td>
                      <RateCell value={x.rate} per={q.per} label={`Rate, ${x.fee.name}`} onCommit={(v) => setRate(x, v === x.setupRate ? null : v)} />
                      <td className="px-3 text-right tabular-nums">{x.amount === null ? <span className="text-muted-foreground">On delivery</span> : money2(x.amount)}</td>
                      <td className="px-2">
                        <span className="flex items-center justify-end gap-0.5">
                          {x.manual && x.setupRate > 0 && <ResetRate name={x.fee.name} onReset={() => setRate(x, null)} />}
                          {x.state === "applied" && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                              aria-label={`Take ${x.fee.name} off`}
                              title="Take off"
                              onClick={() => {
                                setOrderFee(o.id, x.fee.id, false);
                                toast.success(`${x.fee.name} taken off`);
                              }}
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </span>
                      </td>
                    </tr>
                    </React.Fragment>
                  );
                })}
                {!shut.has("orders") && taxes.map((c) => {
                  const hd = lineHoliday(c);
                  const e = hd ? undefined : exemptOf(c);
                  const off = chargedOf(c);
                  const f = factorOf(hd);
                  const zero = f === 0 || isExempt(c);
                  const open = o.status !== "Invoiced";
                  return (
                  <tr key={c.key} className="group/row h-12 border-b border-border">
                    <td className="px-3 py-2">
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span>Tax · {c.name}</span>
                          {hd && <Pill kind="caution" className="shrink-0">{holidayPill(hd)}</Pill>}
                          {zero && e && (
                            /* THE EXEMPTION ON THE LINE (Yash's mock) — the pill carries
                               the certificate; its ✕ removes it on this order. */
                            <span className={cn(PILL_SHAPE, pillColorClass(), "gap-1.5 pl-3", open ? "pr-1" : "pr-3")}>
                              <span className="truncate">{e.cert ? `Exempt · ${e.cert}` : "Exempt"}</span>
                              {open && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      type="button"
                                      className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                                      aria-label={`${c.name}: remove exemption`}
                                      onClick={() => {
                                        setWhy("");
                                        setUnexempt({ taxId: taxIdOf(c), name: c.name });
                                      }}
                                    >
                                      <X className="size-3.5" />
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent>Remove exemption</TooltipContent>
                                </Tooltip>
                              )}
                            </span>
                          )}
                        </span>
                        {hd && <span className="text-xs text-pretty text-muted-foreground">{`${hd.name} · ${periodText(hd)}`}</span>}
                        {zero && e && (
                          <span className="text-xs text-pretty text-muted-foreground">{`${reasonText(e)} · exempted by ${e.by} · ${fmtDateTime(e.at)}`}</span>
                        )}
                        {e && off && (
                          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                            <span className="text-pretty">{`Exemption removed: ${off.reason} · by ${off.by} · ${fmtDateTime(off.at)}`}</span>
                            {open && (
                              <Button
                                variant="link"
                                size="xs"
                                className="h-auto shrink-0 p-0 text-xs"
                                onClick={() => {
                                  setOrderExemption(o.id, taxIdOf(c), null, () => c.name);
                                  toast.success(`Exemption re-applied: ${c.name}`);
                                }}
                              >
                                Re-apply
                              </Button>
                            )}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 tabular-nums">{c.pct === undefined ? `${o.gallons.toLocaleString()} gal` : "—"}</td>
                    <td className={cn("px-3 tabular-nums", zero && "text-muted-foreground line-through")}>{c.pct === undefined ? `$${(c.perGal * (f || 1)).toFixed(4)}/gal` : `${+(c.pct * (f || 1)).toFixed(4)}%`}</td>
                    <td className="px-3 text-right tabular-nums">{money2(taxAmount(c))}</td>
                    <td />
                  </tr>
                  );
                })}
                {!shut.has("orders") && perDelivery.map((t) => {
                  const hd = holidayOf(t.id);
                  const f = factorOf(hd);
                  return (
                  <tr key={t.id} className="h-12 border-b border-border">
                    <td className="px-3 py-2">
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span>Tax · {t.name}</span>
                          {hd && <Pill kind="caution" className="shrink-0">{holidayPill(hd)}</Pill>}
                        </span>
                        {hd && <span className="text-xs text-pretty text-muted-foreground">{`${hd.name} · ${periodText(hd)}`}</span>}
                      </span>
                    </td>
                    <td className="px-3 tabular-nums">1 delivery</td>
                    <td className={cn("px-3 tabular-nums", f === 0 && "text-muted-foreground line-through")}>${(t.rate * (f || 1)).toFixed(2)}/delivery</td>
                    <td className="px-3 text-right tabular-nums">{money2(t.rate * f)}</td>
                    <td />
                  </tr>
                  );
                })}
                {!shut.has("orders") && fm && fShort && (
                  <tr className="h-11 border-b border-border">
                    <td className="py-2 pr-3 pl-6">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">Shortfall fee · {fm.freight.name}</span>
                        <span className="truncate text-xs text-muted-foreground">Minimum load {fShort.min.toLocaleString()} gal</span>
                      </span>
                    </td>
                    <td className="px-3 tabular-nums">{fShort.short.toLocaleString()} gal</td>
                    <td className="px-3 tabular-nums">${fShort.fee.toFixed(2)}/gal</td>
                    <td className="px-3 text-right tabular-nums">{money2(fShort.amount)}</td>
                    <td />
                  </tr>
                )}
                <tr className="h-11 border-b border-border bg-muted/40">
                  <td colSpan={5} className="px-3 font-medium">
                    <span className="flex items-center gap-1.5">
                      {fold("applicable", "applicable items")}
                      Applicable items
                    </span>
                  </td>
                </tr>
                {!shut.has("applicable") && (
                <tr className="h-14 border-b border-border">
                  <td className="px-3">Fees</td>
                  <td colSpan={2} className="px-3 text-muted-foreground">
                    {toReview.length ? plural(toReview.length, "applicable fee") : "No fees to review"}
                  </td>
                  <td colSpan={2} className="px-3 text-right">
                    {toReview.length ? (
                      <Button size="sm" variant="outline" onClick={() => setReviewing(true)}>
                        Review & apply fees
                      </Button>
                    ) : null}
                  </td>
                </tr>
                )}
                {!shut.has("applicable") && fr && !fm && (
                <tr className="h-14 border-b border-border">
                  <td className="px-3">Freight</td>
                  <td colSpan={2} className="px-3 text-muted-foreground">
                    {fr.off ? "Taken off" : "Not auto-applied"}
                  </td>
                  <td colSpan={2} className="px-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => setPickingFreight(true)}>
                      Review & apply freight
                    </Button>
                  </td>
                </tr>
                )}
                <tr className="h-12">
                  <td colSpan={3} className="px-3 text-base font-semibold">
                    {scheduled ? "Estimated total" : "Grand total"}
                  </td>
                  <td className="px-3 text-right text-base font-semibold tabular-nums">{money2(total)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </SheetSection>
        </div>

        <SheetRail>
          <RailCard title="Billing" icon={<Receipt />}>
            <dl className="flex flex-col py-1">
              <RailRow label="Product" value={money2(productsAmount)} />
              <RailRow label="Freight" value={fm ? money2(freightTotal) : "—"} />
              <RailRow label="Fees & taxes" value={money2(orderLevel - (fShort?.amount ?? 0))} />
              <RailRow label="To review" value={plural(toReview.length, "fee")} />
            </dl>
          </RailCard>
          <ActivityCard title="History" entries={history} />
        </SheetRail>
      </div>
      {pickingOrigin && fm && fo && row && (
        <OriginDialog
          options={fo.options}
          configured={fo.configured}
          current={fo.origin}
          rateAt={(mi) => rateFor(fm, mi, row.productId, totalGal)}
          gallons={totalGal}
          onClose={() => setPickingOrigin(false)}
          onApply={(origin) => {
            const had = orderHasEntries(o.id);
            setOrderOrigin(o.id, origin === fo.configured ? undefined : origin, fo.origin);
            setPickingOrigin(false);
            toast.success(had ? `Origin: ${origin} · freight rates reset` : `Origin: ${origin}`);
          }}
        />
      )}
      {pickingFreight && fr && row && (
        <ApplicableFreightDialog
          matches={[
            ...fr.all,
            ...fstate.freights.filter((f) => f.active && f.kind === "standard" && !fr.all.some((m) => m.freight.id === f.id)).map((f) => ({ freight: f, level: "override" as const })),
          ]}
          place={place}
          current={fm?.freight.id ?? null}
          miles={fMiles}
          lines={prods.map((x) => ({ productId: x.productId, gallons: x.gallons }))}
          productId={o.productId}
          onClose={() => setPickingFreight(false)}
          onApply={(m) => {
            setOrderFreight(o.id, fr.all[0]?.freight.id === m.freight.id ? undefined : m.freight.id);
            toast.success(`${m.freight.name} applied`);
            setPickingFreight(false);
          }}
        />
      )}
      {/* REMOVE AN EXEMPTION ON ONE ORDER — a form (a reason), so a Dialog
          with its ✕. The primary stays inactive until a reason is typed, and
          says why on hover (interactions §7b). */}
      <Dialog open={!!unexempt} onOpenChange={(v) => !v && setUnexempt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove exemption from {unexempt?.name}?</DialogTitle>
            <DialogDescription>This order is charged the tax at its rate. The customer stays exempt on other orders.</DialogDescription>
          </DialogHeader>
          <SheetField label="Reason" required>
            <Textarea value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Enter reason" rows={3} autoFocus />
          </SheetField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnexempt(null)}>
              Keep exemption
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={why.trim() ? -1 : 0} className="inline-flex">
                  <Button
                    disabled={!why.trim()}
                    className={cn(!why.trim() && "pointer-events-none")}
                    onClick={() => {
                      if (!unexempt || !why.trim()) return;
                      setOrderExemption(o.id, unexempt.taxId, { reason: why.trim() }, () => unexempt.name);
                      toast.success(`Exemption removed: ${unexempt.name}`);
                      setUnexempt(null);
                    }}
                  >
                    Remove exemption
                  </Button>
                </span>
              </TooltipTrigger>
              {!why.trim() && <TooltipContent>Enter a reason before removing.</TooltipContent>}
            </Tooltip>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ApplyFeesDialog open={reviewing} fees={toReview} order={o} onClose={() => setReviewing(false)} onApply={apply} />
    </RecordSheet>
  );
}

/** APPLY FEES (the earlier mock's dialog) — every offered fee, ticked; the
 *  total follows the ticks; Apply selected adds them to the order. */
function ApplyFeesDialog({
  open,
  fees,
  order: o,
  onClose,
  onApply,
}: {
  open: boolean;
  fees: OrderFee[];
  order: PricedOrder;
  onClose: () => void;
  onApply: (xs: OrderFee[], rates: Record<string, number>) => void;
}) {
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  /* RATES PUT IN HERE — each fee's, from its setup (or its earlier manual rate). */
  const [rates, setRates] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    if (!open) return;
    setPicked(new Set(fees.map((x) => x.fee.id)));
    setRates(Object.fromEntries(fees.map((x) => [x.fee.id, x.rate])));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const facts = orderFactsOf(o);
  const rateOf = (x: OrderFee) => rates[x.fee.id] ?? x.rate;
  const amountOf = (x: OrderFee) => amountAt(x.fee, facts, rateOf(x));
  const chosen = fees.filter((x) => picked.has(x.fee.id));
  const total = chosen.reduce((t, x) => t + (amountOf(x) ?? 0), 0);
  const pending = chosen.some((x) => amountOf(x) === null);
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Apply fees</DialogTitle>
        </DialogHeader>
        <div data-table-variant="T2" className="overflow-hidden rounded-lg border border-border">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col style={{ width: 44 }} />
              <col />
              <col style={{ width: 160 }} />
              <col style={{ width: 110 }} />
              <col style={{ width: 44 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-fp-table-header">
                <th className="px-3 py-2.5 text-left">
                  <Checkbox
                    aria-label="Select all fees"
                    checked={chosen.length === fees.length ? true : chosen.length ? "indeterminate" : false}
                    onCheckedChange={(v) => setPicked(v ? new Set(fees.map((x) => x.fee.id)) : new Set())}
                  />
                </th>
                <th className={TH}>Fee</th>
                <th className={TH}>Rate</th>
                <th className={THR}>Amount</th>
                <th aria-hidden className={TH} />
              </tr>
            </thead>
            <tbody>
              {fees.map((x) => {
                const manual = rateOf(x) !== x.setupRate;
                return (
                  <tr key={x.fee.id} className="h-11 border-b border-border">
                    <td className="px-3">
                      <Checkbox
                        id={`apply-${o.id}-${x.fee.id}`}
                        checked={picked.has(x.fee.id)}
                        onCheckedChange={(v) =>
                          setPicked((s) => {
                            const n = new Set(s);
                            if (v) n.add(x.fee.id);
                            else n.delete(x.fee.id);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td className="px-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <label htmlFor={`apply-${o.id}-${x.fee.id}`} className="truncate">
                          {x.fee.name}
                        </label>
                        {manual && <Pill className="-my-1 shrink-0">Manual</Pill>}
                      </span>
                    </td>
                    <RateCell live value={rateOf(x)} per={qtyOf(x.fee, o).per} label={`Rate, ${x.fee.name}`} onCommit={(v) => setRates((r) => ({ ...r, [x.fee.id]: v }))} />
                    <td className="px-3 text-right tabular-nums">
                      {amountOf(x) === null ? <span className="text-muted-foreground">On delivery</span> : money2(amountOf(x)!)}
                    </td>
                    <td className="px-1">
                      {manual && x.setupRate > 0 && <ResetRate name={x.fee.name} onReset={() => setRates((r) => ({ ...r, [x.fee.id]: x.setupRate }))} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="h-11">
                <td />
                <td className="px-3 font-medium">Total ({chosen.length} selected)</td>
                <td />
                <td className="px-3 text-right font-medium tabular-nums">
                  {total === 0 && pending ? "On delivery" : `${money2(total)}${pending ? " + on delivery" : ""}`}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!chosen.length}
            onClick={() => {
              onApply(chosen, rates);
              onClose();
            }}
          >
            Apply selected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** APPLICABLE FREIGHT — every freight that reaches this ship-to, best first;
 *  a row unfolds its ranges, the one this delivery falls in marked. */
/** CHANGE ORIGIN — the nearest terminals and hubs by road miles, each with
 *  the freight it would come to (z97h2mq5fu). Picking the freight's own
 *  origin puts the order back on it. */
function OriginDialog({
  options,
  configured,
  current,
  rateAt,
  gallons,
  onClose,
  onApply,
}: {
  options: OriginOption[];
  configured: string;
  current: string;
  rateAt: (miles: number) => { rate: number; quoted?: boolean };
  gallons: number;
  onClose: () => void;
  onApply: (origin: string) => void;
}) {
  const [pick, setPick] = React.useState(current);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Change origin</DialogTitle>
        </DialogHeader>
        <div data-table-variant="T2" className="max-h-[60vh] overflow-auto rounded-lg border border-border">
          <RadioGroup value={pick} onValueChange={setPick} className="block" aria-label="Origin">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col style={{ width: 44 }} />
                <col />
                <col style={{ width: 110 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 120 }} />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th aria-hidden className={TH} />
                  <th className={TH}>Origin</th>
                  <th className={TH}>Type</th>
                  <th className={TH}>Road miles</th>
                  <th className={TH}>Freight</th>
                </tr>
              </thead>
              <tbody>
                {options.map((x) => (
                  /* THE WHOLE ROW PICKS IT (Yash, 2026-12-10). */
                  <tr key={x.origin} onClick={() => setPick(x.origin)} className="h-12 cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/50">
                    <td className="px-3">
                      <RadioGroupItem value={x.origin} id={`og-${x.origin}`} aria-label={x.origin} />
                    </td>
                    <td className="px-3">
                      <label htmlFor={`og-${x.origin}`} className="flex min-w-0 items-center gap-2">
                        <span className="truncate">{x.origin}</span>
                        {x.origin === configured && <Pill className="-my-1 shrink-0">Configured</Pill>}
                      </label>
                    </td>
                    <td className="px-3 text-muted-foreground">{x.type}</td>
                    <td className="px-3 tabular-nums">{x.miles} mi</td>
                    <td className="px-3 tabular-nums">{(() => { const r = rateAt(x.miles); return r.quoted ? <span className="text-muted-foreground">Quoted</span> : r.rate ? money2(r.rate * gallons) : <span className="text-muted-foreground">No range</span>; })()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RadioGroup>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pick === current} onClick={() => onApply(pick)}>
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ApplicableFreightDialog({
  matches,
  place,
  current,
  miles,
  lines,
  productId,
  onClose,
  onApply,
}: {
  matches: Match[];
  place: Place | undefined;
  current: string | null;
  miles: number;
  lines: { productId: string; gallons: number }[];
  productId: string;
  onClose: () => void;
  onApply: (m: Match) => void;
}) {
  const [open, setOpen] = React.useState<string | null>(null);
  const gal = lines.reduce((t, x) => t + x.gallons, 0);
  /* CHANGING THE FREIGHT ASKS FIRST — it changes every product's freight. */
  const [confirm, setConfirm] = React.useState<Match | null>(null);
  const cat = productOf(productId).categoryId;
  /** What a product would pay with this freight picked — a contract with no row for it falls to the next. */
  const lineRate = (m: Match, pid: string) => rateFor(place ? matchForProduct({ ...m, level: "override" }, matches, pid, place) : m, miles, pid, gal).rate;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Applicable freight · {miles} mi</DialogTitle>
        </DialogHeader>
        <div data-table-variant="T2" className="max-h-[60vh] overflow-auto rounded-lg border border-border">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col style={{ width: 44 }} />
              <col />
              <col style={{ width: 150 }} />
              <col style={{ width: 120 }} />
              <col style={{ width: 120 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-border bg-fp-table-header">
                <th aria-hidden className={TH} />
                <th className={TH}>Freight group</th>
                <th className={TH}>Rate</th>
                <th className={THR}>Amount</th>
                <th aria-hidden className={TH} />
              </tr>
            </thead>
            <tbody className="[&>tr:last-child]:border-b-0">
              {matches.map((m) => {
                const r = rateFor(m, miles, productId, gal);
                const unfolded = open === m.freight.id;
                const f = m.freight;
                const lane = laneFor(m, productId);
                const ranges =
                  f.kind === "contract"
                    ? lane?.rateType === "range"
                      ? laneBands(lane).map((x) => ({ label: rangeText(x), rate: bandTotal(f, x) }))
                      : []
                    : bandsFor(f, cat, gal).map((b) => ({ label: rangeText(b), rate: b.quoted ? 0 : bandTotal(f, b), quoted: !!b.quoted }));
                return (
                  <React.Fragment key={f.id}>
                    <tr className="h-12 border-b border-border">
                      <td className="px-1 text-center">
                        {ranges.length > 0 && (
                          <Button variant="ghost" size="icon-sm" aria-expanded={unfolded} aria-label={`${unfolded ? "Fold" : "Unfold"} the ranges of ${f.name}`} onClick={() => setOpen(unfolded ? null : f.id)}>
                            {unfolded ? <ChevronDown /> : <ChevronRight />}
                          </Button>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{f.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {m.level === "override" ? "Standard freight" : sourceText(m.level, place, m.freight, lane)}
                            {f.carrierOn ? ` · ${f.carrier}` : ""}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 tabular-nums">{r.quoted ? <span className="text-muted-foreground">Quoted</span> : r.band ? rateOf(r.rate) : <span className="text-muted-foreground">No range</span>}</td>
                      <td className="px-3 text-right tabular-nums">{r.quoted ? <span className="text-muted-foreground">—</span> : money2(lines.reduce((t, x) => t + lineRate(m, x.productId) * x.gallons, 0))}</td>
                      <td className="px-3 text-right">
                        {current === f.id ? (
                          <Pill kind="success">Applied</Pill>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setConfirm(m)}>
                            Apply
                          </Button>
                        )}
                      </td>
                    </tr>
                    {unfolded &&
                      ranges.map((x) => (
                        <tr key={`${f.id}-${x.label}`} className={`h-10 border-b border-border text-muted-foreground ${x.label === r.band ? "bg-muted/60 text-foreground" : ""}`}>
                          <td />
                          <td className="px-3 pl-6">{x.label}</td>
                          <td className="px-3 tabular-nums">{"quoted" in x && x.quoted ? "Quoted" : rateOf(x.rate)}</td>
                          <td colSpan={2} />
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to update this freight?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && `${confirm.freight.name} at ${rateFor(confirm, miles, productId, gal).quoted ? "a quoted rate" : rateOf(rateFor(confirm, miles, productId, gal).rate)} replaces the freight on all ${plural(lines.length, "product")} on this order.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm && onApply(confirm)}>Apply freight</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

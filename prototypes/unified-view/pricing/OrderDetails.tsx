import * as React from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, FileText, MapPin, Receipt, RotateCcw, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { Pill } from "@/components/ui/pill";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { SheetSection } from "@/components/side-sheet/parts";
import { RecordSheet } from "../RecordSheet";
import { ActivityCard, RailCard, RailRow, SheetRail, type TimelineEntry } from "../SheetCards";
import { kindTone } from "../statusKind";
import { fmtDateTime, plural, productOf, shiptoOf, type ConfigRow } from "./changeLog";
import { useChangeLog } from "./changeLogStore";
import { amountAt, feesOnOrder, setOrderFee, setOrderFeeRate, setOrderStatus, syncOwn, useFees, useHubMap, type Fee, type OrderFee } from "./fees";
import { ALL_STATES, useTaxes, type Tax } from "./taxes";
import { customerTenant } from "./tenant";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ORDER_STATUS_KIND, buildOrders, money2, orderFactsOf, orderLabel, type FeeComponents, type OrderStatus, type PricedOrder } from "./orderTrace";

/*
  ORDER DETAILS, FOR THE FEE DEMO (Yash, 2026-11-24) — after the earlier
  mock's delivery order (Order-Pricing.html): the ticket, delivery and
  shipment cards, the assets, then Billing details — product-level charges,
  order-level charges (fees and taxes), Applicable items (the review fees,
  with Review & apply fees), and the grand total. History on the right.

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
      /* The total carries the taxes on fees and the per-delivery taxes too. */
      return [
        ...billed.flatMap((x) => [
          line(`fee-${x.fee.id}`, x.fee.name, x.why, x.amount ?? 0),
          ...taxesOnFee(taxes, x.fee.id, row).map((t) => line(`fee-tax-${x.fee.id}-${t.id}`, `Tax · ${t.name}`, x.fee.name, ((x.amount ?? 0) * t.rate) / 100)),
        ]),
        ...perDeliveryTaxes(taxes, row).map((t) => line(`tax-delivery-${t.id}`, `Tax · ${t.name}`, "Per delivery", t.rate)),
      ];
    },
    [store, hub, taxes]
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
function qtyOf(f: Fee, o: PricedOrder): { qty: string; per: string } {
  const a = f.amount;
  const hours = Math.ceil(o.minutesOnSite / 60);
  const units = a.per === "gallon" ? o.gallons : a.per === "asset" ? o.assets : a.per === "hour" ? hours : a.per === "mile" ? o.miles : 1;
  const unit = a.per === "gallon" ? "gal" : a.per === "asset" ? "assets" : a.per === "hour" ? "hr" : a.per === "mile" ? "mi" : "nos";
  const per = a.per === "gallon" ? "/gal" : a.per === "asset" ? "/asset" : a.per === "hour" ? "/hr" : a.per === "mile" ? "/mi" : "/delivery";
  if (a.unit === "%") return { qty: "—", per: "%" };
  return { qty: `${units.toLocaleString()} ${unit}`, per };
}

/* ---------------------------------------------------------- taxes on fees -- */

const stateOfShipto = (shiptoId: string) => shiptoOf(shiptoId).address.split(", ").slice(-1)[0] ?? "";
/** A tax for this ticket: active, the customer's tenant's, and the ship-to's state. */
function taxReaches(t: Tax, row: ConfigRow) {
  if (!t.active || t.type !== "excise") return false;
  if (t.tenant && t.tenant !== customerTenant(row.customerId)) return false;
  const st = stateOfShipto(row.shiptoId);
  /* Counties are not on the sample ship-tos — a state match stands in. */
  return t.jurisdiction.some((j) => j.state === ALL_STATES || j.state === st);
}
/** The excise taxes charged on a fee: per unit, amount based, %, the fee picked. */
export function taxesOnFee(taxes: Tax[], feeId: string, row: ConfigRow): Tax[] {
  return taxes.filter((t) => t.per === "unit" && t.basis === "amount" && t.unit === "%" && t.fees.includes(feeId) && taxReaches(t, row));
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

/** Reset to the setup's rate — only when the setup had one. */
function ResetRate({ name, onReset }: { name: string; onReset: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Reset ${name} to its setup rate`} title="Reset rate" onClick={onReset}>
      <RotateCcw />
    </Button>
  );
}

export function OrderDetailsSheet({ order: o, onClose, level }: { order: PricedOrder | null; onClose: () => void; level?: 1 | 2 }) {
  const log = useChangeLog();
  const store = useFees();
  const { taxes: allTaxes } = useTaxes();
  const hub = useHubMap(log.rows, log.entityMap);
  const [reviewing, setReviewing] = React.useState(false);
  const [folded, setFolded] = React.useState<Set<string>>(new Set());
  if (!o) return null;
  const row = log.rows.find((r) => r.id === o.rowId);
  const n = orderLabel(o);
  const scheduled = o.status === "Scheduled";
  const fees = row ? feesOnOrder(o.id, row, hub(row.shiptoId), orderFactsOf(o), store) : [];
  const billed = fees.filter((x) => x.state === "charged" || x.state === "applied" || x.state === "pending");
  const toReview = fees.filter((x) => x.state === "offered");
  const sum = (keep: (g: string) => boolean) => o.components.filter((c) => keep(c.group)).reduce((t, c) => t + c.amount, 0);
  const productTotal = sum((g) => g !== "Fee" && g !== "Tax");
  const taxes = o.components.filter((c) => c.group === "Tax");
  /* TAX ON A FEE — a % of the fee's amount, under the fee. */
  const feeTax = (x: OrderFee) =>
    row && x.amount !== null ? taxesOnFee(allTaxes, x.fee.id, row).map((t) => ({ tax: t, amount: (x.amount! * t.rate) / 100 })) : [];
  /* PER DELIVERY — once on the ticket; in the estimate before delivery too. */
  const perDelivery = row ? perDeliveryTaxes(allTaxes, row) : [];
  const orderLevel =
    billed.reduce((t, x) => t + (x.amount ?? 0) + feeTax(x).reduce((u, y) => u + y.amount, 0), 0) +
    taxes.reduce((t, c) => t + c.amount, 0) +
    perDelivery.reduce((t, x) => t + x.rate, 0);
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
  const history: TimelineEntry[] = [
    { at: new Date(o.placedAt).toISOString(), by: "Dispatch", changes: ["Order placed"] },
    ...(!scheduled ? [{ at: new Date(o.deliveredAt).toISOString(), by: "Driver", changes: ["Delivered"] }] : []),
    ...Object.values(store.audit)
      .flat()
      .filter((a) => a.change.includes(o.id))
      .map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change.replace(` on order ${o.id}`, "").replace(` · order ${o.id}`, "").replace(` order ${o.id}`, "")] })),
  ].sort((a, b) => b.at.localeCompare(a.at));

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
                <RailRow label="Distance" value={`${o.miles} mi`} />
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
                {assets.map((a) => (
                  <tr key={a.name} className="h-11 border-b border-border last:border-b-0">
                    <td className="px-3">{a.name}</td>
                    <td className="px-3">{n.product}</td>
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
                <col style={{ width: 110 }} />
                <col style={{ width: 170 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 80 }} />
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
                    Product level charges
                  </td>
                  <td className="px-3 text-right font-medium tabular-nums">{money2(productTotal)}</td>
                  <td />
                </tr>
                <tr className="h-11 border-b border-border">
                  <td className="px-3">{n.product}</td>
                  <td className="px-3 tabular-nums">{o.gallons.toLocaleString()} gal</td>
                  <td className="px-3 tabular-nums">${(productTotal / o.gallons).toFixed(4)}/gal</td>
                  <td className="px-3 text-right tabular-nums">{money2(productTotal)}</td>
                  <td />
                </tr>
                <tr className="h-11 border-b border-border bg-muted/40">
                  <td colSpan={3} className="px-3 font-medium">
                    Order level charges <span className="font-normal text-muted-foreground">· Fees & order tax</span>
                  </td>
                  <td className="px-3 text-right font-medium tabular-nums">{money2(orderLevel)}</td>
                  <td />
                </tr>
                {billed.map((x) => {
                  const q = qtyOf(x.fee, o);
                  const onIt = feeTax(x);
                  const open = !folded.has(x.fee.id);
                  return (
                    <React.Fragment key={x.fee.id}>
                    <tr className="group/row h-12 border-b border-border">
                      <td className="px-3 py-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {onIt.length > 0 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-expanded={open}
                              aria-label={`${open ? "Fold" : "Unfold"} the taxes on ${x.fee.name}`}
                              onClick={() =>
                                setFolded((f) => {
                                  const n = new Set(f);
                                  if (n.has(x.fee.id)) n.delete(x.fee.id);
                                  else n.add(x.fee.id);
                                  return n;
                                })
                              }
                            >
                              {open ? <ChevronDown /> : <ChevronRight />}
                            </Button>
                          )}
                          <span className="flex min-w-0 flex-col">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate">Fee · {x.fee.name}</span>
                              {x.manual && <Pill className="-my-1 shrink-0">Manual</Pill>}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{x.state === "applied" ? "Applied on review" : x.why}</span>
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
                    {open &&
                      onIt.map((y) => (
                        <tr key={`${x.fee.id}-${y.tax.id}`} className="h-11 border-b border-border">
                          <td className="py-2 pr-3 pl-12 text-muted-foreground">Tax · {y.tax.name}</td>
                          <td className="px-3 tabular-nums text-muted-foreground">{money2(x.amount ?? 0)}</td>
                          <td className="px-3 tabular-nums text-muted-foreground">{y.tax.rate}%</td>
                          <td className="px-3 text-right tabular-nums">{money2(y.amount)}</td>
                          <td />
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
                {taxes.map((c) => (
                  <tr key={c.key} className="h-12 border-b border-border">
                    <td className="px-3">Tax · {c.name}</td>
                    <td className="px-3 tabular-nums">{o.gallons.toLocaleString()} gal</td>
                    <td className="px-3 tabular-nums">${c.perGal.toFixed(4)}/gal</td>
                    <td className="px-3 text-right tabular-nums">{money2(c.amount)}</td>
                    <td />
                  </tr>
                ))}
                {perDelivery.map((t) => (
                  <tr key={t.id} className="h-12 border-b border-border">
                    <td className="px-3">Tax · {t.name}</td>
                    <td className="px-3 tabular-nums">1 delivery</td>
                    <td className="px-3 tabular-nums">${t.rate.toFixed(2)}/delivery</td>
                    <td className="px-3 text-right tabular-nums">{money2(t.rate)}</td>
                    <td />
                  </tr>
                ))}
                <tr className="h-11 border-b border-border bg-muted/40">
                  <td colSpan={5} className="px-3 font-medium">
                    Applicable items
                  </td>
                </tr>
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
                <tr className="h-12">
                  <td colSpan={3} className="px-3 text-base font-semibold">
                    {scheduled ? "Estimated total" : "Grand total"}
                  </td>
                  <td className="px-3 text-right text-base font-semibold tabular-nums">{money2(productTotal + orderLevel)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </SheetSection>
        </div>

        <SheetRail>
          <RailCard title="Billing" icon={<Receipt />}>
            <dl className="flex flex-col py-1">
              <RailRow label="Product" value={money2(productTotal)} />
              <RailRow label="Fees & taxes" value={money2(orderLevel)} />
              <RailRow label="To review" value={plural(toReview.length, "fee")} />
            </dl>
          </RailCard>
          <ActivityCard title="History" entries={history} />
        </SheetRail>
      </div>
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

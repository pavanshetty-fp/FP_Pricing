import type { ConfigRow, EntityMap } from "./changeLog";
import { placeOfConfig } from "./bulkRules";
import { marketPoint } from "./changeLogStore";
import { amountOn, feesOnRow, isCharged, perGallon, ruleHolds, type Fee, type OrderFacts } from "./fees";
import { matchForProduct, matchesFor, originByName, rateFor, shortfallFor, type Match } from "./freight";
import { settleFees, type FeeCut, type MultiFee } from "./multiFee";
import { cityOfMarket, roadMiles, townPoint, type Point } from "./nearestMarket";
import { productOf, shiptoOf } from "./seed";

/*
  THE LOAD A NOTICE PRICES (Yash, 2026-12-23) — a price per gallon depends on
  how much is delivered and how far: freight by gallons and miles, the
  shortfall on a minimum load, fees per delivery or by quantity range.

  A QUANTITY TEMPLATE says how many gallons, per product category and
  products. A notice rule picks one, or sets one quantity of its own (Custom).

  · A product sits in one row; a product category the template is not
    configured for takes its default on the notice rule, 1,000 gallons until it
    is changed there.
  · WHERE THE MILES START (PM, 2026-12-24) — the freight's own benchmark, hub
    or contract origin; with none of those, the address of the price's market.
    Nobody picks it here and no screen or email says it.
*/

export const ASSUMED_GALLONS = 1000;

export interface QuantityRow {
  categoryId: string;
  /** null = every product in the category. */
  productIds: string[] | null;
  gallons: number;
}
export interface QuantityTemplate {
  id: string;
  name: string;
  rows: QuantityRow[];
  editedAt: number;
  editedBy: string;
}
/** The gallons a line is priced at. */
export interface Basis {
  gallons: number;
}

/** The row that prices a product: one that names it, or takes its whole category. */
export const rowFor = (rows: QuantityRow[], productId: string): QuantityRow | undefined =>
  rows.find((x) => x.productIds?.includes(productId)) ?? rows.find((x) => x.productIds === null && x.categoryId === productOf(productId).categoryId);

/** `defaults` — the notice rule's gallons per product category, for a product without a row. */
export const basisFrom = (t: Pick<QuantityTemplate, "rows">, productId: string, defaults?: Record<string, number>): Basis => ({
  gallons: rowFor(t.rows, productId)?.gallons || defaults?.[productOf(productId).categoryId] || ASSUMED_GALLONS,
});

export const galOf = (n: number) => `${n.toLocaleString()} gal`;
/** "Based on 1,000 gal" — under the product in the email. */
export const basisText = (b: Basis) => `Based on ${galOf(b.gallons)}`;

/** Where a terminal, yard, hub or origin group sits — its town's centre. */
function pointOf(origin: string): Point | null {
  const plant = originByName(origin)?.plants[0] ?? origin;
  return cityOfMarket(plant.replace(/ (terminal|yard|hub)$/, ""))?.point ?? null;
}
/** The freight's own start; "" when it goes by the order's actual terminal. */
function ownStart(m: Match | undefined, hub: string): string {
  if (!m) return "";
  if (m.freight.kind === "contract") return m.lane?.origin ?? "";
  return m.freight.start === "benchmark" ? m.freight.benchmark : m.freight.start === "hub" ? hub : "";
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** A fee the load decides: per delivery, or by quantity or distance range.
 *  Per-gallon fees are in the configured price already; the rest (hours on
 *  site, assets, days, a person's review) are known only on the order. */
function loadDecides(f: Fee, miles: number | null): boolean {
  const a = f.amount;
  if (f.review || f.applicableType === "extraction" || a.unit === "%") return false;
  if (f.when === "rule" && (!f.rule.conds.length || f.rule.conds.some((c) => c.kind !== "quantity"))) return false;
  if (a.per === "asset" || a.per === "hour" || (a.per === "mile" && miles === null)) return false;
  return a.kind === "flat" ? a.per !== "gallon" || f.when === "rule" : a.rangeBy === "quantity" || (a.rangeBy === "distance" && miles !== null);
}

/** A plain delivery of `gallons` — what a fee reads when no order exists yet. */
const factsOfLoad = (gallons: number, miles: number | null, t: number): OrderFacts => ({
  orderType: "Delivery",
  createdAt: t,
  plannedAt: t,
  deliveredAt: t,
  orderedGallons: gallons,
  deliveredGallons: gallons,
  assetTypes: [],
  assets: 0,
  miles: miles ?? 0,
  minutesOnSite: null,
  productTotal: 0,
  vendor: null,
});
const onLoad = (f: Fee, miles: number | null, facts: OrderFacts) => loadDecides(f, miles) && (f.when !== "rule" || ruleHolds(f.rule, facts) === "yes");

/** The freight that prices this ship-to × product, and its miles from the
 *  freight's own start, else from its market; null when neither has a place. */
function freightOf(r: ConfigRow, ents: EntityMap) {
  const place = placeOfConfig(r, ents);
  const all = matchesFor(place, null);
  const m = all[0] ? matchForProduct(all[0], all, r.productId, place) : undefined;
  const from = pointOf(ownStart(m, place.hub)) ?? marketPoint(r.market);
  const to = townPoint(shiptoOf(r.shiptoId).address);
  return { hub: place.hub, m, miles: from && to ? roadMiles(from, to) : null };
}
export const loadMiles = (r: ConfigRow, ents: EntityMap) => freightOf(r, ents).miles;

export interface LoadFee {
  fee: Fee;
  /** $/gal on the load, after Multiple fees on one order. */
  value: number;
  cut?: FeeCut;
}
/** THE FEES ON A LOAD, FOR THE PRICE SUMMARY (Yash, 2026-12-24) — the
 *  per-gallon ones and the ones the load decides, settled as on an order. A
 *  fee known only on the order (a day, hours on site, a review) is not in it. */
export function loadFees(fees: Fee[], gallons: number, miles: number | null, t: number, multi: MultiFee | undefined): LoadFee[] {
  const facts = factsOfLoad(gallons, miles, t);
  const lines = fees
    .map((f) => ({ fee: f, id: f.id, amount: isCharged(f) && perGallon(f) ? perGallon(f) * gallons : onLoad(f, miles, facts) ? (amountOn(f, facts) ?? 0) : 0 }))
    .filter((x) => x.amount > 0);
  const settled = settleFees(lines, multi);
  return lines.map((x, i) => ({ fee: x.fee, value: round4(settled[i].amount / gallons), cut: settled[i].cut }));
}

export interface LoadCosts {
  /** $/gal, the shortfall on a minimum load spread over the gallons in it. */
  freight: number;
  /** No rate for this load — the freight is put in on the order. */
  quoted: boolean;
  /** $/gal, one per fee the load decides. */
  fees: { name: string; value: number }[];
}

/** What a load of `b` costs this price in freight and fees, per gallon. */
export function loadCosts(r: ConfigRow, ents: EntityMap, b: Basis, t: number): LoadCosts {
  const { hub, m, miles } = freightOf(r, ents);

  let freight = 0;
  let quoted = false;
  if (m) {
    const flat = m.freight.kind === "contract" && m.lane?.rateType === "flat";
    const rate = miles === null && !flat ? null : rateFor(m, miles ?? 0, r.productId, b.gallons);
    if (!rate || rate.quoted || rate.band === null) quoted = true;
    else freight = round4(rate.rate + (shortfallFor(m.freight, b.gallons, r.productId)?.amount ?? 0) / b.gallons);
  }

  const facts = factsOfLoad(b.gallons, miles, t);
  const fees = feesOnRow(r, hub)
    .filter((x) => x.state === "applied" && onLoad(x.fee, miles, facts))
    .map((x) => ({ name: x.fee.name, value: round4((amountOn(x.fee, facts) ?? 0) / b.gallons) }))
    .filter((x) => x.value !== 0);
  return { freight, quoted, fees };
}

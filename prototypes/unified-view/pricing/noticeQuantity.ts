import type { ConfigRow, EntityMap } from "./changeLog";
import { placeOfConfig } from "./bulkRules";
import { amountOn, feesOnRow, ruleHolds, type Fee, type OrderFacts } from "./fees";
import { matchesFor, originByName, rateFor, shortfallFor, type Match } from "./freight";
import { cityOfMarket, roadMiles, townPoint, type Point } from "./nearestMarket";
import { productOf, shiptoOf } from "./seed";

/*
  THE LOAD A NOTICE PRICES (Yash, 2026-12-23) — a price per gallon depends on
  how much is delivered and from where: freight by gallons and miles, the
  shortfall on a minimum load, fees per delivery or by quantity range.

  A QUANTITY TEMPLATE says it per product category and products: how many
  gallons, from which benchmark terminal. A notice rule picks one, or sets
  one quantity and terminal of its own (Custom).

  · A product sits in one row; the rest take the notice rule's Other product
    categories, 1,000 gallons until it is changed there.
  · The benchmark terminal set here wins over the freight's own start.
    OPEN (Akshay) — to confirm, and what to charge when none is set. Today
    the freight's own benchmark, hub or contract origin is used; with none of
    those the freight reads "Quoted on order".
*/

export const ASSUMED_GALLONS = 1000;

export interface QuantityRow {
  categoryId: string;
  /** null = every product in the category. */
  productIds: string[] | null;
  gallons: number;
  /** "" = not set. */
  terminal: string;
}
export interface QuantityTemplate {
  id: string;
  name: string;
  rows: QuantityRow[];
  editedAt: number;
  editedBy: string;
}
/** The gallons a line is priced at, and the terminal it lifts from ("" = none). */
export interface Basis {
  gallons: number;
  terminal: string;
}

/** The row that prices a product: one that names it, or takes its whole category. */
export const rowFor = (rows: QuantityRow[], productId: string): QuantityRow | undefined =>
  rows.find((x) => x.productIds?.includes(productId)) ?? rows.find((x) => x.productIds === null && x.categoryId === productOf(productId).categoryId);

/** `others` — the notice rule's own quantity, for a product without a row. */
export function basisFrom(t: Pick<QuantityTemplate, "rows">, productId: string, others: Basis): Basis {
  const row = rowFor(t.rows, productId) ?? others;
  return { gallons: row.gallons || ASSUMED_GALLONS, terminal: row.terminal };
}

export const galOf = (n: number) => `${n.toLocaleString()} gal`;
/** "Based on 1,000 gal from Pasadena terminal" — under the product in the email. */
export const basisText = (b: Basis) => `Based on ${galOf(b.gallons)}${b.terminal ? ` from ${b.terminal}` : ""}`;

/** Where a terminal, yard, hub or origin group sits — its town's centre. */
function pointOf(origin: string): Point | null {
  const plant = originByName(origin)?.plants[0] ?? origin;
  return cityOfMarket(plant.replace(/ (terminal|yard|hub)$/, ""))?.point ?? null;
}
/** The freight's own start, when no benchmark terminal is given. */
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
  const place = placeOfConfig(r, ents);
  const m = matchesFor(place, null)[0] as Match | undefined;
  const from = pointOf(b.terminal || ownStart(m, place.hub));
  const to = townPoint(shiptoOf(r.shiptoId).address);
  const miles = from && to ? roadMiles(from, to) : null;

  let freight = 0;
  let quoted = false;
  if (m) {
    const flat = m.freight.kind === "contract" && m.lane?.rateType === "flat";
    const rate = miles === null && !flat ? null : rateFor(m, miles ?? 0, r.productId, b.gallons);
    if (!rate || rate.quoted || rate.band === null) quoted = true;
    else freight = round4(rate.rate + (shortfallFor(m.freight, b.gallons, r.productId)?.amount ?? 0) / b.gallons);
  }

  const facts: OrderFacts = {
    orderType: "Delivery",
    createdAt: t,
    plannedAt: t,
    deliveredAt: t,
    orderedGallons: b.gallons,
    deliveredGallons: b.gallons,
    assetTypes: [],
    assets: 0,
    miles: miles ?? 0,
    minutesOnSite: null,
    productTotal: 0,
    vendor: null,
  };
  const fees = feesOnRow(r, place.hub)
    .filter((x) => x.state === "applied" && loadDecides(x.fee, miles) && (x.fee.when !== "rule" || ruleHolds(x.fee.rule, facts) === "yes"))
    .map((x) => ({ name: x.fee.name, value: round4((amountOn(x.fee, facts) ?? 0) / b.gallons) }))
    .filter((x) => x.value !== 0);
  return { freight, quoted, fees };
}

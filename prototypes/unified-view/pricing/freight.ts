import * as React from "react";
import { CURRENT_USER, DAY, NOW } from "./changeLog";
import { PRODUCTS, SHIPTOS } from "./seed";
import { customerTenant, type TenantId } from "./tenant";
import { HUBS } from "./pricingConfig";
import { ALL_STATES, type JurisdictionRow } from "./taxes";

/*
  PRICING SETUP › FREIGHT (Yash, 2026-12-07) — the freight artifact, as on dev
  (customer-pricing origin/dev, src/modules/freight) plus the freight
  assignment ticket (ClickUp z97h2mq5fu: Market in Apply to, ship-to pins,
  the 7-level precedence, order-level override).

  · Contract freight — one customer, lane by lane: an origin (terminal, bulk
    plant or origin group), the customer's ship-tos, a rate per gallon (flat
    or by mileage range).
  · Standard freight — mileage bands (base + fuel surcharge + pump fee), for
    the hubs and states/counties it applies to; one table or a table
    per group of product categories; a carrier narrows it to that carrier's
    loads. Distance from the actual terminal, a benchmark terminal or the
    hub, one-way or round trip.
  · Header fee (both) — a minimum load; gallons short are charged per gallon.
  · Every rate is $/gal. Freight is not taxed (dev: no tax stacks on it).

  WHICH FREIGHT AN ORDER GETS — override on the order › contract › pinned on
  the ship-to (No freight too) › market › hub › county › state › all
  ship-tos. Within a level
  a carrier's freight wins on its own loads, then the latest saved.
*/

export type FreightKind = "contract" | "standard";
export const KIND_LABEL: Record<FreightKind, string> = { contract: "Contract", standard: "Standard" };

/** A mileage band of standard freight. `end` null = no limit. */
export interface Band {
  start: number;
  end: number | null;
  base: number;
  /** $/gal, when the fee is fixed per band. */
  fuel: number;
  pump: number;
  /** QUOTED (Yash, 2026-12-17) — the last range only: no rate here, the
   *  freight is quoted on the order. */
  quoted?: boolean;
}
/** A gallon range — the order's gallons it prices. `end` null = no limit. */
export interface GallonRange {
  start: number;
  end: number | null;
}
export interface RateGroup {
  name: string;
  /** Category ids it prices — each category in one group only. */
  categories: string[];
  /** BY GALLONS — the order's gallons the group prices (rateMode "gallons"). */
  gallons?: GallonRange;
  bands: Band[];
}
/** A contract range — miles to $/gal. */
export interface LaneRange {
  start: number;
  end: number | null;
  rate: number;
}
export type LaneRate = "flat" | "range";
export interface Lane {
  origin: string;
  /** Ship-to ids of the contract's customer; [] = all of them. */
  shiptos: string[];
  rateType: LaneRate;
  flat: number;
  ranges: LaneRange[];
}
export type HeaderLevel = "order" | "product";
export interface HeaderRow {
  category: string;
  /** "" = every product of the category. */
  product: string;
  minGal: number;
  fee: number;
}
export interface HeaderFee {
  on: boolean;
  level: HeaderLevel;
  minGal: number;
  fee: number;
  rows: HeaderRow[];
}
export type FreightStart = "actual" | "benchmark" | "hub";
export const START_LABEL: Record<FreightStart, string> = { actual: "Actual terminal", benchmark: "Benchmark terminal", hub: "Hub" };
export type MilesCalc = "oneway" | "round";
export const MILES_LABEL: Record<MilesCalc, string> = { oneway: "One-way (Point to point)", round: "Round trip" };
export type MultiDrop = "each" | "sum";
export const MULTI_LABEL: Record<MultiDrop, string> = { each: "Treat each delivery independently", sum: "Sum of all legs" };
/** APPLY TO — one scope per standard freight (Yash, 2026-12-10); several
 *  values inside it. No scope = a general freight, applied on the order or
 *  added on a ship-to, never on its own. */
export type Scope = "none" | "market" | "hub" | "geo";
export const SCOPE_LABEL: Record<Scope, string> = { none: "No scope", market: "Market", hub: "Hub", geo: "State and county" };
export type FeeType = "fixed" | "percent";
export type RateMode = "one" | "category" | "gallons";

export interface Freight {
  id: string;
  name: string;
  kind: FreightKind;
  active: boolean;
  /** When it was last saved — the later one wins a tie. */
  savedAt: number;
  header: HeaderFee;
  // contract
  customer: string;
  lanes: Lane[];
  // standard
  carrierOn: boolean;
  carrier: string;
  /** APPLY TO — one scope; its values below. Customer and ship-to are not
   *  here: those are added on the ship-to (z97h2mq5fu). */
  scope: Scope;
  /** Market names (the OPIS city on the pricing row). */
  markets: string[];
  hubs: string[];
  /** State and county: each state, its counties narrowing it (none = the whole state). */
  jurisdiction: JurisdictionRow[];
  start: FreightStart;
  benchmark: string;
  miles: MilesCalc;
  multi: MultiDrop;
  fuelOn: boolean;
  fuelType: FeeType;
  fuelPct: number;
  pumpOn: boolean;
  pumpType: FeeType;
  pumpPct: number;
  rateMode: RateMode;
  bands: Band[];
  groups: RateGroup[];
  tenant?: TenantId;
}

export interface OriginGroup {
  id: string;
  name: string;
  plants: string[];
}

/* ORIGINS — the terminals and bulk plants loads lift from. */
export const TERMINALS = [
  "Pasadena terminal",
  "Port Arthur terminal",
  "Port Fourchon terminal",
  "Morgan City terminal",
  "Odessa terminal",
  "Galveston terminal",
  "Texas City terminal",
  "Natchez terminal",
  "Houma terminal",
];
export const BULK_PLANTS = ["Pecos yard", "Hobbs yard", "Vidalia yard", "Lufkin yard", "Nacogdoches yard", "Sulphur yard"];
export const PLANTS = [...TERMINALS, ...BULK_PLANTS];
export const plantType = (p: string) => (BULK_PLANTS.includes(p) ? "Bulk plant" : "Terminal");
/** The hubs freight can apply to. */
export const HUB_NAMES = HUBS.filter((h) => h.endsWith(" hub"));

// ------------------------------------------------------------------- seed --

const NO_HEADER: HeaderFee = { on: false, level: "order", minGal: 0, fee: 0, rows: [] };
const base = (f: Partial<Freight> & Pick<Freight, "id" | "name" | "kind">, i: number): Freight => ({
  active: true,
  savedAt: NOW - (60 - i * 4) * DAY,
  header: NO_HEADER,
  customer: "",
  lanes: [],
  carrierOn: false,
  carrier: "",
  markets: [],
  hubs: [],
  jurisdiction: [{ state: ALL_STATES, counties: [] }],
  start: "actual",
  benchmark: "",
  miles: "oneway",
  multi: "each",
  fuelOn: false,
  fuelType: "fixed",
  fuelPct: 20,
  pumpOn: false,
  pumpType: "fixed",
  pumpPct: 10,
  rateMode: "one",
  bands: [],
  groups: [],
  ...f,
  /* A SEED'S SCOPE FOLLOWS ITS VALUES — markets, hubs, counties or states. */
  scope:
    f.scope ??
    (f.markets?.length
      ? "market"
      : f.hubs?.length
        ? "hub"
        : f.jurisdiction?.some((x) => x.state !== ALL_STATES)
          ? "geo"
          : "none"),
});
/** Bands every `step` miles from 0, the last one open, the rate rising each step. */
function steps(step: number, n: number, from: number, rise: number, fuel = 0, pump = 0): Band[] {
  return Array.from({ length: n }, (_, i) => ({
    start: i === 0 ? 0 : i * step + 1,
    end: i === n - 1 ? null : (i + 1) * step,
    base: Number((from + rise * i).toFixed(4)),
    fuel,
    pump,
  }));
}
/** The last range quoted — the freight is put in on the order (Yash, 2026-12-17). */
const quoteLast = (bs: Band[], end: number): Band[] => bs.map((b, i) => (i === bs.length - 1 ? { ...b, end, base: 0, fuel: 0, pump: 0, quoted: true } : b));
/** Ranges that stop at the last one's end — past it, the freight is quoted. */
const upTo = (bs: Band[], end: number): Band[] => bs.map((b, i) => (i === bs.length - 1 ? { ...b, end } : b));
const shiptosOf = (customer: string, n: number) =>
  SHIPTOS.filter((s) => s.customerId === customer)
    .slice(0, n)
    .map((s) => s.id);

const SEED_ITEMS: (Partial<Freight> & Pick<Freight, "id" | "name" | "kind">)[] = [
  {
    id: "fr-gulf-coast",
    name: "Gulf Coast standard",
    kind: "standard",
    fuelOn: true,
    fuelType: "percent",
    fuelPct: 20,
    jurisdiction: [
      { state: "TX", counties: [] },
      { state: "LA", counties: [] },
      { state: "MS", counties: [] },
      { state: "AL", counties: [] },
    ],
    bands: quoteLast(steps(25, 6, 0.045, 0.015), 150),
  },
  {
    id: "fr-texas",
    name: "Texas intrastate",
    kind: "standard",
    jurisdiction: [{ state: "TX", counties: [] }],
    bands: upTo(steps(30, 4, 0.05, 0.014), 120),
  },
  {
    id: "fr-austin-hub",
    name: "Austin hub",
    kind: "standard",
    hubs: ["Austin hub"],
    start: "hub",
    rateMode: "gallons",
    groups: [
      { name: "", categories: [], gallons: { start: 0, end: 1000 }, bands: steps(35, 5, 0.072, 0.018) },
      { name: "", categories: [], gallons: { start: 1001, end: 3000 }, bands: steps(35, 5, 0.064, 0.017) },
      { name: "", categories: [], gallons: { start: 3001, end: 6000 }, bands: steps(35, 5, 0.058, 0.017) },
      { name: "", categories: [], gallons: { start: 6001, end: null }, bands: steps(35, 5, 0.05, 0.015) },
    ],
  },
  {
    id: "fr-austin-market",
    name: "Austin market",
    kind: "standard",
    markets: ["Austin"],
    rateMode: "category",
    groups: [
      { name: "Diesel and biofuels", categories: ["diesel", "bio"], bands: steps(40, 4, 0.055, 0.02) },
      { name: "Gasoline", categories: ["gasoline"], bands: steps(40, 4, 0.062, 0.021) },
      { name: "Other products", categories: ["def", "heating", "aviation", "marine"], bands: steps(40, 4, 0.07, 0.024) },
    ],
  },
  {
    id: "fr-spot",
    name: "Spot haul",
    kind: "standard",
    rateMode: "gallons",
    groups: [
      { name: "", categories: [], gallons: { start: 0, end: 2500 }, bands: steps(40, 4, 0.07, 0.022) },
      { name: "", categories: [], gallons: { start: 2501, end: 5000 }, bands: steps(40, 4, 0.06, 0.02) },
      { name: "", categories: [], gallons: { start: 5001, end: null }, bands: steps(40, 4, 0.052, 0.018) },
    ],
  },
  {
    id: "fr-louisiana",
    name: "Louisiana parishes",
    kind: "standard",
    jurisdiction: [{ state: "LA", counties: [] }],
    rateMode: "category",
    groups: [
      { name: "Diesel", categories: ["diesel"], bands: steps(40, 4, 0.05, 0.02) },
      { name: "Marine", categories: ["marine"], bands: steps(40, 4, 0.044, 0.016) },
    ],
    active: false,
  },
  {
    id: "fr-houston-market",
    name: "Houston market",
    kind: "standard",
    markets: ["Houston"],
    /* BY GALLONS (Yash, 2026-12-17) — the order's gallons pick the range,
       each with its own mileage ranges; past 8,000 gal it is quoted. */
    rateMode: "gallons",
    groups: [
      { name: "", categories: [], gallons: { start: 0, end: 2000 }, bands: steps(35, 5, 0.062, 0.016) },
      { name: "", categories: [], gallons: { start: 2001, end: 5000 }, bands: steps(35, 5, 0.052, 0.016) },
      { name: "", categories: [], gallons: { start: 5001, end: 8000 }, bands: steps(35, 5, 0.044, 0.014) },
    ],
  },
  {
    id: "fr-houston-hub",
    name: "Houston hub",
    kind: "standard",
    hubs: ["Houston hub"],
    start: "hub",
    fuelOn: true,
    pumpOn: true,
    rateMode: "category",
    groups: [
      { name: "Diesel and biofuels", categories: ["diesel", "bio", "heating"], bands: steps(30, 5, 0.06, 0.018, 0.012, 0.005) },
      { name: "Gasoline and aviation", categories: ["gasoline", "aviation"], bands: steps(30, 5, 0.068, 0.019, 0.013, 0.006) },
      { name: "DEF and marine", categories: ["def", "marine"], bands: steps(30, 5, 0.075, 0.02, 0.014, 0.007) },
    ],
  },
  {
    id: "fr-lake-charles-hub",
    name: "Lake Charles hub",
    kind: "standard",
    hubs: ["Lake Charles hub"],
    start: "hub",
    rateMode: "gallons",
    groups: [
      { name: "", categories: [], gallons: { start: 0, end: 1500 }, bands: steps(50, 4, 0.065, 0.027) },
      { name: "", categories: [], gallons: { start: 1501, end: 4000 }, bands: steps(50, 4, 0.055, 0.025) },
      { name: "", categories: [], gallons: { start: 4001, end: null }, bands: steps(50, 4, 0.047, 0.022) },
    ],
  },
  {
    id: "fr-permian",
    name: "Permian basin",
    kind: "standard",
    jurisdiction: [
      { state: "TX", counties: ["Midland", "Ector"] },
      { state: "NM", counties: ["Lea"] },
    ],
    start: "benchmark",
    benchmark: "Odessa terminal",
    miles: "round",
    fuelOn: true,
    fuelType: "percent",
    fuelPct: 15,
    rateMode: "category",
    groups: [
      { name: "Diesel", categories: ["diesel", "bio"], bands: steps(50, 5, 0.04, 0.02) },
      { name: "Gasoline", categories: ["gasoline"], bands: steps(50, 5, 0.05, 0.022) },
    ],
    header: { on: true, level: "order", minGal: 2000, fee: 0.1, rows: [] },
    tenant: "rolfson",
  },
  {
    id: "fr-star-houston",
    name: "Star Transport - Houston",
    kind: "standard",
    carrierOn: true,
    carrier: "Star Transport",
    hubs: ["Houston hub"],
    rateMode: "category",
    groups: [
      { name: "Light products", categories: ["diesel", "bio", "gasoline", "def"], bands: steps(40, 4, 0.07, 0.02) },
      { name: "Heavy products", categories: ["heating", "aviation", "marine"], bands: steps(40, 4, 0.082, 0.023) },
    ],
  },
  {
    id: "fr-fcoin-midland",
    name: "FCOIN - Midland",
    kind: "standard",
    carrierOn: true,
    carrier: "FCOIN",
    hubs: ["Midland hub"],
    miles: "round",
    rateMode: "gallons",
    groups: [
      { name: "", categories: [], gallons: { start: 0, end: 3000 }, bands: steps(60, 3, 0.058, 0.032) },
      { name: "", categories: [], gallons: { start: 3001, end: null }, bands: steps(60, 3, 0.05, 0.03) },
    ],
  },
  {
    id: "fr-short-haul-br",
    name: "Short haul - Baton Rouge",
    kind: "standard",
    hubs: ["Baton Rouge hub"],
    bands: [
      { start: 0, end: 30, base: 0.035, fuel: 0, pump: 0 },
      { start: 31, end: null, base: 0.05, fuel: 0, pump: 0 },
    ],
  },
  {
    id: "fr-onsite-contract",
    name: "OnSite Concrete contract",
    kind: "contract",
    customer: "onsite",
    lanes: [
      { origin: "Louisiana terminals", shiptos: shiptosOf("onsite", 4), rateType: "flat", flat: 0.068, ranges: [] },
      {
        origin: "Sulphur yard",
        shiptos: [],
        rateType: "range",
        flat: 0,
        ranges: [
          { start: 0, end: 50, rate: 0.05 },
          { start: 51, end: 100, rate: 0.075 },
          { start: 101, end: null, rate: 0.1 },
        ],
      },
    ],
    header: { on: true, level: "order", minGal: 1000, fee: 0.34, rows: [] },
  },
  {
    id: "fr-adamas-contract",
    name: "Adamas Energy contract",
    kind: "contract",
    customer: "adamas",
    lanes: [
      {
        origin: "East Texas yards",
        shiptos: shiptosOf("adamas", 3),
        rateType: "range",
        flat: 0,
        ranges: [
          { start: 0, end: 50, rate: 0.048 },
          { start: 51, end: 100, rate: 0.079 },
          { start: 101, end: null, rate: 0.112 },
        ],
      },
    ],
    header: { on: true, level: "product", minGal: 0, fee: 0, rows: [{ category: "diesel", product: "", minGal: 1500, fee: 0.12 }] },
  },
  {
    id: "fr-bayou-contract",
    name: "Bayou Construction contract",
    kind: "contract",
    customer: "bayou",
    lanes: [{ origin: "Morgan City terminal", shiptos: [], rateType: "flat", flat: 0.072, ranges: [] }],
  },
  {
    id: "fr-mustang-contract",
    name: "Mustang Well Service contract",
    kind: "contract",
    customer: "mustang",
    lanes: [
      { origin: "Odessa terminal", shiptos: shiptosOf("mustang", 5), rateType: "flat", flat: 0.064, ranges: [] },
      {
        origin: "Permian plants",
        shiptos: shiptosOf("mustang", 9).slice(5),
        rateType: "range",
        flat: 0,
        ranges: [
          { start: 0, end: 60, rate: 0.052 },
          { start: 61, end: null, rate: 0.081 },
        ],
      },
    ],
  },
  {
    id: "fr-gulf-fleet-contract",
    name: "Gulf Coast Fleet contract",
    kind: "contract",
    customer: "gulf",
    lanes: [{ origin: "Gulf Coast terminals", shiptos: shiptosOf("gulf", 6), rateType: "flat", flat: 0.059, ranges: [] }],
  },
  {
    id: "fr-lonestar-contract",
    name: "Lone Star Logistics contract",
    kind: "contract",
    customer: "lonestar",
    lanes: [
      {
        origin: "Pasadena terminal",
        shiptos: shiptosOf("lonestar", 4),
        rateType: "range",
        flat: 0,
        ranges: [
          { start: 0, end: 75, rate: 0.061 },
          { start: 76, end: 150, rate: 0.083 },
          { start: 151, end: null, rate: 0.105 },
        ],
      },
    ],
  },
  {
    id: "fr-pelican-contract",
    name: "Pelican Marine Services contract",
    kind: "contract",
    customer: "pelican",
    lanes: [{ origin: "Louisiana terminals", shiptos: [], rateType: "flat", flat: 0.076, ranges: [] }],
  },
  {
    id: "fr-brazos-contract",
    name: "Brazos Valley Hauling contract",
    kind: "contract",
    customer: "brazos",
    lanes: [{ origin: "Texas City terminal", shiptos: shiptosOf("brazos", 12), rateType: "flat", flat: 0.066, ranges: [] }],
  },
];
const SEED: Freight[] = SEED_ITEMS.map((f, i) => ({ ...base(f, i), tenant: f.tenant ?? (f.kind === "contract" ? customerTenant(f.customer ?? "") : undefined) }));

const ORIGIN_SEED: OriginGroup[] = [
  { id: "og-gulf", name: "Gulf Coast terminals", plants: ["Pasadena terminal", "Galveston terminal", "Texas City terminal", "Port Arthur terminal"] },
  { id: "og-la", name: "Louisiana terminals", plants: ["Port Fourchon terminal", "Morgan City terminal", "Houma terminal", "Sulphur yard"] },
  { id: "og-permian", name: "Permian plants", plants: ["Odessa terminal", "Pecos yard", "Hobbs yard"] },
  { id: "og-east-tx", name: "East Texas yards", plants: ["Lufkin yard", "Nacogdoches yard"] },
];

// ----------------------------------------------------------------- store --

export interface FreightAudit {
  at: number;
  by: string;
  change: string;
  action: string;
  /** The sheet visit that wrote it — one visit, one entry. */
  session?: string;
}
interface State {
  freights: Freight[];
  origins: OriginGroup[];
  /** Ship-to › freight ids added on the ship-to (outside the freight's scope). */
  pinned: Record<string, string[]>;
  /** Ship-to › freight ids left out on the ship-to. */
  excluded: Record<string, string[]>;
  /** Ship-tos pinned to No freight — only contract freight still reaches them. */
  noFreight: Record<string, boolean>;
  /** Ship-to › the standard freight applied on it by hand — it goes first
   *  after a contract and keeps its own source (Yash, 2026-12-10). */
  applied: Record<string, string>;
  /** Order › the freight picked on it; null = taken off. */
  onOrder: Record<string, string | null>;
  /** Order › the origin picked on it, in place of the freight's own. */
  originOnOrder: Record<string, string>;
  /** "order:product" › a freight rate put in on the order — a quote, or a
   *  rate adjusted by hand; per gallon or the line's total. */
  rateOnOrder: Record<string, RateEntry>;
  audit: Record<string, FreightAudit[]>;
  tick: number;
}
let state: State = {
  freights: SEED,
  origins: ORIGIN_SEED,
  pinned: {},
  excluded: {},
  applied: {},
  noFreight: {},
  onOrder: {},
  originOnOrder: {},
  rateOnOrder: {},
  audit: Object.fromEntries(
    [...SEED.map((f) => [f.id, f.savedAt] as const), ...ORIGIN_SEED.map((o, i) => [o.id, NOW - (70 - i) * DAY] as const)].map(([id, at], i) => [
      id,
      [{ at, by: ["Priya Nair", "Cody McLelland", "Marcus Hale"][i % 3], change: "Created", action: "Added" }],
    ]),
  ),
  tick: 0,
};
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const stamp = () => NOW + (state.tick + 1) * 60_000;
/** EVERY CHANGE IS LOGGED — on the freight, and on each ship-to it touched. */
const log = (ids: string | string[], change: string, action: string, patch: Partial<State>) => {
  const entry: FreightAudit = { at: stamp(), by: CURRENT_USER, change, action };
  const audit = { ...state.audit };
  for (const id of Array.isArray(ids) ? ids : [ids]) audit[id] = [entry, ...(audit[id] ?? [])];
  set({ ...patch, audit, tick: state.tick + 1 });
};
const shiptoName = (id: string) => SHIPTOS.find((x) => x.id === id)?.name ?? id;

export const useFreight = () => React.useSyncExternalStore(subscribe, () => state);
export const originByName = (name: string) => state.origins.find((o) => o.name === name);
export const freightById = (id: string) => state.freights.find((f) => f.id === id);
/** The tenant's active standard freights, by name — a bulk rule's condition values. */
export const standardFreightNames = () => state.freights.filter((f) => f.active && f.kind === "standard").map((f) => f.name);

export function createFreight(f: Freight): string {
  const id = `fr-${Date.now().toString(36)}`;
  log(id, "Created", "Added", { freights: [...state.freights, { ...f, id, savedAt: stamp() }] });
  return id;
}
/** AUTOSAVE, ONE ENTRY PER VISIT — a sheet's edits since it opened replace
 *  that visit's entry instead of stacking one per save (Yash, 2026-12-07). */
export function updateFreight(f: Freight, edits: string[], session?: string) {
  const freights = state.freights.map((x) => (x.id === f.id ? { ...f, savedAt: edits.length ? stamp() : x.savedAt } : x));
  const prev = state.audit[f.id] ?? [];
  const rest = session && prev[0]?.session === session ? prev.slice(1) : prev;
  if (!edits.length) return set({ freights, audit: { ...state.audit, [f.id]: rest } });
  const entry: FreightAudit = { at: stamp(), by: CURRENT_USER, change: edits.join(" · "), action: "Updated", session };
  set({ freights, audit: { ...state.audit, [f.id]: [entry, ...rest] }, tick: state.tick + 1 });
}
export function setFreightActive(id: string, active: boolean) {
  log(id, active ? "Activated" : "Deactivated", active ? "Activated" : "Deactivated", {
    freights: state.freights.map((x) => (x.id === id ? { ...x, active } : x)),
  });
}
export function createOrigin(o: OriginGroup): string {
  const id = `og-${Date.now().toString(36)}`;
  log(id, "Created", "Added", { origins: [...state.origins, { ...o, id }] });
  return id;
}
export function updateOrigin(o: OriginGroup, edits: string[]) {
  const origins = state.origins.map((x) => (x.id === o.id ? o : x));
  if (!edits.length) return set({ origins });
  log(o.id, edits.join(" · "), "Updated", { origins });
}

/** ON THE SHIP-TO — put a freight on (pin), leave one out, or undo either. */
export function setShiptoFreight(shiptoId: string, freightId: string, how: "pin" | "exclude" | "clear") {
  const without = (m: Record<string, string[]>) => ({ ...m, [shiptoId]: (m[shiptoId] ?? []).filter((x) => x !== freightId) });
  const pinned = without(state.pinned);
  const excluded = without(state.excluded);
  if (how === "pin") pinned[shiptoId] = [...pinned[shiptoId], freightId];
  if (how === "exclude") excluded[shiptoId] = [...excluded[shiptoId], freightId];
  const name = freightById(freightId)?.name ?? freightId;
  const what = how === "pin" ? "Added to" : how === "exclude" ? "Excluded on" : "Included on";
  log(freightId, `${what} ship-to ${shiptoId}`, how === "exclude" ? "Excluded" : "Updated", { pinned, excluded });
  return name;
}
/** NO FREIGHT ON A SHIP-TO — the pin that stops standard freight reaching it. */
export function setNoFreight(shiptoId: string, on: boolean) {
  log(`shipto:${shiptoId}`, on ? "Set to No freight" : "No freight removed", "Updated", { noFreight: { ...state.noFreight, [shiptoId]: on } });
}
/** BULK RULE › ASSIGN STANDARD FREIGHT — the same pin as the ship-to's; null = No freight. */
export function assignFreight(shiptoIds: string[], freightId: string | null) {
  const pinned = { ...state.pinned };
  const excluded = { ...state.excluded };
  const noFreight = { ...state.noFreight };
  const applied = { ...state.applied };
  for (const id of shiptoIds) {
    if (freightId === null) noFreight[id] = true;
    else {
      noFreight[id] = false;
      pinned[id] = [...(pinned[id] ?? []).filter((x) => x !== freightId), freightId];
      excluded[id] = (excluded[id] ?? []).filter((x) => x !== freightId);
      applied[id] = freightId;
    }
  }
  const what = freightId === null ? "No freight" : (freightById(freightId)?.name ?? freightId);
  log([freightId ?? "bulk:no-freight", ...shiptoIds.map((id) => `shipto:${id}`)], `Bulk rule: ${what} assigned`, "Updated", { pinned, excluded, noFreight, applied });
}
/** ON THE ORDER — another origin; undefined = back to the freight's own. */
export function setOrderOrigin(orderId: string, origin: string | undefined, from: string) {
  const originOnOrder = { ...state.originOnOrder };
  if (origin === undefined) delete originOnOrder[orderId];
  else originOnOrder[orderId] = origin;
  /* A NEW ORIGIN REPLACES ANY RATE PUT IN (Yash, 2026-12-17), as a new freight group does. */
  const rateOnOrder = Object.fromEntries(Object.entries(state.rateOnOrder).filter(([k]) => !k.startsWith(`${orderId}:`)));
  log(`order:${orderId}`, origin === undefined ? `Origin reset to ${from} on order ${orderId}` : `Origin: ${from} → ${origin} on order ${orderId}`, "Updated", { originOnOrder, rateOnOrder });
}
/** ON THE ORDER — another freight picked, taken off (null), or back to the
 *  system's (undefined). A new freight group replaces any rate put in. */
export function setOrderFreight(orderId: string, freightId: string | null | undefined) {
  const onOrder = { ...state.onOrder };
  if (freightId === undefined) delete onOrder[orderId];
  else onOrder[orderId] = freightId;
  const rateOnOrder = Object.fromEntries(Object.entries(state.rateOnOrder).filter(([k]) => !k.startsWith(`${orderId}:`)));
  const change = freightId === null ? `Freight taken off order ${orderId}` : `Freight ${freightById(freightId ?? "")?.name ?? "reset"} applied on order ${orderId}`;
  log(`order:${orderId}`, change, "Updated", { onOrder, rateOnOrder });
}

/** A FREIGHT RATE PUT IN ON THE ORDER — per gallon, or the line's total. */
export interface RateEntry {
  per: "gal" | "total";
  value: number;
}
export const entryKey = (orderId: string, productId: string) => `${orderId}:${productId}`;
export const entryOf = (orderId: string, productId: string, s: State = state): RateEntry | undefined => s.rateOnOrder[entryKey(orderId, productId)];
/** The entry as $/gal and as the line's amount. */
export const entryAmounts = (e: RateEntry, gallons: number) => (e.per === "gal" ? { rate: e.value, amount: e.value * gallons } : { rate: gallons ? e.value / gallons : 0, amount: e.value });
/** ON THE ORDER — quote a product's freight, adjust its rate by hand, or
 *  undo it (null). `what` names the product in History. */
export function setOrderFreightRate(orderId: string, productId: string, e: RateEntry | null, what: string, quoted: boolean) {
  const rateOnOrder = { ...state.rateOnOrder };
  const k = entryKey(orderId, productId);
  if (e === null) delete rateOnOrder[k];
  else rateOnOrder[k] = e;
  const val = e === null ? "" : e.per === "gal" ? rateOf(e.value) : `$${e.value.toFixed(2)}`;
  const change = e === null ? `${what} freight rate reset on order ${orderId}` : `${what} freight ${quoted ? "quoted" : "rate adjusted"}: ${val} on order ${orderId}`;
  log(`order:${orderId}`, change, "Updated", { rateOnOrder });
}
/** Any freight rate put in on this order — the origin can no longer change. */
export const orderHasEntries = (orderId: string, s: State = state) => Object.keys(s.rateOnOrder).some((k) => k.startsWith(`${orderId}:`));

// ------------------------------------------------------------- resolution --

/** Where a ship-to sits — what Apply to matches on. */
export interface Place {
  shiptoId: string;
  customerId: string;
  hub: string;
  market: string;
  /** State code, e.g. TX. */
  state: string;
  /** Bare county name, e.g. Harris. */
  county: string;
}
export type Level = "override" | "contract" | "pinned" | "market" | "hub" | "county" | "state" | "all";
/** THE SOURCE TAG — how a freight came to a ship-to (z97h2mq5fu). */
export const LEVEL_LABEL: Record<Level, string> = {
  override: "Manually adjusted",
  contract: "Contract",
  pinned: "Added",
  market: "via Market",
  hub: "via Hub",
  county: "via County",
  state: "via State",
  all: "All ship-tos",
};
/** Order override › contract › ship-to pin › market › hub › county › state. */
const RANK: Level[] = ["override", "contract", "pinned", "market", "hub", "county", "state", "all"];

/** HOW IT CAME, NEVER "ALL" (z97h2mq5fu §3) — a freight's scope names it. */
export function shownLevel(level: Level, f?: Freight): Level {
  if (level !== "all" || !f) return level;
  return f.scope === "none" ? "pinned" : f.scope === "geo" ? "state" : f.scope;
}
/** "via Market: Houston", "via County: Harris", "Added". */
export function sourceText(raw: Level, p: Place | undefined, f?: Freight): string {
  const level = shownLevel(raw, f);
  if (!p) return LEVEL_LABEL[level];
  const what = level === "market" ? p.market : level === "hub" ? p.hub : level === "county" ? p.county : level === "state" ? p.state : "";
  return what ? `${LEVEL_LABEL[level]}: ${what}` : LEVEL_LABEL[level];
}

/** A freight that reaches a ship-to, and why. */
export interface Match {
  freight: Freight;
  level: Level;
  lane?: Lane;
}

const sameCounty = (a: string, b: string) => a.replace(/ (County|Parish)$/, "") === b.replace(/ (County|Parish)$/, "");

/** How a standard freight's one scope takes in a place. A scope with no
 *  values yet takes nothing in; a county has to sit in its state. */
export function applyLevel(f: Freight, p: Place): Level | null {
  const located = f.jurisdiction.filter((j) => j.state && j.state !== ALL_STATES);
  switch (f.scope) {
    case "market":
      return f.markets.includes(p.market) ? "market" : null;
    case "hub":
      return f.hubs.includes(p.hub) ? "hub" : null;
    case "geo": {
      /* A STATE ROW WITH COUNTIES takes in only those; without, the whole state. */
      const row = located.find((j) => j.state === p.state);
      return !row ? null : !row.counties.length ? "state" : row.counties.some((c) => sameCounty(c, p.county)) ? "county" : null;
    }
    default:
      return null;
  }
}

/**
 * Every active freight reaching a ship-to, best first: contract, then pinned,
 * then by Apply to level. A carrier's freight only for that carrier's loads
 * (`carrier` null = first party). Ties: the carrier's own, then latest saved.
 */
export function matchesFor(p: Place, carrier: string | null, s: State = state): Match[] {
  const out: Match[] = [];
  const pins = s.pinned[p.shiptoId] ?? [];
  const outs = s.excluded[p.shiptoId] ?? [];
  for (const f of s.freights) {
    if (!f.active) continue;
    if (f.kind === "contract") {
      if (f.customer !== p.customerId) continue;
      const lane = f.lanes.find((l) => !l.shiptos.length || l.shiptos.includes(p.shiptoId));
      if (lane) out.push({ freight: f, level: "contract", lane });
      continue;
    }
    if (f.carrierOn && f.carrier !== carrier) continue;
    if (outs.includes(f.id)) continue;
    /* NO FREIGHT — a ship-to pin; only its contract (above) still reaches it. */
    if (s.noFreight[p.shiptoId]) continue;
    const level = pins.includes(f.id) ? "pinned" : applyLevel(f, p);
    if (level) out.push({ freight: f, level });
  }
  /* CONTRACT FIRST, THEN THE ONE APPLIED BY HAND (its own source kept),
     then by level. */
  const ap = s.applied[p.shiptoId];
  const top = (m: Match) => (m.level === "contract" ? 0 : m.freight.id === ap ? 1 : 2);
  return out.sort(
    (a, b) =>
      top(a) - top(b) ||
      RANK.indexOf(a.level) - RANK.indexOf(b.level) ||
      /* AMONG ADDED, THE ONE APPLIED LAST WINS. */
      (a.level === "pinned" ? pins.indexOf(b.freight.id) - pins.indexOf(a.freight.id) : 0) ||
      Number(b.freight.carrierOn) - Number(a.freight.carrierOn) ||
      b.freight.savedAt - a.freight.savedAt,
  );
}

/** THE CONTRACT ON A SHIP-TO — it wins over every standard freight. */
export function contractOn(p: Place, s: State = state): Match | undefined {
  return matchesFor(p, null, s).find((m) => m.level === "contract");
}
/** TAKE A SHIP-TO OFF ITS CONTRACT LANE — so a standard freight can reach
 *  it. A lane on all the customer's ship-tos is written out without this
 *  one; a lane left with none goes. */
export function removeFromContract(freightId: string, shiptoId: string) {
  const f = freightById(freightId);
  if (!f || f.kind !== "contract") return;
  const all = SHIPTOS.filter((x) => x.customerId === f.customer).map((x) => x.id);
  const lanes = f.lanes
    .map((l) => (l.shiptos.length && !l.shiptos.includes(shiptoId) ? l : { ...l, shiptos: (l.shiptos.length ? l.shiptos : all).filter((x) => x !== shiptoId) }))
    .filter((l) => l.shiptos.length > 0);
  const name = shiptoName(shiptoId);
  log([freightId, `shipto:${shiptoId}`], `${name} removed from ${f.name}`, "Updated", { freights: state.freights.map((x) => (x.id === freightId ? { ...x, lanes } : x)) });
}

/** The standard freights a ship-to left out — to include again. */
export const isNoFreight = (shiptoId: string, s: State = state) => !!s.noFreight[shiptoId];
export function excludedFor(shiptoId: string, s: State = state): Freight[] {
  return (s.excluded[shiptoId] ?? []).map((id) => s.freights.find((f) => f.id === id)!).filter(Boolean);
}

// ------------------------------------------------------------------ rates --

export const bandTotal = (f: Freight, b: Band) =>
  b.base + (f.fuelOn ? (f.fuelType === "percent" ? (b.base * f.fuelPct) / 100 : b.fuel) : 0) + (f.pumpOn ? (f.pumpType === "percent" ? (b.base * f.pumpPct) / 100 : b.pump) : 0);
export const fuelOf = (f: Freight, b: Band) => (f.fuelOn ? (f.fuelType === "percent" ? (b.base * f.fuelPct) / 100 : b.fuel) : 0);
export const pumpOf = (f: Freight, b: Band) => (f.pumpOn ? (f.pumpType === "percent" ? (b.base * f.pumpPct) / 100 : b.pump) : 0);

const covers = (r: { start: number; end: number | null }, mi: number) => mi >= r.start && (r.end === null || mi <= r.end);
/** The gallon range an order's gallons fall in (rateMode "gallons"). */
export const gallonGroup = (f: Freight, gallons: number) => f.groups.find((g) => g.gallons && covers(g.gallons, gallons));
/** "2,001–5,000 gal" — the gallon range an order's gallons used, if the freight has them. */
export const gallonRangeText = (f: Freight, gallons: number) => {
  const g = f.rateMode === "gallons" ? gallonGroup(f, gallons)?.gallons : undefined;
  return g ? galText(g) : "";
};
/** The bands that price a category — the one table, its rate group's, or
 *  the gallon range the order's gallons fall in. */
export function bandsFor(f: Freight, categoryId: string, gallons = 0): Band[] {
  if (f.rateMode === "one") return f.bands;
  if (f.rateMode === "gallons") return gallonGroup(f, gallons)?.bands ?? [];
  return f.groups.find((g) => g.categories.includes(categoryId))?.bands ?? [];
}

/** A freight's rate for a delivery — the band or range its miles fall in. */
export interface FreightRate {
  rate: number;
  /** "51–100 mi", "Flat"; null when nothing covers the miles. */
  band: string | null;
  /** Miles it was priced on (doubled for round trip). */
  miles: number;
  why?: "distance" | "category";
  /** QUOTED (Yash, 2026-12-17) — the last range is quoted, or the miles or
   *  the order's gallons fall past every range: the rate is put in on the order. */
  quoted?: boolean;
}
export const rangeText = (r: { start: number; end: number | null }) => (r.end === null ? `${r.start}+ mi` : `${r.start}–${r.end} mi`);
export const galText = (r: GallonRange) => (r.end === null ? `${r.start.toLocaleString()}+ gal` : `${r.start.toLocaleString()}–${r.end.toLocaleString()} gal`);

export function rateFor(m: Match | Freight, miles: number, productId: string, gallons = 0): FreightRate {
  const f = "freight" in m ? m.freight : m;
  const cat = PRODUCTS.find((p) => p.id === productId)?.categoryId ?? "";
  if (f.kind === "contract") {
    const lane = "freight" in m && m.lane ? m.lane : f.lanes[0];
    if (!lane) return { rate: 0, band: null, miles, why: "distance" };
    if (lane.rateType === "flat") return { rate: lane.flat, band: "Flat", miles };
    const r = lane.ranges.find((x) => covers(x, miles));
    return r ? { rate: r.rate, band: rangeText(r), miles } : { rate: 0, band: null, miles, why: "distance" };
  }
  const mi = f.miles === "round" ? miles * 2 : miles;
  /* PAST THE LAST GALLON RANGE — quoted, as past the last mileage range. */
  if (f.rateMode === "gallons" && !gallonGroup(f, gallons)) return { rate: 0, band: null, miles: mi, quoted: true };
  const bands = bandsFor(f, cat, gallons);
  if (!bands.length) return { rate: 0, band: null, miles: mi, why: "category" };
  const b = bands.find((x) => covers(x, mi));
  if (!b) return { rate: 0, band: null, miles: mi, quoted: true };
  return b.quoted ? { rate: 0, band: rangeText(b), miles: mi, quoted: true } : { rate: bandTotal(f, b), band: rangeText(b), miles: mi };
}

/** Gallons short of the header fee's minimum, and what they cost. */
export function shortfallFor(f: Freight, gallons: number, productId: string): { short: number; fee: number; amount: number; min: number } | null {
  const h = f.header;
  if (!h.on) return null;
  let min = h.minGal;
  let fee = h.fee;
  if (h.level === "product") {
    const cat = PRODUCTS.find((p) => p.id === productId)?.categoryId ?? "";
    const row = h.rows.find((r) => r.product === productId) ?? h.rows.find((r) => r.category === cat && !r.product);
    if (!row) return null;
    min = row.minGal;
    fee = row.fee;
  }
  if (!(gallons < min) || !(fee > 0)) return null;
  const short = min - gallons;
  return { short, fee, min, amount: short * fee };
}

/** The freight on an order: what was picked on it, else the best match. */
export function orderFreight(orderId: string, p: Place, carrier: string | null, s: State = state): { match: Match | null; picked: boolean; off: boolean; all: Match[] } {
  const all = matchesFor(p, carrier, s);
  const pick = s.onOrder[orderId];
  if (pick === null) return { match: null, picked: true, off: true, all };
  if (pick) {
    const m = all.find((x) => x.freight.id === pick);
    const f = s.freights.find((x) => x.id === pick);
    if (m) return { match: { ...m, level: "override" }, picked: true, off: false, all };
    if (f) return { match: { freight: f, level: "override" }, picked: true, off: false, all };
  }
  return { match: all[0] ?? null, picked: false, off: false, all };
}

// ------------------------------------------------------------------- text --

export const money4 = (v: number) => `$${v.toFixed(4)}`;
export const rateOf = (v: number) => `$${v.toFixed(3)}/gal`;

/** "$0.045 – $0.135/gal" — the span a freight's rates cover. */
export function rateSpan(f: Freight): string {
  const vals =
    f.kind === "contract"
      ? f.lanes.flatMap((l) => (l.rateType === "flat" ? [l.flat] : l.ranges.map((r) => r.rate)))
      : (f.rateMode === "one" ? f.bands : f.groups.flatMap((g) => g.bands)).filter((b) => !b.quoted).map((b) => bandTotal(f, b));
  if (!vals.length) return "—";
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return lo === hi ? rateOf(lo) : `$${lo.toFixed(3)} – ${rateOf(hi)}`;
}

const STATE_SHORT: Record<string, string> = { AL: "Alabama", LA: "Louisiana", MS: "Mississippi", NM: "New Mexico", TX: "Texas" };
/** "Houston market", "Lake Charles hub", "Texas · 2 counties", "No scope". */
export function applyText(f: Freight): string {
  const many = (xs: string[], one: (x: string) => string, n: string) => (!xs.length ? "Not set" : xs.length === 1 ? one(xs[0]) : `${xs.length} ${n}`);
  const located = f.jurisdiction.filter((j) => j.state && j.state !== ALL_STATES);
  switch (f.scope) {
    case "market":
      return many(f.markets, (x) => `${x} market`, "markets");
    case "hub":
      return many(f.hubs, (x) => x, "hubs");
    case "geo":
      if (located.length === 1) {
        const j = located[0];
        const st = STATE_SHORT[j.state] ?? j.state;
        return !j.counties.length ? st : `${st} · ${j.counties.length === 1 ? j.counties[0] : `${j.counties.length} counties`}`;
      }
      return many(located.map((j) => j.state), (x) => x, "states");
    default:
      return "No scope";
  }
}

/** HOW THE RATES VARY (Yash, 2026-12-24) — what Group by and the filter call it. */
export const RATES_BY: Record<RateMode, string> = { one: "One rate", gallons: "Gallon ranges", category: "Product categories" };
/** "One rate", "3 gallon ranges", "2 categories"; a contract prices by lane. */
export function ratesText(f: Freight, catName: (id: string) => string): string {
  if (f.kind === "contract") return "—";
  if (f.rateMode === "one") return RATES_BY.one;
  if (f.rateMode === "gallons") return f.groups.length === 1 ? "1 gallon range" : `${f.groups.length} gallon ranges`;
  const cats = f.groups.flatMap((g) => g.categories);
  return cats.length === 1 ? catName(cats[0]) : `${cats.length} categories`;
}
/** A gallon range or rate group, named as its tab on the sheet. */
export const groupText = (g: RateGroup, i: number, catName: (id: string) => string) =>
  g.gallons ? galText(g.gallons) : g.name || g.categories.map(catName).join(", ") || `Rate group ${i + 1}`;
/** The span one table of bands covers. */
export const spanOf = (f: Freight, bands: Band[]) => rateSpan({ ...f, rateMode: "one", bands });

export function headerText(h: HeaderFee): string {
  if (!h.on) return "Not applied";
  if (h.level === "order") return `${h.minGal.toLocaleString()} gal · $${h.fee.toFixed(2)}/gal`;
  return h.rows.length === 1 ? `${h.rows[0].minGal.toLocaleString()} gal · $${h.rows[0].fee.toFixed(2)}/gal` : `${h.rows.length} products`;
}

/** What an open sheet changed, in words. */
export function freightEdits(a: Freight, b: Freight): string[] {
  const out: string[] = [];
  const pair = (label: string, x: string, y: string) => x !== y && out.push(`${label}: ${x || "Not set"} → ${y || "Not set"}`);
  pair("Name", a.name, b.name);
  pair("Customer", a.customer, b.customer);
  if (JSON.stringify(a.lanes) !== JSON.stringify(b.lanes)) out.push("Lanes changed");
  pair("Carrier", a.carrierOn ? a.carrier : "", b.carrierOn ? b.carrier : "");
  pair("Apply to", applyText(a), applyText(b));
  pair("Freight starts from", START_LABEL[a.start], START_LABEL[b.start]);
  pair("Benchmark terminal", a.benchmark, b.benchmark);
  pair("Miles calculation", MILES_LABEL[a.miles], MILES_LABEL[b.miles]);
  pair("Multiple deliveries", MULTI_LABEL[a.multi], MULTI_LABEL[b.multi]);
  const fee = (on: boolean, t: FeeType, pct: number) => (!on ? "Off" : t === "percent" ? `${pct}% of base rate` : "Fixed");
  pair("Fuel surcharge", fee(a.fuelOn, a.fuelType, a.fuelPct), fee(b.fuelOn, b.fuelType, b.fuelPct));
  pair("Pump fee", fee(a.pumpOn, a.pumpType, a.pumpPct), fee(b.pumpOn, b.pumpType, b.pumpPct));
  if (JSON.stringify(a.header) !== JSON.stringify(b.header)) pair("Header fee", headerText(a.header), headerText(b.header));
  if (a.rateMode !== b.rateMode || JSON.stringify(a.bands) !== JSON.stringify(b.bands) || JSON.stringify(a.groups) !== JSON.stringify(b.groups)) out.push("Rates changed");
  if (a.active !== b.active) out.push(b.active ? "Activated" : "Deactivated");
  return out;
}

export const blankFreight = (kind: FreightKind, tenant: TenantId): Freight =>
  base(
    {
      id: "",
      name: "",
      kind,
      lanes: kind === "contract" ? [{ origin: "", shiptos: [], rateType: "flat", flat: 0, ranges: [] }] : [],
      bands: kind === "standard" ? [{ start: 0, end: null, base: 0, fuel: 0, pump: 0 }] : [],
      /* NO SCOPE until one is chosen. */
      scope: "none",
      tenant: tenant === "all" ? undefined : tenant,
    },
    15,
  );

// ---------------------------------------------------------- order origin --

const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};
/** THE ORIGIN THE FREIGHT IS SET UP WITH — the order's own terminal, the
 *  benchmark terminal, the hub, or the contract lane's origin. The order's
 *  lifting terminal is a stand-in picked from the order id. */
export function configuredOrigin(m: Match, p: Place, orderId: string): string {
  const f = m.freight;
  if (f.kind === "contract") return m.lane?.origin || "Lane origin";
  if (f.start === "benchmark" && f.benchmark) return f.benchmark;
  if (f.start === "hub" && p.hub) return p.hub;
  return TERMINALS[Math.floor(hashOf(orderId) * TERMINALS.length)];
}
export interface OriginOption {
  origin: string;
  type: "Terminal" | "Bulk plant" | "Hub";
  miles: number;
}
/** THE NEAREST TERMINALS AND HUBS, by road miles — the configured origin at
 *  the order's own miles, the rest a stand-in spread around it. */
export function originOptions(orderId: string, configured: string, miles: number): OriginOption[] {
  const all = [...PLANTS, ...HUB_NAMES].map((o) => ({
    origin: o,
    type: (HUB_NAMES.includes(o) ? "Hub" : plantType(o)) as OriginOption["type"],
    miles: o === configured ? miles : Math.max(4, Math.round(miles - 35 + hashOf(`${orderId}:${o}`) * 140)),
  }));
  return all.sort((a, b) => a.miles - b.miles).filter((o, i) => i < 6 || o.origin === configured);
}
/** The origin and miles an order's freight is priced on. */
export function orderOrigin(orderId: string, m: Match, p: Place, miles: number, s: State = state) {
  const configured = configuredOrigin(m, p, orderId);
  const options = originOptions(orderId, configured, miles);
  const picked = s.originOnOrder[orderId];
  const opt = picked ? options.find((o) => o.origin === picked) : undefined;
  return { configured, options, origin: opt?.origin ?? configured, miles: opt?.miles ?? miles, changed: !!opt };
}
/** A band's parts per gallon, for showing how a rate is built. */
export function rateParts(m: Match, miles: number, productId: string, gallons = 0): { label: string; rate: number }[] {
  const f = m.freight;
  if (f.kind === "contract") return [];
  const cat = PRODUCTS.find((x) => x.id === productId)?.categoryId ?? "";
  const mi = f.miles === "round" ? miles * 2 : miles;
  const b = bandsFor(f, cat, gallons).find((x) => covers(x, mi));
  if (!b || b.quoted) return [];
  return [
    { label: "Base", rate: b.base },
    ...(f.fuelOn ? [{ label: "Fuel", rate: fuelOf(f, b) }] : []),
    ...(f.pumpOn ? [{ label: "Pump", rate: pumpOf(f, b) }] : []),
  ];
}

/** THE CUSTOMER'S FREIGHT SECTION — pin, exclude, clear or No freight on
 *  every ship-to of the customer at once. */
/** ON THE SHIP-TO — pin (add and apply), apply one that already reaches it,
 *  exclude / include (its Apply to unchanged), clear (take an added one off), No freight. */
export function setFreightOnShiptos(shiptoIds: string[], freightId: string | null, how: "pin" | "apply" | "exclude" | "include" | "clear" | "none" | "unnone", who: string) {
  const pinned = { ...state.pinned };
  const excluded = { ...state.excluded };
  const noFreight = { ...state.noFreight };
  const applied = { ...state.applied };
  for (const id of shiptoIds) {
    if (how === "none" || how === "unnone") {
      noFreight[id] = how === "none";
      continue;
    }
    if (how === "apply") {
      applied[id] = freightId!;
      continue;
    }
    if (how === "pin") applied[id] = freightId!;
    else if (applied[id] === freightId) delete applied[id];
    pinned[id] = (pinned[id] ?? []).filter((x) => x !== freightId);
    excluded[id] = (excluded[id] ?? []).filter((x) => x !== freightId);
    if (how === "pin") {
      pinned[id].push(freightId!);
      noFreight[id] = false;
    }
    if (how === "exclude") excluded[id].push(freightId!);
  }
  const name = freightId ? (freightById(freightId)?.name ?? freightId) : "No freight";
  /* EXCLUDE / INCLUDE (Yash, 2026-12-10) — a freight that reaches the ship-to
     through its Apply to is left out here or taken back in; the group's Apply
     to never changes. An added one is removed. */
  const what = { pin: "added and applied", apply: "applied", exclude: "excluded", include: "included", clear: "removed", none: "set", unnone: "removed" }[how];
  log([freightId ?? `customer:${who}`, ...shiptoIds.map((id) => `shipto:${id}`)], `${name} ${what} on ${who} · all products`, how === "exclude" ? "Excluded" : "Updated", { pinned, excluded, noFreight, applied });
}

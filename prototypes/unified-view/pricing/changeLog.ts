// Change History (the `audit` variant): the pricing audit log.
//
// One record shape for every way pricing changes. A record is one submit — an
// inline edit, a bulk change, an entity edit in Pricing Setup, an import — and
// it can carry several edits at once (say, margin added and market set on the
// same rows), each with the rows it was aimed at. Under it, one impact line per
// ShipTo × product × setting it moved, with the value before and after, saved
// at the moment of the change.
//
// The seed is a simulation, not a list: ~120 days of changes are generated and
// applied, in order, to the starting configuration, so every line's "before"
// is what the row really held at the time and today's Configuration is the
// result of the whole log. Scheduled and canceled changes are not applied;
// their lines are a projection against current pricing.
//
// Customers, ShipTos and products are the Price Notices seed (12 customers,
// ~260 ShipTos, 24 products), so the log runs at the scale a tenant has.
import type { MultiFee } from "./multiFee";
import { CUSTOMERS, PRODUCTS, SHIPTOS, customerOf, productOf, shiptoOf, stateOf } from "./seed";

export { customerOf, productOf, shiptoOf };

/** The prototype's clock — 10:40 AM today, so the date picker's Today and
 *  the log agree (was fixed at 13 Nov 2026 in the old prototype). */
export const NOW = (() => {
  const d = new Date();
  d.setHours(10, 40, 0, 0);
  return d.getTime();
})();
export const DAY = 86_400_000;
export const CURRENT_USER = "Yash J";
const USERS = ["Yash J", "Priya Nair", "Cody McLelland", "Valarie Rogers", "Marcus Hale", "Deepika Jain", "Ankit Rao"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}
const pick = <T,>(xs: readonly T[], seed: string) => xs[Math.floor(hash(seed) * xs.length)];

// ----------------------------------------------------------------- entities --

export type Setting = "margin" | "fee" | "tax" | "rateType" | "market" | "adder";
export const SETTINGS: Setting[] = ["margin", "fee", "tax", "rateType", "market", "adder"];
export const SETTING_LABEL: Record<Setting, string> = {
  margin: "Margin",
  fee: "Fees",
  tax: "Tax",
  rateType: "Rate type",
  market: "Market",
  adder: "Adders",
};
/** Settings priced per gallon carry a value; rate type and market are names. */
export const HAS_VALUE: Record<Setting, boolean> = { margin: true, fee: true, tax: true, rateType: false, market: false, adder: true };
/** Settings a row holds several of. */
export const IS_LIST: Record<Setting, boolean> = { margin: false, fee: true, tax: true, rateType: false, market: false, adder: true };
const ROW_KEY = { fee: "fees", tax: "taxes", adder: "adders" } as const;

export interface Entity {
  id: string;
  setting: Setting;
  name: string;
  /** $/gal, for margin, fee, tax and adder (a % margin's percent). */
  value?: number;
  desc?: string;
  /** A margin template's shape; absent is one fixed $/gal rate. */
  margin?: MarginShape;
}

/* A MARGIN IS TYPED OR A TEMPLATE (PRI-265, Yash 2026-12-29). A record holds
   one margin, as a string: "" is Not set, "0.18" is $/gal, "5%" is a percent
   of the base price, "m-…" links a template from Pricing setup › Margin. */
export interface MarginProductRow {
  category: string;
  products: string[];
  kind: "Fixed" | "Volume based";
  rate: number;
  /** Volume based: this row's own tiers. */
  tiers?: VolumeTier[];
}
export interface VolumeTier {
  from: number;
  to: number | null;
  rate: number;
}
/** What a margin template says beyond its name. */
export interface MarginShape {
  appliesTo: "all" | "specific";
  rateKind: "fixed" | "volume";
  unit: "$/gal" | "%";
  /** WHAT IT IS APPLIED ON (as dev, Yash 2026-12-29): "line" is the product
   *  level, "order" the order level — a fixed amount is then for the whole
   *  order, and a volume tier is picked by the order's gallons. */
  basis: "line" | "order";
  tiers: VolumeTier[];
  productRows: MarginProductRow[];
}
export const FIXED_MARGIN: MarginShape = { appliesTo: "all", rateKind: "fixed", unit: "$/gal", basis: "line", tiers: [], productRows: [] };
const MARGIN_RATES = ["0.15", "0.18", "0.12", "0.22", "0.26", "0.16", "0.1", "0.03", "0.21"];
const MARGIN_SEED: [string, number, string, Partial<MarginShape>?][] = [
  ["Standard Rack Margin", 0.15, "Default margin for rack-priced accounts"],
  ["Fleet Contract Margin", 0.18, "Contracted fleet accounts on the Gulf Coast"],
  ["Ag Co-op Margin", 0.12, "Agricultural co-operative members"],
  ["Oilfield Account Margin", 0.22, "Well-service and frac accounts in the Permian"],
  ["Marine Bunker Margin", 0.26, "Dockside and offshore marine deliveries"],
  ["Contractor Margin", 0.16, "Construction and aggregates contractors"],
  ["Municipal Bid Margin", 0.1, "Awarded city and county bids"],
  ["Rack Plus Margin", 5, "Percent over the rack price", { unit: "%" }],
  ["Tank Wagon Volume Margin", 0.3, "Tank wagon drops, by gallons on the line", { rateKind: "volume", tiers: [{ from: 0, to: 500, rate: 0.3 }, { from: 501, to: 1500, rate: 0.24 }, { from: 1501, to: null, rate: 0.18 }] }],
  ["Order Total Margin", 0.32, "Mixed drops, by gallons on the whole order", { rateKind: "volume", basis: "order", tiers: [{ from: 0, to: 300, rate: 0.32 }, { from: 301, to: 1500, rate: 0.25 }, { from: 1501, to: null, rate: 0.16 }] }],
  ["Delivery Stop Margin", 45, "One amount for the whole order", { basis: "order" }],
];
/** The gallons a volume margin is read at where there is no order. */
const MARGIN_GALLONS = 1000;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
export const isTemplate = (v: string | undefined) => !!v && v.startsWith("m-");
export const isPercentMargin = (v: string | undefined) => !!v && v.endsWith("%");
/** A typed margin as a number, its unit aside; blank is 0. */
export const marginValue = (v: string | undefined) => round4(Number((v ?? "").replace("%", "")) || 0);
/** A margin as the record keeps it: "0.180" → "0.18"; a template as it is. */
export const marginOf = (v: string | number | undefined): string => {
  const s = String(v ?? "").trim();
  if (!s || s === "%" || isTemplate(s)) return s === "%" ? "" : s;
  return `${marginValue(s)}${isPercentMargin(s) ? "%" : ""}`;
};
/** What a margin input lets through: a leading minus, digits and one point. */
export const cleanMargin = (v: string) =>
  v.replace(/[−–]/g, "-").replace(/[^0-9.-]/g, "").replace(/(?!^)-/g, "").replace(/(\..*)\./g, "$1");
/** $10 OR MORE A GALLON, plus or minus, is asked about: cents typed as dollars. */
export const isUnusualMargin = (v: string) => !isTemplate(v) && !isPercentMargin(v) && Math.abs(marginValue(v)) >= 10;

/* THE TEMPLATES AS THEY STAND — the store keeps this current, so a margin
   reads the same everywhere without handing the entities around. */
let LIVE: EntityMap = new Map();
export const setLiveEntities = (list: Entity[]) => {
  LIVE = new Map(list.map((e) => [e.id, e]));
};
export const dollars = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(Math.max(2, (String(Math.abs(n)).split(".")[1] ?? "").length))}`;
/** Applied on the whole order; not offered where a margin is for one product,
 *  vendor or hub. */
export const isOrderLevel = (e: Entity | undefined) => e?.margin?.basis === "order";
/** A fixed amount for the whole order, in $. */
export const isOrderAmount = (e: Entity | undefined) => isOrderLevel(e) && e!.margin!.rateKind === "fixed" && e!.margin!.unit !== "%";
/** A product row's rates — its tiers', or its one. */
const rowRates = (r: MarginProductRow) => (r.kind === "Volume based" && r.tiers?.length ? r.tiers.map((t) => t.rate) : [r.rate]);
/** Every rate a template holds. */
export function templateRates(e: Entity | undefined): number[] {
  const m = e?.margin ?? FIXED_MARGIN;
  return m.appliesTo === "specific" ? m.productRows.flatMap(rowRates) : m.rateKind === "volume" ? m.tiers.map((t) => t.rate) : [e?.value ?? 0];
}
/** A template's rate, as the lists print it: "$0.18", "5%", "$45.00/order", "$0.16 – $0.32". */
export function templateRate(e: Entity | undefined): string {
  const m = e?.margin ?? FIXED_MARGIN;
  const rates = templateRates(e);
  if (!rates.length) return NO_MARGIN;
  const [lo, hi] = [Math.min(...rates), Math.max(...rates)];
  const one = (n: number) => (m.unit === "%" && m.appliesTo === "all" && m.rateKind === "fixed" ? `${n}%` : isOrderAmount(e) ? `${dollars(n)}/order` : dollars(n));
  return lo === hi ? one(lo) : `${one(lo)} – ${one(hi)}`;
}
/** …by its id, as it stands. */
export const templateRateOf = (id: string) => templateRate(LIVE.get(id));
/** A margin's word for having none (UX-167). */
export const NO_MARGIN = "Not set";
/** How a margin reads: "$0.18", "5%", the template's name, or "Not set". */
export const marginText = (v: string | undefined, ents: EntityMap = LIVE): string =>
  !v ? NO_MARGIN : isTemplate(v) ? (ents.get(v)?.name ?? v) : isPercentMargin(v) ? `${marginValue(v)}%` : dollars(marginValue(v));
/** The same in a sentence — a typed one carries its unit. */
export const marginSaid = (v: string | undefined, ents?: EntityMap) => (!v || isTemplate(v) || isPercentMargin(v) ? marginText(v, ents) : `${marginText(v, ents)}/gal`);

export interface MarginBasis {
  /** The base price a % is taken of. */
  base: number;
  productId?: string;
  /** This line's gallons, and the whole order's. */
  gallons?: number;
  orderGallons?: number;
}
const productRowOf = (m: MarginShape, b: MarginBasis) => {
  const name = b.productId ? productOf(b.productId).name : "";
  return m.productRows.find((r) => r.products.includes(name));
};
/** The tier a volume margin lands on. */
export function marginTier(e: Entity | undefined, b: MarginBasis): VolumeTier | null {
  const m = e?.margin;
  if (!m) return null;
  const row = m.appliesTo === "specific" ? productRowOf(m, b) : undefined;
  const tiers = m.appliesTo === "specific" ? (row?.kind === "Volume based" ? (row.tiers ?? []) : []) : m.rateKind === "volume" ? m.tiers : [];
  if (!tiers.length) return null;
  const line = b.gallons ?? MARGIN_GALLONS;
  const g = m.basis === "order" ? (b.orderGallons ?? line) : line;
  return tiers.find((t) => g >= t.from && (t.to === null || g <= t.to)) ?? tiers[tiers.length - 1];
}
/** A margin in $/gal; null when none applies here (never $0.00). */
export function marginRate(v: string | undefined, b: MarginBasis, ents: EntityMap = LIVE): number | null {
  if (!v) return null;
  if (!isTemplate(v)) return isPercentMargin(v) ? round4((b.base * marginValue(v)) / 100) : marginValue(v);
  const e = ents.get(v);
  if (!e) return null;
  const m = e.margin ?? FIXED_MARGIN;
  if (m.appliesTo === "specific") {
    return marginTier(e, b)?.rate ?? productRowOf(m, b)?.rate ?? null;
  }
  if (m.rateKind === "volume") return marginTier(e, b)?.rate ?? null;
  /* ONE AMOUNT FOR THE ORDER, spread over its gallons. */
  if (isOrderAmount(e)) return (e.value ?? 0) / (b.orderGallons || b.gallons || MARGIN_GALLONS);
  return m.unit === "%" ? round4((b.base * (e.value ?? 0)) / 100) : (e.value ?? 0);
}
/** SET, INHERITED OR NOT SET (PRI-265) — a ship-to on its customer's pricing
 *  inherits the margin; one with its own pricing and none set has none. */
export type MarginState = "set" | "inherited" | "notSet";
export const marginStateOf = (r: Pick<ConfigRow, "margin" | "applied" | "base" | "productId">, ents?: EntityMap): MarginState =>
  marginRate(r.margin, r, ents) === null ? "notSet" : r.applied === "customer" ? "inherited" : "set";

/** An entity's name; a typed margin's is its value. */
const nameFor = (s: Setting, id: string, ents: EntityMap) => (s === "margin" ? marginText(id, ents) : (ents.get(id)?.name ?? id));

const FEE_SEED: [string, number, string][] = [
  ["Environmental Fee", 0.02, "State environmental recovery"],
  ["Delivery Fee", 0.05, "Per-gallon delivery charge"],
  ["Small Drop Fee", 0.08, "Drops under 500 gallons"],
  ["Inspection Fee", 0.01, "Tank inspection recovery"],
  ["Fuel Surcharge", 0.03, "Carrier fuel surcharge"],
  ["Weekend Delivery Fee", 0.04, "Saturday and Sunday drops"],
];
const TAX_SEED: [string, number, string][] = [
  ["Federal Excise", 0.244, "Federal excise tax"],
  ["LA State Excise", 0.2, "Louisiana state excise"],
  ["TX State Excise", 0.2, "Texas state excise"],
  ["MS State Excise", 0.18, "Mississippi state excise"],
  ["NM State Excise", 0.21, "New Mexico state excise"],
  ["AL State Excise", 0.29, "Alabama state excise"],
  ["LUST Fee", 0.001, "Leaking underground storage tank fee"],
  ["LA Parish Sales Tax", 0.03, "Parish sales tax, Louisiana"],
  /* TAX SETUP (Yash, 2026-12-05) — the setup page's two more, so both
     pages name the same taxes. */
  ["LA Inspection Fee", 0.00125, "Louisiana petroleum inspection"],
  ["Harris County Sales Tax", 0.02, "County sales tax, Houston area"],
];
const ADDER_SEED: [string, number, string][] = [
  ["Hurricane Season Surcharge", 0.04, "Gulf Coast storm-season supply cost"],
  ["Winter Blend Adder", 0.025, "Winterized diesel premium"],
  ["River Access Adder", 0.02, "Barge and river-access drops"],
  ["Cold Flow Additive", 0.018, "Anti-gel treatment, Nov–Mar"],
  ["Lubricity Additive", 0.012, "Treatment for ultra-low sulfur diesel"],
  ["Premium Detergent Adder", 0.035, "Top-tier gasoline detergent"],
  ["Remote Location Adder", 0.045, "Drops past 100 miles of a terminal"],
  ["Dyed Diesel Handling", 0.01, "Dye injection and segregation"],
];
const RATE_TYPES = ["OPIS Rack Avg", "OPIS Rack Low", "OPIS Rack High", "Contract Rack", "Spot"];
/* The seeded history's nine markets; four more OPIS cities (Yash,
   2026-12-02) give the nearest-market lookup real choices across Texas —
   kept out of the seeded changes so that history reads as before. */
const SEED_MARKETS = ["Houston", "Lake Charles", "Baton Rouge", "Shreveport", "Midland", "Austin", "Greenville", "Mobile", "Beaumont"];
const MARKETS = [...SEED_MARKETS, "San Antonio", "El Paso", "Lubbock", "Corpus Christi"];

const RATE_DESC: Record<string, string> = {
  "OPIS Rack Avg": "Average of the day's OPIS rack postings",
  "OPIS Rack Low": "Lowest OPIS rack posting of the day",
  "OPIS Rack High": "Highest OPIS rack posting of the day",
  "Contract Rack": "Supplier contract rack price",
  Spot: "Spot market price at lifting",
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const ent = (setting: Setting, prefix: string) => ([name, value, desc]: [string, number, string]): Entity =>
  ({ id: `${prefix}-${slug(name)}`, setting, name, value, desc });

export const ENTITIES: Entity[] = [
  ...MARGIN_SEED.map(([name, value, desc, shape]): Entity => ({ ...ent("margin", "m")([name, value, desc]), margin: { ...FIXED_MARGIN, ...shape } })),
  ...FEE_SEED.map(ent("fee", "f")),
  ...TAX_SEED.map(ent("tax", "t")),
  ...ADDER_SEED.map(ent("adder", "a")),
  ...RATE_TYPES.map((name): Entity => ({ id: `r-${slug(name)}`, setting: "rateType", name, desc: RATE_DESC[name] })),
  ...MARKETS.map((name): Entity => ({ id: `k-${slug(name)}`, setting: "market", name, desc: `Rack prices posted at ${name} terminals` })),
];

export const money = (n: number, dp = 4) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(dp)}`;
export const cents = (n: number) => `${n >= 0 ? "+" : "−"}${Math.round(Math.abs(n) * 1000) / 10}¢`;
// ---------------------------------------------------------- configuration --

export type AppliedFrom = "shipto" | "customer" | "hub";

export interface ConfigRow {
  id: string;
  customerId: string;
  shiptoId: string;
  productId: string;
  rateType: string;
  market: string;
  /** Typed ("0.18", "5%"), a template ("m-…"), or "" for Not set. */
  margin: string;
  fees: string[];
  taxes: string[];
  adders: string[];
  /** $/gal off, configured on the record — not part of bulk changes. */
  discount: number;
  applied: AppliedFrom;
  /** No pricing set up yet — the row waits to be configured. */
  configured: boolean;
  /** Base price today, $/gal. */
  base: number;
  /** VENDOR PRICING (Yash, 2026-12-16) — a 3PL record; absent on first party. */
  channel?: "3pl";
  /** Vendor pricing only: margins for named vendors. `margin` is the
   *  default every other vendor gets. */
  vendorMargins?: VendorMarginRow[];
  /** PASS-THROUGH (3PL, any rate type) — the vendor's fees, taxes or freight billed on
   *  with a % markup, in place of the ones that apply here. */
  passThrough?: PassThrough;
  /** MULTIPLE FEES ON ONE ORDER (first party) — absent is off. */
  multiFee?: MultiFee;
}

/** One vendor-specific margin row on a Vendor pricing record. */
export interface PassMarkup {
  on: boolean;
  /** Percent of the vendor's figure, as typed; blank is no markup. */
  value: string;
}
export interface PassThrough {
  fee: PassMarkup;
  tax: PassMarkup;
  freight: PassMarkup;
}
export type PassKind = keyof PassThrough;
/** Whether this record bills the vendor's fees (taxes, freight) instead of ours. */
export const passes = (r: Pick<ConfigRow, "channel" | "passThrough">, kind: PassKind) => r.channel === "3pl" && !!r.passThrough?.[kind].on;

export interface VendorMarginRow {
  id: string;
  vendors: string[];
  /** As a record's: typed, a template, or "" for Not set. */
  margin: string;
}

const MARKET_BY_STATE: Record<string, string[]> = {
  LA: ["k-lake-charles", "k-baton-rouge", "k-shreveport"],
  TX: ["k-houston", "k-midland", "k-austin", "k-beaumont"],
  MS: ["k-greenville"],
  NM: ["k-midland"],
  AL: ["k-mobile"],
};
const CUSTOMER_MARGIN: Record<string, number> = {
  onsite: 0.16,
  adamas: 0.22,
  mustang: 0.22,
  gulf: 0.18,
  bayou: 0.16,
  lonestar: 0.15,
  pelican: 0.26,
  redriver: 0.16,
  "delta-ag": 0.12,
  permian: 0.22,
  coastal: 0.1,
  natchez: 0.15,
};

/** Customers whose margin is a template. */
const CUSTOMER_TEMPLATE: Record<string, string> = { "delta-ag": "m-ag-co-op-margin", gulf: "m-fleet-contract-margin", pelican: "m-tank-wagon-volume-margin" };
/** A ship-to priced on its own: mostly typed; some templates, a few below the
 *  rack, at $0.00, in % or with none set. */
function ownMargin(id: string, usual: number): string {
  const h = hash(`om${id}`);
  if (h > 0.94) return "";
  if (h > 0.9) return "0";
  if (h > 0.85) return "-0.05";
  if (h > 0.8) return "5%";
  if (h > 0.6) return pick(["m-standard-rack-margin", "m-oilfield-account-margin", "m-tank-wagon-volume-margin", "m-order-total-margin", "m-rack-plus-margin"], `ot${id}`);
  return marginOf(hash(`fr${id}`) > 0.7 ? usual + 0.03 : usual);
}

/** The first two ShipTos on Configuration (OnSite): every case lands on them. */
const DEMO_SHIPTOS = SHIPTOS.filter((st) => st.customerId === "onsite").slice(0, 2).map((st) => st.id);

/** New accounts with nothing priced yet — the customer and every ship-to. */
const NEW_ACCOUNTS = ["bluebonnet", "gulf-bend", "caprock"];
/** Caprock's first ship-tos are set up on its customer pricing; the rest are new. */
const CAPROCK_SET_UP = 20;
const siteNo = (shiptoId: string) => Number(shiptoId.slice(shiptoId.lastIndexOf("-") + 1));
const setUp = (s: { id: string; customerId: string }) => s.customerId === "caprock" && siteNo(s.id) <= CAPROCK_SET_UP;
/** The customers seeded history is drawn from — new accounts have none. */
const SEED_CUSTOMERS = CUSTOMERS.filter((c) => !NEW_ACCOUNTS.includes(c.id));

const CONTRACT_PRODUCTS: Record<string, string[]> = {
  onsite: ["ulsd", "ddt"], adamas: ["u87"], mustang: ["ddt"], houma: ["mgo"], magnolia: ["b20"], panhandle: ["lpg"],
  "east-tx": ["dct"], "red-stick": ["u87", "m89"], "san-jacinto": ["ulsd"], "gulf-south": ["ulsd"], "hill-country": ["dct"],
};

function seedRows(): ConfigRow[] {
  return SHIPTOS.flatMap((s) => {
    /* A new account's ship-tos carry most of its products — 8 to 11. */
    const n = NEW_ACCOUNTS.includes(s.customerId) && s.customerId !== "gulf-bend" ? 8 + Math.floor(hash(`n${s.id}`) * 4) : 2 + Math.floor(hash(`n${s.id}`) * 3);
    const start = Math.floor(hash(`p${s.id}`) * PRODUCTS.length);
    const st = stateOf(s);
    /* CONTRACT PRODUCTS (Yash, 2026-12-21) — a customer's first ship-tos also
       price the products its sample contracts cover, so contract pricing
       shows in configuration and on orders. Added after the usual picks. */
    const picks = Array.from({ length: n }, (_, i) => PRODUCTS[(start + i * 5) % PRODUCTS.length]);
    const own = SHIPTOS.filter((x) => x.customerId === s.customerId).indexOf(s);
    const extra = own < 4 ? (CONTRACT_PRODUCTS[s.customerId] ?? []).filter((id) => !picks.some((p) => p.id === id)).map((id) => PRODUCTS.find((p) => p.id === id)!).filter(Boolean) : [];
    return [...picks, ...extra].map((p): ConfigRow => {
      const id = `${s.id}~${p.id}`;
      const margin = CUSTOMER_MARGIN[s.customerId] ?? 0.15;
      const applied: AppliedFrom = setUp(s) ? "customer" : s.customerId === "natchez" ? "shipto" : hash(`ap${s.id}`) > 0.9 ? "hub" : hash(`ap${s.id}`) > 0.6 ? "shipto" : "customer";
      return {
        id,
        customerId: s.customerId,
        shiptoId: s.id,
        productId: p.id,
        rateType: setUp(s) ? "r-opis-rack-avg" : `r-${slug(pick(RATE_TYPES.slice(0, 4), `rt${id}`))}`,
        market: setUp(s) ? "k-midland" : pick(MARKET_BY_STATE[st] ?? ["k-houston"], `mk${s.id}`),
        margin: applied === "shipto" ? ownMargin(id, margin) : (CUSTOMER_TEMPLATE[s.customerId] ?? marginOf(margin)),
        fees: hash(`fd${id}`) > 0.55 ? ["f-environmental-fee", "f-delivery-fee"] : ["f-environmental-fee"],
        taxes: ["t-federal-excise", `t-${st.toLowerCase()}-state-excise`, ...(st === "LA" ? ["t-la-inspection-fee"] : [])].filter((t) => TAX_SEED.some(([nm]) => `t-${slug(nm)}` === t)),
        adders: s.customerId === "gulf" || s.customerId === "pelican" ? ["a-hurricane-season-surcharge"] : [],
        discount: hash(`dc${s.customerId}`) > 0.6 ? 0.01 : 0,
        // Most ShipTos inherit their customer's pricing; some carry their own; a few price from a hub.
        // Natchez prices every ShipTo on its own (its customer record isn't set up).
        applied,
        // A few rows are new and not priced yet — never the demo ShipTos.
        configured: setUp(s) || (!NEW_ACCOUNTS.includes(s.customerId) && (DEMO_SHIPTOS.includes(s.id) || hash(`uc${id}`) < 0.95)),
        base: 2.4 + Math.round(hash(`b${id}`) * 1100) / 1000,
      };
    });
  });
}

// ------------------------------------------------------------------ changes --

export type Operation = "add" | "replace" | "set" | "remove" | "edit" | "create";
export const OPERATION_LABEL: Record<Operation, string> = {
  add: "Add",
  replace: "Replace",
  set: "Set",
  remove: "Remove",
  edit: "Edit value",
  create: "Create",
};

/** What happened, read at a glance — the Action column. */
/* FOUR WORDS (Yash, 2026-11-17) — "Replaced" misled: one tax is not
   replaced by three. Something went on (Added), came off (Deleted), or
   changed (Updated); Deactivated is a setup record switched off. A change
   that both adds and deletes reads as Updated. */
/* THE TAGS, BY LEVEL (Yash, 2026-11-25). An artifact in Pricing setup is
   Added (created), Activated, Deactivated or Updated (value, name,
   description…; several at once). On a customer or ship-to, pricing is
   Configured the first time; an artifact is then Assigned or Unassigned; a
   replaced artifact or a changed single value is Updated, and so is a change
   with several actions. Nothing is deleted — setup only deactivates. */
export type Action = "Added" | "Activated" | "Deactivated" | "Updated" | "Configured" | "Assigned" | "Unassigned";
export const ACTIONS: Action[] = ["Added", "Activated", "Deactivated", "Updated", "Configured", "Assigned", "Unassigned"];
/** The before of a value that had none (UX-167: one word for it). */
export const NOT_SET = "Not set";
const OP_ACTION: Record<Operation, Action> = {
  add: "Assigned",
  remove: "Unassigned",
  replace: "Updated",
  set: "Updated",
  edit: "Updated",
  create: "Added",
};
/* A SETUP RECORD'S OWN FIELDS (Yash, 2026-11-18) — a rate type or
   market renamed, re-described, its hubs or address moved, shown on or off
   Today's pricing, or switched off. Every such edit is a change in the
   Activity feed; it reaches the ship-tos that use the record. */
export type SetupField = "name" | "desc" | "address" | "hubs" | "todays" | "active" | "code" | "erpId" | "applicable" | "application" | "rule" | "scope" | "rate";
export const FIELD_LABEL: Record<SetupField, string> = {
  name: "Name",
  desc: "Description",
  address: "Location",
  hubs: "Hubs",
  todays: "Today's pricing",
  active: "Status",
  /* A fee's own fields (fee rule engine, Yash 2026-11-27). */
  code: "Code",
  erpId: "ERP ID",
  applicable: "Applicable type",
  application: "Application",
  rule: "Rule",
  scope: "Scope",
  rate: "Rate",
};
export const editAction = (e: { operation: Operation; field?: SetupField; to?: string; configure?: boolean }): Action =>
  e.field === "active" ? (e.to === "Inactive" ? "Deactivated" : "Activated") : e.field ? "Updated" : e.configure ? "Assigned" : OP_ACTION[e.operation];
export function recordAction(c: {
  edits: { operation: Operation; field?: SetupField; to?: string; configure?: boolean }[];
  undoOf?: string;
  configures?: boolean;
  resets?: boolean;
  rollbackOf?: string;
}): Action {
  if (c.configures) return "Configured";
  if (c.resets || c.rollbackOf || c.undoOf) return "Updated";
  const a = [...new Set(c.edits.map(editAction))];
  if (a.length === 1) return a[0];
  /* A STATUS CHANGE IS NOT HIDDEN BY THE EDITS BESIDE IT (2026-11-25). */
  if (a.includes("Deactivated")) return "Deactivated";
  if (a.includes("Activated")) return "Activated";
  return "Updated";
}
/** One line's action: for a list, did things come off, go on, or both. */
export function lineAction(l: ImpactLine): Action {
  if (l.field) return l.field === "active" ? (l.after === "Inactive" ? "Deactivated" : "Activated") : "Updated";
  if (!IS_LIST[l.setting]) return "Updated";
  if (l.before.includes(" · ")) return "Updated";
  const off = l.beforeIds.some((id) => !l.afterIds.includes(id));
  const on = l.afterIds.some((id) => !l.beforeIds.includes(id));
  return off && on ? "Updated" : on ? "Assigned" : "Unassigned";
}

/** One edit: what it does, to which rows. A submit carries one or more. */
export interface Edit {
  setting: Setting;
  operation: Operation;
  entityIds: string[];
  /** Edit: the entity's new value. */
  amount?: number;
  /** Edit: a margin template's new rate, as it reads ("5%", "$0.18 – $0.30"). */
  rate?: string;
  rowIds: string[];
  /** Made from Customer Pricing (inherited by these rows), not on the rows. */
  via?: "customer";
  /** Sets up pricing on unconfigured rows. */
  configure?: boolean;
  /** Puts a ShipTo row back on its customer's pricing. */
  reset?: boolean;
  /** Edit: one of the record's own fields, not its value — from → to. */
  field?: SetupField;
  from?: string;
  to?: string;
}

/** Where the change was made. */
export type Source = "shiptoInline" | "shiptoBulk" | "customer" | "setup" | "import" | "system";
export const SOURCE_LABEL: Record<Source, string> = {
  shiptoInline: "Ship-to pricing · Inline",
  shiptoBulk: "Ship-to pricing · Bulk",
  customer: "Customer pricing",
  setup: "Pricing setup",
  import: "Import",
  /* NEAREST MARKET (Yash, 2026-12-02) — the system assigned it, not a person. */
  system: "System",
};

export type ChangeStatus = "applied" | "partlyFailed" | "scheduled" | "canceled" | "undone";
export const STATUS_LABEL: Record<ChangeStatus, string> = {
  applied: "Applied",
  partlyFailed: "Partly failed",
  scheduled: "Scheduled",
  canceled: "Canceled",
  undone: "Undone",
};

export interface ImpactLine {
  rowId: string;
  customerId: string;
  shiptoId: string;
  productId: string;
  setting: Setting;
  before: string;
  after: string;
  /** Entities on the row before and after — what entity history reads. */
  beforeIds: string[];
  afterIds: string[];
  /** $/gal the row's price moves by (0 for name-only settings). */
  delta: number;
  /** A setup record's own field changed here — the price did not. */
  field?: SetupField;
  outcome: "changed" | "failed" | "pending";
  error?: string;
}

export type OrderReason = "Locked" | "Manual price" | "Quoted price";
export interface OrderImpact {
  id: string;
  rowId: string;
  customerId: string;
  shiptoId: string;
  productId: string;
  delivery: number;
  gallons: number;
  before: number;
  after: number;
  status: "repriced" | "kept";
  reason?: OrderReason;
}

export interface ChangeRecord {
  id: string;
  title: string;
  edits: Edit[];
  source: Source;
  by: string;
  madeAt: number;
  /** When it took (or takes) effect. Equals madeAt unless scheduled. */
  effectiveAt: number;
  status: ChangeStatus;
  /** Rows in scope already at the target — counted, not recorded. */
  noChange: number;
  lines: ImpactLine[];
  orders: OrderImpact[];
  undoOf?: string;
  undoneBy?: string;
  editedAt?: number;
  retriedAt?: number;
  /** Set pricing up where there was none. */
  configures?: boolean;
  /** Put ShipTo rows back on their customer's pricing. */
  resets?: boolean;
  /** Reverses this one change on a ship-to's or a customer's rows. */
  rollbackOf?: string;
  /** A customer's own pricing, when no ship-to inherits it yet (no lines). */
  customerId?: string;
  /** Kept by another store (the fee rule engine) and shown here: read-only —
   *  never undone or rolled back from the log. */
  external?: "fee" | "tax";
  /** What the change says, when no artifact edit says it — a customer's
   *  ship-to pricing setting, or a market the system picked and why. */
  note?: string;
  /** A 3PL record's change (Vendor pricing, 2026-12-16); absent on first party. */
  channel?: "3pl";
}

export const scopeOf = (c: { edits: Edit[] }) => [...new Set(c.edits.flatMap((e) => e.rowIds))];
/** A change said by its note (a margin source) names what its prices moved on. */
export const settingsOf = (c: { edits: Edit[]; lines: ImpactLine[] }) => [...new Set((c.edits.length ? c.edits : c.lines).map((e) => e.setting))];

// ---------------------------------------------------------------- applying --

export type EntityMap = Map<string, Entity>;

/** How a row reads for one setting, which entities that is, and its $/gal. */
export function readSetting(row: ConfigRow, setting: Setting, ents: EntityMap): { text: string; ids: string[]; value: number } {
  if (IS_LIST[setting]) {
    const ids = row[ROW_KEY[setting as keyof typeof ROW_KEY]];
    const list = ids.map((id) => ents.get(id)).filter((x): x is Entity => !!x);
    return {
      text: list.length ? list.map((x) => x.name).join(", ") : "None",
      ids,
      value: list.reduce((n, x) => n + (x.value ?? 0), 0),
    };
  }
  if (setting === "margin") return { text: marginText(row.margin, ents), ids: row.margin ? [marginOf(row.margin)] : [], value: marginRate(row.margin, row, ents) ?? 0 };
  const id = setting === "rateType" ? row.rateType : row.market;
  if (!id) return { text: "—", ids: [], value: 0 };
  return { text: ents.get(id)?.name ?? "—", ids: [id], value: 0 };
}

export const effectivePrice = (row: ConfigRow, ents: EntityMap) =>
  row.base +
  readSetting(row, "margin", ents).value +
  (passes(row, "fee") ? 0 : readSetting(row, "fee", ents).value) +
  (passes(row, "tax") ? 0 : readSetting(row, "tax", ents).value) +
  readSetting(row, "adder", ents).value -
  row.discount;

/** The row after one edit. */
export function applyEdit(row: ConfigRow, e: Edit): ConfigRow {
  if (IS_LIST[e.setting]) {
    const key = ROW_KEY[e.setting as keyof typeof ROW_KEY];
    const list = row[key];
    if (e.operation === "add") return { ...row, [key]: [...new Set([...list, ...e.entityIds])] };
    if (e.operation === "replace") return { ...row, [key]: [...e.entityIds] };
    if (e.operation === "remove") return { ...row, [key]: list.filter((x) => !e.entityIds.includes(x)) };
    return row;
  }
  /* A MARGIN IS CLEARED BY SETTING NOTHING — Not set, never the customer's. */
  if (e.setting === "margin" && e.operation === "set") return { ...row, margin: e.entityIds[0] ?? "" };
  if (e.operation === "set" && e.entityIds[0]) return { ...row, [e.setting]: e.entityIds[0] };
  return row;
}

/** Every ship-to's hub, at once — its market's hub. */
export function hubMap(rows: ConfigRow[], ents: EntityMap): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) if (!out.has(r.shiptoId) && r.market) out.set(r.shiptoId, `${ents.get(r.market)?.name ?? "Houston"} hub`);
  return out;
}

/** A Pricing Setup edit changes the entity itself, so every row using it moves. */
function rowsUsing(rows: ConfigRow[], id: string, setting: Setting) {
  return rows.filter((r) =>
    setting === "margin"
      ? r.margin === id || !!r.vendorMargins?.some((v) => v.margin === id)
      : IS_LIST[setting] ? r[ROW_KEY[setting as keyof typeof ROW_KEY]].includes(id) : (r as unknown as Record<string, unknown>)[setting] === id
  );
}

export interface Projection {
  lines: ImpactLine[];
  noChange: number;
  /** Rows after the change, keyed by id — to commit. */
  next: Map<string, ConfigRow>;
}

const lineBase = (row: ConfigRow, setting: Setting) => ({
  rowId: row.id,
  customerId: row.customerId,
  shiptoId: row.shiptoId,
  productId: row.productId,
  setting,
  outcome: "changed" as const,
});

/** What a submit would do, against current pricing. Edits apply in order, so a
 *  later edit sees an earlier one. For an entity edit, `ents` must already
 *  hold the new value and `before` the old one. */
export function project(rows: ConfigRow[], edits: Edit[], ents: EntityMap, before?: EntityMap): Projection {
  const work = new Map(rows.map((r) => [r.id, r]));
  const next = new Map<string, ConfigRow>();
  const lines: ImpactLine[] = [];
  let noChange = 0;
  for (const e of edits) {
    if (e.operation === "edit" && e.field) {
      for (const row of rowsUsing(rows, e.entityIds[0], e.setting))
        lines.push({
          ...lineBase(row, e.setting),
          before: e.from ?? "",
          after: e.to ?? "",
          beforeIds: [e.entityIds[0]],
          afterIds: [e.entityIds[0]],
          delta: 0,
          field: e.field,
        });
      continue;
    }
    if (e.operation === "edit") {
      const ent0 = (before ?? ents).get(e.entityIds[0]);
      const ent1 = ents.get(e.entityIds[0]);
      if (!ent0 || !ent1) continue;
      if (e.setting === "margin") {
        /* A TEMPLATE'S RATE REACHES EVERY PRICE LINKED TO IT. */
        for (const row of rowsUsing(rows, ent1.id, "margin")) {
          const was = marginRate(ent0.id, row, before ?? ents);
          const now = marginRate(ent1.id, row, ents);
          const text = (x: Entity, n: number | null) => (x.margin?.appliesTo === "specific" ? (n === null ? NO_MARGIN : dollars(n)) : templateRate(x));
          if (text(ent0, was) === text(ent1, now)) continue;
          lines.push({
            ...lineBase(row, "margin"),
            before: `${ent0.name} · ${text(ent0, was)}`,
            after: `${ent1.name} · ${text(ent1, now)}`,
            beforeIds: [ent0.id],
            afterIds: [ent1.id],
            delta: round4((now ?? 0) - (was ?? 0)),
          });
        }
        continue;
      }
      if (ent0.value === ent1.value) continue;
      for (const row of rowsUsing(rows, e.entityIds[0], e.setting))
        lines.push({
          ...lineBase(row, e.setting),
          before: `${ent0.name} · ${money(ent0.value ?? 0)}`,
          after: `${ent1.name} · ${money(ent1.value ?? 0)}`,
          beforeIds: [ent0.id],
          afterIds: [ent1.id],
          delta: round4((ent1.value ?? 0) - (ent0.value ?? 0)),
        });
      continue;
    }
    for (const id of e.rowIds) {
      const row = work.get(id);
      if (!row) continue;
      // Unconfigured rows have no pricing to change — only a configure sets them up.
      if (!row.configured && !e.configure) continue;
      const after = e.configure ? { ...applyEdit(row, e), configured: true } : applyEdit(row, e);
      const was = readSetting(row, e.setting, ents);
      const now = readSetting(after, e.setting, ents);
      if (was.text === now.text) {
        noChange++;
        continue;
      }
      lines.push({
        ...lineBase(row, e.setting),
        before: was.text,
        after: now.text,
        beforeIds: was.ids,
        afterIds: now.ids,
        delta: Math.round((now.value - was.value) * 10000) / 10000,
      });
      work.set(id, after);
      next.set(id, after);
    }
  }
  return { lines, noChange, next };
}

/** Open orders on the changed rows: most reprice; locked orders, manual
 *  prices and quoted prices keep the price they have. One set per row, priced
 *  by the row's net move. */
export function ordersFor(lines: ImpactLine[], rows: Map<string, ConfigRow>, at: number, seed: string): OrderImpact[] {
  /* A RENAME REACHES ORDERS, AT THE SAME PRICE (Yash, 2026-11-18) — they
     show the new name. Other field edits (description, hubs, status…)
     reach no order. */
  const byRow = new Map<string, { l: ImpactLine; delta: number; nameOnly: boolean }>();
  for (const l of lines) {
    if (l.outcome === "failed") continue;
    if (l.field && l.field !== "name") continue;
    const cur = byRow.get(l.rowId);
    byRow.set(l.rowId, { l, delta: (cur?.delta ?? 0) + l.delta, nameOnly: (cur?.nameOnly ?? true) && l.field === "name" });
  }
  const out: OrderImpact[] = [];
  for (const [rowId, { l, delta: d, nameOnly }] of byRow) {
    const h = hash(`o${seed}${rowId}`);
    const n = h > 0.62 ? 2 : h > 0.3 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const k = hash(`k${seed}${rowId}${i}`);
      const row = rows.get(rowId);
      const price = (row?.base ?? 2.9) + 0.6 + Math.round(hash(`pr${rowId}`) * 300) / 1000;
      const delta = nameOnly ? 0 : d || Math.round((hash(`d${seed}${rowId}`) - 0.45) * 60) / 1000;
      const kept = !nameOnly && k > 0.82;
      out.push({
        id: `ORD-${58000 + Math.floor(hash(`id${seed}${rowId}${i}`) * 9000)}`,
        rowId,
        customerId: l.customerId,
        shiptoId: l.shiptoId,
        productId: l.productId,
        delivery: at + Math.ceil(k * 6) * DAY,
        gallons: 500 + Math.floor(hash(`g${seed}${rowId}${i}`) * 75) * 100,
        before: price,
        after: kept ? price : Math.round((price + delta) * 10000) / 10000,
        status: kept ? "kept" : "repriced",
        reason: kept ? (k > 0.95 ? "Quoted price" : k > 0.89 ? "Manual price" : "Locked") : undefined,
      });
    }
  }
  return out;
}

/** A record's new value: a margin template's rate as it was saved, else $/gal. */
const valueText = (e: Edit) => e.rate ?? money(e.amount ?? 0);

export function editTitle(e: Edit, ents: EntityMap): string {
  const names = e.entityIds.map((id) => nameFor(e.setting, id, ents)).join(", ");
  const s = SETTING_LABEL[e.setting];
  if (e.field === "name") return `${e.from} renamed to ${e.to}`;
  if (e.field === "active") return `${names} ${e.to === "Inactive" ? "deactivated" : "activated"}`;
  if (e.field) return `${names}: ${FIELD_LABEL[e.field].toLowerCase()} updated`;
  switch (e.operation) {
    case "add":
      return `${names} assigned`;
    case "replace":
      return `${s} updated: ${names}`;
    case "set":
      return e.entityIds.length ? `${s} set to ${names}` : `${s} cleared`;
    case "remove":
      return `${names} unassigned`;
    case "edit":
      return `${names} changed to ${valueText(e)}`;
    case "create":
      return `${names} created`;
  }
}

export const recordTitle = (edits: Edit[], ents: EntityMap) =>
  edits.length === 1
    ? editTitle(edits[0], ents)
    : `${edits.length} changes: ${[...new Set(edits.map((e) => SETTING_LABEL[e.setting]))].join(", ")}`;

// ------------------------------------------------------------- simulation --

interface Plan {
  at: number;
  by: string;
  source: Source;
  edits: (rows: ConfigRow[], ents: EntityMap) => Edit[];
  status?: ChangeStatus;
  effectiveAt?: number;
  /** Fail this share of lines (a partly failed run). */
  fail?: number;
  /** Undo this change straight after, by the same person. */
  undoAfter?: number;
}

const rowsOf = (rows: ConfigRow[], f: (r: ConfigRow) => boolean) => rows.filter(f).map((r) => r.id);
const catOf = (r: ConfigRow) => productOf(r.productId).categoryId;
const at = (daysAgo: number, h: number, m = 0) => {
  const d = new Date(NOW - daysAgo * DAY);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

/** A steady background of everyday changes over the last ~120 days. */
function backgroundPlans(): Plan[] {
  const out: Plan[] = [];
  for (let d = 120; d >= 1; d--) {
    // Enough history to read as real, not so much that every entity's log is noise.
    const per = d <= 14 ? 2 : d <= 45 ? 1 : d % 3 === 0 ? 1 : 0;
    for (let i = 0; i < per; i++) {
      const seed = `bg${d}-${i}`;
      const h = hash(seed);
      const by = pick(USERS, `u${seed}`);
      const time = at(d, 7 + Math.floor(hash(`t${seed}`) * 10), Math.floor(hash(`mm${seed}`) * 60));
      const cust = pick(SEED_CUSTOMERS, `c${seed}`).id;
      if (h < 0.42) {
        // Inline: one row, one setting.
        const kind = pick(["fee", "fee", "rateType", "margin"] as const, `k${seed}`);
        out.push({
          at: time,
          by,
          source: "shiptoInline",
          edits: (rows) => {
            // The demo ShipTos carry only their curated cases.
            const row = pick(rows.filter((r) => r.customerId === cust && !DEMO_SHIPTOS.includes(r.shiptoId)), `row${seed}`);
            if (kind === "margin") {
              const to = Math.max(0, (isTemplate(row.margin) || isPercentMargin(row.margin) ? 0.15 : marginValue(row.margin)) + (hash(`dir${seed}`) > 0.4 ? 1 : -1) * pick([0.005, 0.01, 0.02], `a${seed}`));
              return [{ setting: "margin", operation: "set", entityIds: [marginOf(to)], rowIds: [row.id] }];
            }
            if (kind === "fee")
              return [
                {
                  setting: "fee",
                  operation: hash(`fa${seed}`) > 0.5 ? "add" : "remove",
                  entityIds: [pick(["f-small-drop-fee", "f-delivery-fee", "f-fuel-surcharge"], `fe${seed}`)],
                  rowIds: [row.id],
                },
              ];
            return [{ setting: "rateType", operation: "set", entityIds: [`r-${slug(pick(RATE_TYPES, `r${seed}`))}`], rowIds: [row.id] }];
          },
        });
      } else if (h < 0.82) {
        // Bulk: a customer's rows, often one product category; now and then two edits in one submit.
        /* ACROSS ACCOUNTS (Yash, 2026-11-16: "why always 1 customer?") — a
           market or rate-type move, a new fee, hits several customers at once,
           so four bulk changes in ten span two or three of them. */
        /* Seven in ten span three to six customers (Yash, 2026-11-16: "at
           least 4–5"); the rest stay on one account. */
        const many = 3 + Math.floor(hash(`n${seed}`) * 4);
        const custs =
          hash(`sp${seed}`) > 0.3
            ? uniq([cust, ...Array.from({ length: many * 2 }, (_, k) => pick(SEED_CUSTOMERS, `c${k}${seed}`).id)]).slice(0, many)
            : [cust];
        const cat = hash(`cat${seed}`) > 0.4 ? pick(["diesel", "gasoline", "def", "bio"], `cc${seed}`) : null;
        /* FEES, TAXES AND ADDERS LEAD (Yash, 2026-11-17) — margin is the small one. */
        const kind = pick(["fee", "fee", "tax", "tax", "adder", "adder", "feeTax", "feeAdder", "margin", "pair"] as const, `bk${seed}`);
        out.push({
          at: time,
          by,
          source: hash(`src${seed}`) > 0.9 ? "import" : "shiptoBulk",
          edits: (rows) => {
            const ids = rowsOf(rows, (r) => custs.includes(r.customerId) && (!cat || catOf(r) === cat) && !DEMO_SHIPTOS.includes(r.shiptoId));
            const margin: Edit = { setting: "margin", operation: "set", entityIds: [pick(MARGIN_RATES, `me${seed}`)], rowIds: ids };
            const market: Edit = { setting: "market", operation: "set", entityIds: [`k-${slug(pick(SEED_MARKETS, `km${seed}`))}`], rowIds: ids };
            if (kind === "margin") return [margin];
            if (kind === "pair") return [{ setting: "rateType", operation: "set", entityIds: [pick(["r-contract-rack", "r-opis-rack-low"], `pr${seed}`)], rowIds: ids }, market];
            if (kind === "fee")
              return [{ setting: "fee", operation: "add", entityIds: [pick(["f-small-drop-fee", "f-inspection-fee", "f-fuel-surcharge", "f-delivery-fee"], `bf${seed}`)], rowIds: ids }];
            const tax: Edit = { setting: "tax", operation: hash(`to${seed}`) > 0.7 ? "remove" : "add", entityIds: [pick(["t-lust-fee", "t-la-parish-sales-tax"], `bt${seed}`)], rowIds: ids };
            const fee: Edit = { setting: "fee", operation: hash(`fo${seed}`) > 0.7 ? "remove" : "add", entityIds: [pick(["f-small-drop-fee", "f-inspection-fee", "f-fuel-surcharge", "f-weekend-delivery-fee"], `bf2${seed}`)], rowIds: ids };
            const adder: Edit = { setting: "adder", operation: hash(`ao${seed}`) > 0.75 ? "remove" : "add", entityIds: [pick(["a-hurricane-season-surcharge", "a-winter-blend-adder", "a-river-access-adder"], `ba${seed}`)], rowIds: ids };
            if (kind === "tax") return [tax];
            if (kind === "adder") return [adder];
            if (kind === "feeTax") return [fee, tax];
            if (kind === "feeAdder") return [fee, adder];
            if (kind === "market") return [market];
            return [{ setting: "rateType", operation: "set", entityIds: [pick(["r-contract-rack", "r-opis-rack-low", "r-opis-rack-avg"], `rr${seed}`)], rowIds: ids }];
          },
        });
      } else {
        // Pricing Setup: an entity's own value.
        // Routine value edits stay off the entities every demo row carries.
        const id = pick(["f-small-drop-fee", "f-inspection-fee", "f-fuel-surcharge", "t-la-parish-sales-tax", "t-lust-fee", "a-river-access-adder", "a-winter-blend-adder"], `sf${seed}`);
        out.push({
          at: time,
          by,
          source: "setup",
          edits: (_r, ents) => {
            const e = ents.get(id)!;
            const nv = Math.max(0.005, Math.round(((e.value ?? 0.1) + (hash(`ev${seed}`) > 0.4 ? 0.01 : -0.01)) * 10000) / 10000);
            return [{ setting: e.setting, operation: "edit", entityIds: [id], amount: nv, rowIds: [] }];
          },
        });
      }
    }
  }
  return out;
}

/** The handful of changes the prototype's story leans on. */
function storyPlans(): Plan[] {
  /* ONE ACCOUNT OR SEVERAL (Yash, 2026-11-16) — a bulk change reaches the
     accounts of a region at once, as it does in a tenant's day. */
  const cust = (c: string | string[], cat?: string) => (rows: ConfigRow[]) =>
    rowsOf(rows, (x) => ([] as string[]).concat(c).includes(x.customerId) && (!cat || catOf(x) === cat));
  /** The demo ShipTo's rows. */
  const demo = (rows: ConfigRow[]) => rowsOf(rows, (x) => x.shiptoId === DEMO_SHIPTOS[0]);
  const demo2 = (rows: ConfigRow[]) => rowsOf(rows, (x) => x.shiptoId === DEMO_SHIPTOS[1]);
  /** A customer-pricing edit: the customer's ShipTos that inherit it. */
  const inherit = (c: string, setting: Setting, operation: Operation, entityIds: string[]) => (rows: ConfigRow[]): Edit[] => [
    { setting, operation, entityIds, rowIds: rowsOf(rows, (x) => x.customerId === c && x.applied === "customer") },
  ];
  const one =
    (setting: Setting, operation: Operation, entityIds: string[], scope: (r: ConfigRow[]) => string[]) =>
    (rows: ConfigRow[]): Edit[] => [{ setting, operation, entityIds, rowIds: scope(rows) }];
  return [
    // Same weekday last week, for the stat comparison.
    { at: at(7, 9, 5), by: "Priya Nair", source: "shiptoBulk", edits: one("fee", "add", ["f-fuel-surcharge"], cust(["mustang", "bayou", "redriver", "coastal", "lonestar"])) },
    { at: at(7, 13, 20), by: "Cody McLelland", source: "shiptoInline", edits: one("margin", "set", ["0.19"], (r) => cust("bayou")(r).slice(0, 1)) },
    // ---- Every case, for the demo. Inline ones land on Creole County Road 12 Depot
    // (OnSite), so its ShipTo history shows them all.
    { at: at(40, 9, 10), by: "Yash J", source: "setup", edits: () => [{ setting: "tax", operation: "create", entityIds: ["t-la-parish-sales-tax"], rowIds: [] }] },
    { at: at(39, 10, 0), by: "Priya Nair", source: "shiptoBulk", edits: one("tax", "add", ["t-la-parish-sales-tax"], cust(["onsite", "bayou", "pelican", "delta-ag", "natchez"])) },
    { at: at(30, 11, 30), by: "Marcus Hale", source: "setup", edits: () => [{ setting: "tax", operation: "edit", entityIds: ["t-la-parish-sales-tax"], amount: 0.035, rowIds: [] }] },
    { at: at(26, 14, 0), by: "Valarie Rogers", source: "shiptoInline", edits: one("tax", "remove", ["t-la-parish-sales-tax"], (r) => demo(r).slice(0, 1)) },
    { at: at(22, 9, 45), by: "Cody McLelland", source: "shiptoBulk", edits: one("tax", "replace", ["t-federal-excise", "t-tx-state-excise"], cust(["lonestar", "adamas", "permian", "mustang"], "def")) },
    { at: at(35, 8, 15), by: "Yash J", source: "setup", edits: () => [{ setting: "adder", operation: "create", entityIds: ["a-river-access-adder"], rowIds: [] }] },
    { at: at(34, 9, 0), by: "Yash J", source: "shiptoInline", edits: one("adder", "add", ["a-river-access-adder"], (r) => demo(r)) },
    { at: at(20, 13, 10), by: "Priya Nair", source: "setup", edits: () => [{ setting: "adder", operation: "edit", entityIds: ["a-river-access-adder"], amount: 0.03, rowIds: [] }] },
    { at: at(12, 15, 40), by: "Marcus Hale", source: "shiptoInline", edits: one("adder", "remove", ["a-river-access-adder"], (r) => demo(r).slice(1, 2)) },
    { at: at(18, 10, 20), by: "Valarie Rogers", source: "shiptoInline", edits: one("margin", "set", ["0.2"], (r) => demo(r).slice(0, 1)) },
    { at: at(11, 9, 5), by: "Cody McLelland", source: "shiptoInline", edits: one("margin", "set", ["0.17"], (r) => demo(r).slice(0, 1)) },
    { at: at(16, 11, 0), by: "Yash J", source: "shiptoInline", edits: one("fee", "replace", ["f-delivery-fee"], (r) => demo(r).slice(1, 2)) },
    { at: at(15, 16, 25), by: "Priya Nair", source: "shiptoInline", edits: one("market", "set", ["k-baton-rouge"], (r) => demo(r).slice(0, 1)) },
    { at: at(14, 8, 30), by: "Marcus Hale", source: "shiptoInline", edits: one("rateType", "set", ["r-contract-rack"], (r) => demo(r).slice(1, 2)) },
    // The second demo ShipTo (Lake Charles FM 1960 Hub): every entity, every action.
    { at: at(33, 10, 5), by: "Cody McLelland", source: "shiptoInline", edits: one("margin", "set", ["0.15"], (r) => demo2(r).slice(0, 1)) },
    { at: at(29, 15, 20), by: "Priya Nair", source: "shiptoInline", edits: one("fee", "add", ["f-small-drop-fee"], (r) => demo2(r).slice(1, 2)) },
    { at: at(24, 9, 0), by: "Valarie Rogers", source: "shiptoInline", edits: one("fee", "remove", ["f-small-drop-fee"], (r) => demo2(r).slice(1, 2)) },
    { at: at(21, 11, 40), by: "Marcus Hale", source: "shiptoInline", edits: one("tax", "add", ["t-lust-fee"], (r) => demo2(r).slice(0, 1)) },
    { at: at(19, 14, 0), by: "Yash J", source: "shiptoInline", edits: one("adder", "add", ["a-winter-blend-adder"], (r) => demo2(r).slice(2, 3)) },
    { at: at(17, 10, 30), by: "Priya Nair", source: "shiptoInline", edits: one("rateType", "set", ["r-opis-rack-high"], (r) => demo2(r).slice(0, 1)) },
    { at: at(12, 9, 15), by: "Cody McLelland", source: "shiptoInline", edits: one("market", "set", ["k-lake-charles"], (r) => demo2(r).slice(2, 3)) },
    // OnSite's customer pricing: every entity and action, inherited by its ShipTos.
    { at: at(31, 8, 50), by: "Valarie Rogers", source: "customer", edits: inherit("onsite", "margin", "set", ["0.17"]) },
    { at: at(27, 13, 30), by: "Priya Nair", source: "customer", edits: inherit("onsite", "fee", "add", ["f-fuel-surcharge"]) },
    { at: at(23, 10, 10), by: "Marcus Hale", source: "customer", edits: inherit("onsite", "fee", "remove", ["f-fuel-surcharge"]) },
    { at: at(20, 9, 30), by: "Yash J", source: "customer", edits: inherit("onsite", "rateType", "set", ["r-opis-rack-avg"]) },
    { at: at(16, 15, 0), by: "Cody McLelland", source: "customer", edits: inherit("onsite", "market", "set", ["k-lake-charles"]) },
    { at: at(9, 11, 45), by: "Valarie Rogers", source: "customer", edits: inherit("onsite", "adder", "add", ["a-river-access-adder"]) },
    { at: at(4, 16, 20), by: "Priya Nair", source: "customer", edits: inherit("onsite", "adder", "remove", ["a-river-access-adder"]) },
    { at: at(3, 9, 5), by: "Yash J", source: "customer", edits: inherit("onsite", "tax", "replace", ["t-federal-excise", "t-la-state-excise", "t-lust-fee"]) },
    { at: at(6, 14, 15), by: "Valarie Rogers", source: "customer", edits: inherit("onsite", "margin", "set", ["0.18"]) },
    // Pricing Setup: a fee's value edited, so every entity type has one.
    { at: at(25, 10, 0), by: "Marcus Hale", source: "setup", edits: () => [{ setting: "fee", operation: "edit", entityIds: ["f-weekend-delivery-fee"], amount: 0.045, rowIds: [] }] },
    // Customer pricing: every entity, set once for a customer and inherited.
    { at: at(13, 10, 0), by: "Priya Nair", source: "customer", edits: inherit("onsite", "tax", "add", ["t-lust-fee"]) },
    { at: at(10, 14, 30), by: "Valarie Rogers", source: "customer", edits: inherit("gulf", "adder", "add", ["a-winter-blend-adder"]) },
    { at: at(8, 11, 15), by: "Cody McLelland", source: "customer", edits: inherit("bayou", "market", "set", ["k-baton-rouge"]) },
    { at: at(6, 9, 50), by: "Marcus Hale", source: "customer", edits: inherit("mustang", "fee", "remove", ["f-delivery-fee"]) },
    // Customer pricing: set once for the customer, reaching every ShipTo of it.
    { at: at(9, 10, 30), by: "Valarie Rogers", source: "customer", edits: inherit("redriver", "margin", "set", ["0.18"]) },
    { at: at(5, 14, 5), by: "Priya Nair", source: "customer", edits: inherit("pelican", "fee", "add", ["f-delivery-fee"]) },
    { at: at(1, 9, 40), by: "Marcus Hale", source: "customer", edits: inherit("delta-ag", "rateType", "set", ["r-opis-rack-avg"]) },
    // Pricing Setup: a record's own fields (Yash, 2026-11-18) — renamed,
    // re-described, hubs moved, switched off — each reaching its ship-tos.
    { at: at(5, 10, 15), by: "Priya Nair", source: "setup", edits: () => [{ setting: "rateType", operation: "edit", entityIds: ["r-opis-rack-avg"], rowIds: [], field: "name", from: "OPIS Average", to: "OPIS Rack Avg" }] },
    { at: at(4, 13, 40), by: "Cody McLelland", source: "setup", edits: () => [{ setting: "market", operation: "edit", entityIds: ["k-lake-charles"], rowIds: [], field: "hubs", from: "Lake Charles hub", to: "Lake Charles hub, Sulphur hub" }] },
    { at: at(1, 16, 5), by: "Valarie Rogers", source: "setup", edits: () => [{ setting: "rateType", operation: "edit", entityIds: ["r-opis-rack-high"], rowIds: [], field: "active", from: "Active", to: "Inactive" }] },
    // Every tag has a sample (Yash, 2026-11-25): a record set up for the first
    // time (Configured), and an artifact switched back on (Activated).
    {
      at: at(3, 11, 25),
      by: "Priya Nair",
      source: "shiptoInline",
      edits: (r) => {
        const ids = rowsOf(r, (x) => !x.configured).slice(0, 4);
        return [
          { setting: "rateType", operation: "set", entityIds: ["r-opis-rack-avg"], rowIds: ids, configure: true },
          { setting: "market", operation: "set", entityIds: ["k-houston"], rowIds: ids, configure: true },
          { setting: "margin", operation: "set", entityIds: ["0.15"], rowIds: ids, configure: true },
          { setting: "fee", operation: "add", entityIds: ["f-delivery-fee"], rowIds: ids, configure: true },
        ];
      },
    },
    { at: at(7, 15, 0), by: "Marcus Hale", source: "setup", edits: () => [{ setting: "adder", operation: "edit", entityIds: ["a-river-access-adder"], rowIds: [], field: "active", from: "Inactive", to: "Active" }] },
    // Pricing Setup: a new fee created (not on any row yet).
    { at: at(27, 11, 20), by: "Yash J", source: "setup", edits: () => [{ setting: "fee", operation: "create", entityIds: ["f-weekend-delivery-fee"], rowIds: [] }] },
    // A change undone straight after.
    { at: at(3, 15, 10), by: "Valarie Rogers", source: "shiptoBulk", edits: one("market", "set", ["k-beaumont"], cust(["coastal", "gulf", "lonestar"])), undoAfter: 12 },
    // A schedule canceled before it ran.
    { at: at(4, 11, 0), by: "Marcus Hale", source: "shiptoBulk", edits: one("margin", "set", ["0.15"], cust(["lonestar", "adamas", "permian", "mustang"])), status: "canceled", effectiveAt: at(2, 6, 0) },
    // Last night's scheduled run, partly failed: rate type and market together.
    {
      at: at(2, 16, 45),
      by: "Priya Nair",
      source: "shiptoBulk",
      edits: (r) => [
        { setting: "rateType", operation: "set", entityIds: ["r-contract-rack"], rowIds: cust(["lonestar", "adamas", "permian", "mustang"])(r) },
        { setting: "market", operation: "set", entityIds: ["k-houston"], rowIds: cust(["lonestar", "adamas", "permian", "mustang"])(r) },
      ],
      effectiveAt: at(1, 18, 0),
      fail: 0.06,
    },
    // Today, before 10:40.
    { at: at(0, 7, 12), by: "Yash J", source: "setup", edits: () => [{ setting: "tax", operation: "edit", entityIds: ["t-la-parish-sales-tax"], amount: 0.035, rowIds: [] }] },
    { at: at(0, 8, 3), by: "Cody McLelland", source: "shiptoBulk", edits: one("fee", "add", ["f-small-drop-fee"], cust(["lonestar", "gulf", "coastal", "mustang"], "gasoline")) },
    { at: at(0, 8, 40), by: "Valarie Rogers", source: "shiptoInline", edits: one("rateType", "set", ["r-opis-rack-low"], (r) => cust("redriver")(r).slice(1, 2)) },
    {
      at: at(0, 9, 15),
      by: "Priya Nair",
      source: "shiptoBulk",
      /* A BULK CHANGE CARRIES SEVERAL EDITS (Yash, 2026-11-17: "fees, adders and bulk are the complex ones"). */
      /* A BULK CHANGE READS LIKE A REAL ONE (Yash, 2026-11-17) — each edit
         on its own accounts, so the prices inside differ row to row:
         an adder added, a fee added, a tax deleted, a margin updated. */
      edits: (r) => [
        { setting: "adder", operation: "add", entityIds: ["a-hurricane-season-surcharge"], rowIds: cust("coastal")(r) },
        { setting: "fee", operation: "add", entityIds: ["f-weekend-delivery-fee"], rowIds: cust("bayou")(r) },
        { setting: "tax", operation: "remove", entityIds: ["t-lust-fee"], rowIds: cust("onsite")(r) },
        { setting: "margin", operation: "set", entityIds: ["0.17"], rowIds: cust("bayou", "gasoline")(r) },
      ],
    },
    { at: at(0, 9, 52), by: "Marcus Hale", source: "import", edits: one("market", "set", ["k-austin"], cust(["lonestar", "adamas", "mustang"])) },
    {
      at: at(0, 10, 18),
      by: "Yash J",
      source: "shiptoBulk",
      edits: (r) => [
        { setting: "tax", operation: "add", entityIds: ["t-lust-fee"], rowIds: cust(["natchez", "delta-ag"], "gasoline")(r) },
        { setting: "fee", operation: "remove", entityIds: ["f-delivery-fee"], rowIds: cust("onsite", "diesel")(r) },
        { setting: "margin", operation: "set", entityIds: ["0.18"], rowIds: cust("natchez")(r) },
        { setting: "adder", operation: "add", entityIds: ["a-winter-blend-adder"], rowIds: cust("delta-ag")(r) },
      ],
    },
    // Two schedules on the same Gulf Coast rows: the one that runs later wins.
    { at: at(0, 9, 30), by: "Yash J", source: "shiptoBulk", edits: one("adder", "add", ["a-winter-blend-adder"], cust(["gulf", "coastal", "pelican", "bayou"], "diesel")), status: "scheduled", effectiveAt: at(0, 14, 0) },
    {
      at: at(0, 10, 5),
      by: "Priya Nair",
      source: "shiptoBulk",
      edits: (r) => [
        { setting: "fee", operation: "add", entityIds: ["f-weekend-delivery-fee"], rowIds: cust("gulf", "gasoline")(r) },
        { setting: "adder", operation: "add", entityIds: ["a-river-access-adder"], rowIds: cust("coastal")(r) },
        { setting: "tax", operation: "add", entityIds: ["t-lust-fee"], rowIds: cust("lonestar", "gasoline")(r) },
        { setting: "margin", operation: "set", entityIds: ["0.21"], rowIds: cust("mustang")(r) },
      ],
      status: "scheduled",
      effectiveAt: at(-1, 6, 0),
    },
  ];
}

export interface Seed {
  rows: ConfigRow[];
  entities: Entity[];
  changes: ChangeRecord[];
}

export function buildSeed(): Seed {
  // Unconfigured rows carry no pricing at all.
  let rows = seedRows().map((r) =>
    r.configured ? r : { ...r, rateType: "", market: "", margin: "", fees: [], taxes: [], adders: [], discount: 0, applied: "shipto" as const },
  );
  const ents: EntityMap = new Map(ENTITIES.map((e) => [e.id, { ...e }]));
  /* EVERY CHANGE APPLIES ON THE SPOT AND SUCCEEDS (Yash, 2026-11-17) — no
     schedules, cancellations or failed runs for now: a scheduled plan applies
     when it was made, a canceled one never happened, failures are dropped. */
  const plans = [...backgroundPlans(), ...storyPlans()]
    .filter((p) => p.status !== "canceled")
    .map((p) => ({ ...p, status: undefined, effectiveAt: undefined, fail: undefined }))
    .sort((a, b) => a.at - b.at);
  const changes: ChangeRecord[] = [];
  let n = 1000;
  const pending: Plan[] = [];

  const commit = (p: Plan, edits: Edit[], undoOf?: string, explicit?: Projection) => {
    const before = new Map(ents);
    if (!explicit) for (const e of edits) if (e.operation === "edit") ents.set(e.entityIds[0], { ...ents.get(e.entityIds[0])!, value: e.amount });
    const proj = explicit ?? project(rows, edits, ents, before);
    if (proj.lines.length === 0 && !edits.some((e) => e.operation === "create")) {
      for (const e of edits) if (e.operation === "edit") ents.set(e.entityIds[0], before.get(e.entityIds[0])!);
      return null;
    }
    const id = `CH-${++n}`;
    const lines = proj.lines.map((l) => (p.fail && hash(`f${id}${l.rowId}`) < p.fail ? { ...l, outcome: "failed" as const, error: "Pricing service timed out" } : l));
    const failed = new Set(lines.filter((l) => l.outcome === "failed").map((l) => l.rowId));
    // Editing a ShipTo row gives it its own pricing: it stops inheriting the customer's.
    // (Seeded bulk changes are treated as fills that keep the inheritance, so the
    // demo still has customers whose ShipTos inherit; live bulk edits do flip.)
    const own = p.source === "shiptoInline" || (p.source !== "customer" && edits.some((e) => e.setting === "margin" && !e.configure));
    rows = rows.map((r) => (proj.next.has(r.id) && !failed.has(r.id) ? { ...proj.next.get(r.id)!, ...(own && r.applied === "customer" ? { applied: "shipto" as const } : {}) } : r));
    const eff = p.effectiveAt ?? p.at;
    const rec: ChangeRecord = {
      id,
      title: undoOf ? `Undo: ${recordTitle(edits, ents)}` : recordTitle(edits, ents),
      edits,
      source: p.source,
      by: p.by,
      madeAt: p.at,
      effectiveAt: eff,
      status: failed.size ? "partlyFailed" : "applied",
      noChange: proj.noChange,
      lines,
      orders: ordersFor(lines, new Map(rows.map((r) => [r.id, r])), eff, id),
      undoOf,
      configures: edits.length > 0 && edits.every((e) => e.configure) ? true : undefined,
    };
    changes.push(rec);
    return rec;
  };

  for (const p of plans) {
    if (p.status === "scheduled" || p.status === "canceled") {
      pending.push(p);
      continue;
    }
    let edits = p.edits(rows, ents).filter((e) => e.operation === "edit" || e.operation === "create" || e.rowIds.length);
    /* A SAMPLE EDIT THAT MOVES NOTHING IS LEFT OUT (Yash, 2026-11-17) — no
       "0 product prices" line in a bulk change. */
    if (edits.length > 1) {
      const moved = new Set(project(rows, edits, ents).lines.map((l) => l.setting));
      edits = edits.filter((e) => e.operation === "edit" || e.operation === "create" || moved.has(e.setting));
    }
    if (!edits.length) continue;
    const rec = commit(p, edits);
    if (rec && p.undoAfter) {
      const u = commit({ ...p, at: p.at + p.undoAfter * 60_000, effectiveAt: undefined }, edits, rec.id, undoProjection(rows, rec, ents));
      if (u) {
        rec.status = "undone";
        rec.undoneBy = u.id;
      }
    }
  }
  // Schedules and cancellations: projected on today's pricing, not applied.
  for (const p of pending) {
    const edits = p.edits(rows, ents);
    const proj = project(rows, edits, ents);
    const id = `CH-${++n}`;
    const eff = p.effectiveAt ?? p.at;
    changes.push({
      id,
      title: recordTitle(edits, ents),
      edits,
      source: p.source,
      by: p.by,
      madeAt: p.at,
      effectiveAt: eff,
      status: p.status!,
      noChange: proj.noChange,
      lines: proj.lines.map((l) => ({ ...l, outcome: "pending" as const })),
      orders: ordersFor(proj.lines, new Map(rows.map((r) => [r.id, r])), eff, id),
    });
  }
  changes.sort((a, b) => b.madeAt - a.madeAt);
  return { rows, entities: [...ents.values()], changes };
}

/** Undo puts each changed row's before value back, and touches nothing else. */
export function undoProjection(rows: ConfigRow[], rec: ChangeRecord, ents: EntityMap): Projection {
  const work = new Map(rows.map((r) => [r.id, r]));
  const next = new Map<string, ConfigRow>();
  const lines: ImpactLine[] = [];
  // Last line first, so a row edited twice ends where it started.
  for (const l of [...rec.lines].reverse()) {
    if (l.outcome !== "changed") continue;
    const row = work.get(l.rowId);
    if (!row) continue;
    const s = l.setting;
    const back: ConfigRow = IS_LIST[s] ? { ...row, [ROW_KEY[s as keyof typeof ROW_KEY]]: l.beforeIds } : { ...row, [s]: l.beforeIds[0] ?? "" };
    const was = readSetting(row, s, ents);
    const now = readSetting(back, s, ents);
    if (was.text === now.text) continue;
    lines.push({ ...lineBase(row, s), before: was.text, after: now.text, beforeIds: was.ids, afterIds: now.ids, delta: Math.round((now.value - was.value) * 10000) / 10000 });
    work.set(row.id, back);
    next.set(row.id, back);
  }
  return { lines: lines.reverse(), noChange: 0, next };
}

/** Rows put to the given states: a line for every setting that moves. */
export function stateProjection(rows: ConfigRow[], targets: Map<string, ConfigRow>, ents: EntityMap): Projection {
  const next = new Map<string, ConfigRow>();
  const lines: ImpactLine[] = [];
  for (const row of rows) {
    const t = targets.get(row.id);
    if (!t) continue;
    let moved = t.applied !== row.applied;
    for (const st of SETTINGS) {
      const was = readSetting(row, st, ents);
      const now = readSetting(t, st, ents);
      if (was.text === now.text) continue;
      lines.push({ ...lineBase(row, st), before: was.text, after: now.text, beforeIds: was.ids, afterIds: now.ids, delta: Math.round((now.value - was.value) * 10000) / 10000 });
      moved = true;
    }
    if (moved) next.set(row.id, t);
  }
  return { lines, noChange: 0, next };
}

/* ROLL BACK ONE CHANGE (Yash, 2026-11-17) — on one ship-to's or customer's
   rows only, and only while nothing later has touched what it moved. */

const DONE: ChangeStatus[] = ["applied", "partlyFailed", "undone"];
/** The rows of `rowIds` this change reached — its lines, or a reset's rows. */
const reachOf = (c: ChangeRecord, ids: Set<string>) => ({
  lines: c.lines.filter((l) => l.outcome === "changed" && ids.has(l.rowId)),
  resetRows: c.resets ? c.edits.flatMap((e) => e.rowIds).filter((id) => ids.has(id)) : [],
});

/** Can this change be rolled back on these rows? */
export function rollbackEligible(changes: ChangeRecord[], rec: ChangeRecord, rowIds: string[]): boolean {
  if (rec.undoOf || rec.rollbackOf || rec.configures || (rec.status !== "applied" && rec.status !== "partlyFailed")) return false;
  const ids = new Set(rowIds);
  const mine = reachOf(rec, ids);
  if (!mine.lines.length && !mine.resetRows.length) return false;
  const keys = new Set([...mine.lines.map((l) => `${l.rowId}|${l.setting}`)]);
  const rows = new Set([...mine.lines.map((l) => l.rowId), ...mine.resetRows]);
  return !changes.some(
    (c) =>
      c.id !== rec.id &&
      DONE.includes(c.status) &&
      c.effectiveAt > rec.effectiveAt &&
      (c.lines.some((l) => l.outcome === "changed" && (keys.has(`${l.rowId}|${l.setting}`) || (mine.resetRows.length > 0 && rows.has(l.rowId)))) ||
        (c.resets && c.edits.some((e) => e.rowIds.some((id) => rows.has(id)))))
  );
}

/** The rows of `rowIds` with this change taken back. */
export function revertRows(rows: ConfigRow[], rec: ChangeRecord, rowIds: string[]): Map<string, ConfigRow> {
  const ids = new Set(rowIds);
  const work = new Map(rows.filter((r) => ids.has(r.id)).map((r) => [r.id, r]));
  const mine = reachOf(rec, ids);
  for (const id of mine.resetRows) {
    const row = work.get(id);
    if (row) work.set(id, { ...row, applied: "shipto" });
  }
  for (const l of [...mine.lines].reverse()) {
    const row = work.get(l.rowId);
    if (!row) continue;
    work.set(row.id, IS_LIST[l.setting] ? { ...row, [ROW_KEY[l.setting as keyof typeof ROW_KEY]]: l.beforeIds } : { ...row, [l.setting]: l.beforeIds[0] ?? "" });
  }
  return work;
}

// ------------------------------------------------------------- formatting --

const DT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const D = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const T = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
export const fmtDateTime = (t: number) => DT.format(t);
export const fmtDate = (t: number) => D.format(t);
export const fmtTime = (t: number) => T.format(t);
const STAMP = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
/** THE CHANGE LOG'S TIME (Yash, 2026-11-27) — the date and the time to the
 *  second, never Today or Yesterday: "Nov 26, 2026, 11:37:36 PM". */
export const fmtStamp = (t: number) => STAMP.format(t);
export const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
export const isSameDay = (a: number, b: number) => startOfDay(a) === startOfDay(b);
/** "Today, 2:00 PM" / "Tomorrow, 6:00 AM" / "Nov 12, 2026, 6:00 PM". */
export function fmtWhen(t: number) {
  if (isSameDay(t, NOW)) return `Today, ${fmtTime(t)}`;
  if (isSameDay(t, NOW + DAY)) return `Tomorrow, ${fmtTime(t)}`;
  if (isSameDay(t, NOW - DAY)) return `Yesterday, ${fmtTime(t)}`;
  return fmtDateTime(t);
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** Base-price moves for one ShipTo in a period — Price Explorer owns these, the
 *  history only counts them. Roughly one feed update per product per weekday. */
export function basePriceMoves(shiptoId: string, rows: ConfigRow[], from: number, to: number) {
  const products = rows.filter((r) => r.shiptoId === shiptoId).length;
  const days = Math.max(1, Math.round((to - from) / DAY));
  return Math.round(products * days * (5 / 7) * (0.8 + hash(`bp${shiptoId}`) * 0.4));
}

// ------------------------------------------------------------ summaries --

/** The Change column, read with Action beside it: what moved, not the verb.
 *  Added / removed / created: the names. Replaced / changed: before → after.
 *  A value edit: the entity's old → new $/gal. */
/** One edit's change: names for add/remove/create, before → after for a
 *  replace or set, old → new $/gal for a value edit. `lines` are the rows it
 *  moved (to read what it replaced). */
/* A CHANGE AS PARTS (Yash, 2026-11-16) — text, and a name list that shows
   its first names and folds the rest into "+N" (hover lists them, as Service
   Work's order rows do). `editSummary` / `changeSummary` are the same parts as
   plain text, for search, sort and titles. */
export type SummaryPart = string | { names: string[]; label: string };
const partsText = (parts: SummaryPart[]) =>
  parts.map((p) => (typeof p === "string" ? p : p.names.length <= 2 ? p.names.join(", ") : `${p.names[0]} +${p.names.length - 1} more`)).join("");

export function editParts(e: Edit, lines: ImpactLine[], ents: EntityMap): SummaryPart[] {
  /* WHAT MOVED, BY NAME; a typed margin is its value. */
  const name = (id: string) => nameFor(e.setting, id, ents);
  const label = ({ margin: "margins", fee: "fees", tax: "taxes", rateType: "rate types", market: "markets", adder: "adders" } as const)[e.setting];
  const list = (ids: string[]): SummaryPart => ({ names: ids.map(name), label });
  if (e.setting === "margin" && e.operation === "set") {
    const was = uniq(lines.filter((l) => l.setting === "margin").flatMap((l) => l.beforeIds));
    const to = marginSaid(e.entityIds[0], ents);
    if (e.configure) return [to];
    return was.length ? [list(was), ` → ${to}`] : [`${NOT_SET} → ${to}`];
  }
  if (e.field === "name") return [`Name: ${e.from || NOT_SET} → ${e.to || NOT_SET}`];
  if (e.field === "active") return [list(e.entityIds)];
  if (e.field === "desc") return [list(e.entityIds), ": description updated"];
  if (e.field) return [list(e.entityIds), `: ${FIELD_LABEL[e.field].toLowerCase()} ${e.from || NOT_SET} → ${e.to || NOT_SET}`];
  if (e.operation === "add" || e.operation === "remove" || e.operation === "create" || e.configure) return [list(e.entityIds)];
  if (e.operation === "edit") {
    const was = lines.find((l) => l.setting === e.setting && l.beforeIds.includes(e.entityIds[0]))?.before.split(" · ")[1];
    return [list(e.entityIds), `: ${was ?? NOT_SET} → ${valueText(e)}`];
  }
  /* REPLACED: BEFORE → AFTER (Yash, 2026-11-25), "Not set" when there was none. */
  const mine = lines.filter((l) => l.setting === e.setting);
  const off = uniq(mine.flatMap((l) => l.beforeIds.filter((id) => !l.afterIds.includes(id))));
  return off.length ? [list(off), " → ", list(e.entityIds)] : [`${NOT_SET} → `, list(e.entityIds)];
}

export const editSummary = (e: Edit, lines: ImpactLine[], ents: EntityMap) => partsText(editParts(e, lines, ents));

export function changeParts(c: ChangeRecord, ents: EntityMap): SummaryPart[] {
  /* NO CHANGE IDS ON SCREEN (Yash, 2026-11-18) — an undo says what it undid. */
  if (c.undoOf) return ["Undo: ", ...changeParts({ ...c, undoOf: undefined }, ents)];
  if (c.resets) return ["Reset to customer pricing"];
  if (c.rollbackOf) return [`Rollback of ${c.rollbackOf}`];
  if (c.note) return [c.note];
  /* CONFIGURED: what was assigned, by artifact (Yash, 2026-11-25). */
  if (c.configures)
    return c.edits.flatMap((e, i) => [...(i > 0 ? [" · "] : []), `${SETTING_LABEL[e.setting]} assigned: `, ...editParts({ ...e, operation: "add" }, c.lines, ents)]);
  return c.edits.flatMap((e, i) => [
    ...(i > 0 ? [" · "] : []),
    /* "{ARTIFACT}: names" for one edit; "{Artifact} {action}: …" for several,
       so each says its verb (Yash, 2026-11-25): "Fees updated: A, B → C ·
       Tax assigned: D · Margin unassigned: E". A setup record's own edit
       names itself, so it takes no artifact prefix alone. */
    ...(c.edits.length > 1
      ? [`${SETTING_LABEL[e.setting]} ${editAction(e).toLowerCase()}: `]
      : e.field || e.operation === "edit"
        ? []
        : [`${SETTING_LABEL[e.setting]}: `]),
    ...editParts(e, c.lines, ents),
  ]);
}

/** The Change column as text: what moved. */
export const changeSummary = (c: ChangeRecord, ents: EntityMap) => partsText(changeParts(c, ents));

// ------------------------------------------------------- customer pricing --

/** Customer Pricing: one record per customer, inherited by every ShipTo of it
 *  that isn't priced on its own (or from a hub). Shown from the first
 *  inheriting row; an edit here lands on all of them. */
export interface CustomerRow {
  customerId: string;
  /** ShipTo × product rows that inherit customer pricing. */
  rowIds: string[];
  shiptos: number;
  sample: ConfigRow;
}
export function customerRows(rows: ConfigRow[]): CustomerRow[] {
  return CUSTOMERS.map((c) => {
    const mine = rows.filter((r) => r.customerId === c.id);
    const inh = mine.filter((r) => r.applied === "customer");
    return { customerId: c.id, rowIds: inh.map((r) => r.id), shiptos: new Set(inh.map((r) => r.shiptoId)).size, sample: inh[0] ?? mine[0] };
  }).filter((r) => !!r.sample);
}

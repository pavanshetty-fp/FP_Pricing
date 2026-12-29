import type { BannerAlert } from "@/components/ui/alert-banner";
import * as React from "react";
import {
  CURRENT_USER,
  DAY,
  NOW,
  customerOf,
  effectivePrice,
  money,
  productOf,
  readSetting,
  shiptoOf,
  uniq,
  type ConfigRow,
  type EntityMap,
  marginOf,
  marginText,
  marginValue,
  isPercentMargin,
  isOrderLevel,
  isTemplate,
  passes,
} from "./changeLog";
import { NO_PASS, passText } from "./PassThrough";
import { marketViaOf, nearestMarketFor, useChangeLog } from "./changeLogStore";
import { LEVEL_LABEL, shownLevel, assignFreight, freightById, standardFreightNames, isNoFreight, matchForProduct, matchesFor, type Place } from "./freight";
import { factsOf } from "./pricingConfig";
import { LINES_OF_SERVICE } from "../customers";
import { PRODUCTS, SHIPTOS, categoryOf, registerVolume, stateOf, type Customer, type ShipTo } from "./seed";

/*
  BULK RULES (Yash, 2026-11-18) — read as IF / AND / THEN: IF a price matches
  the record (business line, LOS, region, market), AND it belongs to these
  customers, ship-tos and products (and their configurations), THEN change
  these settings — EXCEPT what is left out. A rule is kept and can run again;
  each run keeps every price it touched, before → after, and why the rest
  did not change. A template is a rule's definition without a date.

  Runs do NOT write to the change log yet (Yash, 2026-11-18): what a run set
  is kept here, on top of the configuration rows, so the next preview reads
  the prices the last run left.
*/

// ------------------------------------------------------------- vocabulary --

/** The repo's business lines (Sales settings) and lines of service (customers). */
export const BUSINESS_LINES = ["Fuel", "Lubricants", "Equipment"];
export const LOS: string[] = [...LINES_OF_SERVICE];

/* REGIONS, THE UMBRELLA OVER MARKETS (Yash, 2026-11-18) — invented and
   flagged: the sample's nine markets grouped the way a Gulf South dispatcher
   would say them. */
export const REGIONS: Record<string, string[]> = {
  Louisiana: ["Lake Charles", "Baton Rouge", "Shreveport"],
  "Upper Texas Coast": ["Houston", "Beaumont"],
  "Central Texas": ["Austin", "San Antonio"],
  "West Texas": ["Midland", "Lubbock", "El Paso"],
  "Coastal Bend": ["Corpus Christi"],
  "Mississippi Delta": ["Greenville"],
  "Alabama Gulf Coast": ["Mobile"],
};
export const REGION_NAMES = Object.keys(REGIONS);
export const MARKET_NAMES = Object.values(REGIONS).flat();
export const regionOf = (market: string) => REGION_NAMES.find((r) => REGIONS[r].includes(market)) ?? "";

export type Which = "configured" | "unconfigured" | "both";
export const WHICH: { key: Which; label: string }[] = [
  { key: "configured", label: "Configured" },
  { key: "unconfigured", label: "Unconfigured" },
  { key: "both", label: "Both" },
];
export const whichLabel = (w: Which) => WHICH.find((x) => x.key === w)!.label;
export type Source = "first" | "3pl";
/** THE RULE'S SOURCE FOLLOWS ITS CONDITION — a source picked in one
 *  combination is the rule's, and every combination's source condition
 *  says the same (a rule never reaches both). */
export function syncSource<D extends RuleDef>(d: D): D {
  const label = (s: Source) => (s === "3pl" ? "3PL" : "First party");
  const picked = (d.groups ?? []).flat().filter((c) => c.field === "source" && c.values.length).map((c) => (c.values[0] === "3PL" ? "3pl" : "first") as Source);
  const next = picked.find((s) => s !== (d.source ?? "first")) ?? picked[0] ?? "first";
  return {
    ...d,
    source: next,
    /* PASS-THROUGH IS 3PL ONLY — a first-party rule's row starts over. */
    changes: next === "3pl" ? d.changes : dropPass(d.changes),
    groups: d.groups?.map((g) => g.map((c) => (c.field === "source" ? { ...c, values: [label(next)] } : c))),
  };
}
/** Freight's other action, Assign standard, stands alone — so beside other
 *  changes its row goes rather than starting over. */
function dropPass(changes: ChangeRow[]): ChangeRow[] {
  return changes
    .filter((c) => !(c.action === "passThrough" && c.setting === "freight" && changes.length > 1))
    .map((c) => (c.action === "passThrough" ? { ...blankChange(), setting: c.setting, action: c.setting === "freight" ? ("set" as const) : ("add" as const) } : c));
}
/** A record's pricing source — its channel. */
export const sourceOf = (r: ConfigRow): Source => (r.channel === "3pl" ? "3pl" : "first");
export const SOURCES: { key: Source; label: string }[] = [
  { key: "first", label: "First party" },
  { key: "3pl", label: "3PL" },
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/* SAMPLE FACTS, INVENTED AND FLAGGED: the configuration rows carry no
   business line, line of service, region or pricing source. DEF is sold
   with the lubricants; every other product is fuel. Propane is the propane
   line; "Transport" products go by transport, "Short Truck" ones by tank
   wagon, the rest either. A market's region is its umbrella. One ship-to in
   five is served by a 3PL. */
export function factsOfRow(r: ConfigRow, ents: EntityMap) {
  const p = productOf(r.productId);
  const market = ents.get(r.market)?.name ?? "Houston";
  const los =
    p.id === "lpg" ? "Propane" : /Transport/.test(p.name) ? "Transportation" : /Short Truck/.test(p.name) ? "Tank Wagon" : hash(`los${r.shiptoId}`) > 0.5 ? "Tank Wagon" : "Transportation";
  /* THE REAL CHANNEL (Yash, 2026-12-17) — 3PL records are their own rows now. */
  const source = sourceOf(r);
  return { businessLine: p.categoryId === "def" ? "Lubricants" : "Fuel", los, market, region: regionOf(market), source };
}

// --------------------------------------------------------------- changes --

export type ChangeSetting = "rateType" | "market" | "base" | "margin" | "fee" | "tax" | "adder" | "freight";

/* NEAREST MARKET IN BULK RULES (Yash, 2026-12-10) — a Market condition can
   ask for the prices whose market Nearest market picked, and a change can set
   the market to one market or to Nearest market (each ship-to's own). */
export const NEAREST_MARKET = "Nearest market";
export const NEAREST_ID = "nearest";
type MarketFrom = "nearest" | "rule";
/** A price whose market Nearest market picked — by a run, or by the lookup. */
export const isNearestRow = (r: ConfigRow) => {
  const run = state.via[r.id];
  return run ? run === "nearest" : marketViaOf(r.id)?.by === "system";
};
export type ChangeAction = "set" | "adjustAmount" | "adjustPercent" | "add" | "replace" | "remove" | "passThrough";

export const SETTINGS: { key: ChangeSetting; label: string; actions: ChangeAction[] }[] = [
  { key: "rateType", label: "Rate type", actions: ["set"] },
  { key: "market", label: "Market", actions: ["set"] },
  { key: "base", label: "Base price", actions: ["set", "adjustAmount", "adjustPercent"] },
  { key: "margin", label: "Margin", actions: ["set", "adjustAmount", "add", "replace"] },
  { key: "fee", label: "Fees", actions: ["add", "replace", "remove"] },
  { key: "tax", label: "Taxes", actions: ["add", "replace", "remove"] },
  { key: "adder", label: "Adders", actions: ["add", "replace", "remove"] },
  /* ASSIGN STANDARD FREIGHT (z97h2mq5fu) — the ship-to pin, in bulk; a
     standard freight or No freight. Contract freight is not offered. */
  { key: "freight", label: "Freight", actions: ["set"] },
];
export const settingLabel = (s: ChangeSetting) => SETTINGS.find((x) => x.key === s)!.label;

export function actionLabel(s: ChangeSetting, a: ChangeAction) {
  switch (a) {
    case "set":
      return s === "rateType" || s === "market" ? "Set to" : s === "freight" ? "Assign standard" : "Set to ($/gal)";
    case "adjustAmount":
      return "Adjust by ($/gal)";
    case "adjustPercent":
      return "Adjust by (%)";
    /* ONE MARGIN PER CONFIGURATION (Yash, 2026-12-29): Add fills the records
       that have none; Replace with puts it on every one. */
    case "add":
      return s === "margin" ? "Add template" : "Add";
    case "replace":
      return s === "margin" ? "Replace with template" : "Replace with";
    case "remove":
      return "Remove";
    case "passThrough":
      return "Pass-through (%)";
  }
}

/** THE ACTIONS A CHANGE MAY TAKE beside the other rows (Yash, 2026-11-18): a
 *  value — rate type, base price, margin — is changed once; a list — fees,
 *  taxes, adders — takes Add and Remove together, one row each, but Set or
 *  Replace says it all and stands alone. A 3PL rule can pass the vendor's
 *  fees, taxes (Yash, 2026-12-22) or freight (2026-12-24) through with a
 *  markup, which stands alone for its setting too. */
export const assignsFreight = (c: ChangeRow) => c.setting === "freight" && c.action === "set";
export function actionsFor(s: ChangeSetting, others: ChangeRow[], source: Source = "first"): ChangeAction[] {
  const own = SETTINGS.find((x) => x.key === s)!.actions;
  const all: ChangeAction[] = source === "3pl" && (s === "fee" || s === "tax" || s === "freight") ? [...own, "passThrough"] : own;
  /* ASSIGNING FREIGHT STANDS ALONE — it is the ship-to's, written at the
     ship-to; a price change is written where the price lives. Passing it
     through is the price's, and sits beside the other changes. */
  if (others.some(assignsFreight)) return [];
  if (s === "freight" && others.some((o) => o.setting)) return others.some((o) => o.setting === s) ? [] : all.filter((a) => a !== "set");
  const mine = others.filter((o) => o.setting === s);
  if (!mine.length) return all;
  if (s === "rateType" || s === "market" || s === "base" || s === "margin" || s === "freight") return [];
  if (mine.some((o) => o.action === "set" || o.action === "replace" || o.action === "passThrough")) return [];
  return all.filter((a) => (a === "add" || a === "remove") && !mine.some((o) => o.action === a));
}

/** What the value cell takes for a setting. */
export function valueKind(s: ChangeSetting | "", a?: ChangeAction): "none" | "rateType" | "amount" | "entities" {
  if (!s) return "none";
  if (s === "rateType" || s === "market" || s === "freight") return "rateType";
  if (s === "margin" && (a === "add" || a === "replace")) return "entities";
  if (s === "base" || s === "margin") return "amount";
  return "entities";
}

/** One change — a setting, what to do to it, and the value. */
export interface ChangeRow {
  setting: ChangeSetting | "";
  action: ChangeAction;
  entityIds: string[];
  amount: string;
}

/** A change is filled when it has what its setting and action need. */
export function changeReady(c: ChangeRow) {
  const k = valueKind(c.setting, c.action);
  if (k === "none") return false;
  /* No markup bills the vendor's figure as it is. */
  if (c.action === "passThrough") return true;
  if (k === "rateType" || k === "entities") return c.entityIds.length > 0;
  return Number.isFinite(num(c.amount));
}

// ------------------------------------------------------------------ rules --

/** One IF row — empty for "All". Several values in a cell mean any of them;
 *  rows are OR'd. Region is one value, the umbrella over its markets. */
export interface WhereRow {
  businessLines: string[];
  los: string[];
  region: string;
  markets: string[];
}
/** One customer line — empty customer, ship-tos or products for "All" — and
 *  which of its configurations: the ones set up, the missing ones, or both. */
export interface TargetRow {
  customerId: string;
  shiptoIds: string[];
  productIds: string[];
  which: Which;
  /** Except only: tanks — a price is left out when its tank is picked. */
  assetIds?: string[];
}

/* SAMPLE TANKS, INVENTED AND FLAGGED (Yash, 2026-11-19: Except takes an
   asset). Prices carry no asset; here every ship-to × product price is
   served from one tank, named for its product: "Tank DCT-104". */
export const assetOf = (r: { shiptoId: string; productId: string }) => `${r.shiptoId}~${r.productId}`;
export const assetName = (id: string) => {
  const [shiptoId, productId] = id.split("~");
  return `Tank ${productOf(productId).code}-${100 + Math.floor(hash(`tk${shiptoId}`) * 900)} · ${shiptoOf(shiptoId).name}`;
};

/* ------------------------------------------------- version 2 conditions -- */

/* VERSION 2 — IF THIS, THEN THAT (Yash, 2026-11-18). The IF is a list the
   reader builds: pick a condition (region, market, customer, ship-to…), then
   its values; conditions are ordered by priority — each narrows what the next
   one offers (a customer picked first limits the regions to that customer's;
   a region picked first limits the customers to that region's). Options a
   condition above rules out are shown dimmed, with why. */
export type CondField =
  | "region"
  | "businessLine"
  | "los"
  | "market"
  | "customer"
  | "shipto"
  | "product"
  | "category"
  | "rateType"
  | "applied"
  | "configurations"
  | "source"
  | "freight";
export const COND_FIELDS: { key: CondField; label: string; one?: boolean }[] = [
  /* THE PRICING SOURCE IS A CONDITION (Yash, 2026-11-19) — and since
     2026-12-17 one of two, First party or 3PL, never both: a rule runs on
     one channel's records. Left out, a rule reaches first party. First in
     the list, as it leads a new rule (Yash, 2026-12-22). */
  { key: "source", label: "Pricing source", one: true },
  /* REGION TAKES SEVERAL IN VERSION 2 (Yash, 2026-11-18). */
  /* THE ORDER PEOPLE ASK IN (Yash, 2026-11-19): region, customer, ship-to,
     rate type, market, product, then the rest. */
  { key: "region", label: "Region" },
  { key: "customer", label: "Customer" },
  { key: "shipto", label: "Ship-to" },
  { key: "rateType", label: "Rate type" },
  { key: "market", label: "Market" },
  { key: "product", label: "Product" },
  /* CONFIGURATION, IN SIGHT (Yash, 2026-11-20) — it sat last, below the
     picker's fold. One of three: Configured, Unconfigured, Both. */
  { key: "configurations", label: "Configuration", one: true },
  /* APPLIED PRICING, IN SIGHT (Yash, 2026-11-20) — Ship-to · Customer · Hub. */
  { key: "applied", label: "Applied pricing" },
  /* NO BUSINESS LINE OR LOS (Yash, 2026-11-23) — out of the flow. */
  /* MORE OF WHAT A PRICE CARRIES (Yash, 2026-11-18: "more conditions"). */
  { key: "category", label: "Product category" },
  /* FREIGHT, BY HOW IT GOT THERE (z97h2mq5fu) — "Not configured" picks the
     ship-tos with none, to give them a standard freight. */
  { key: "freight", label: "Freight" },
];
export const condLabel = (f: CondField) => COND_FIELDS.find((x) => x.key === f)!.label;
/** One condition — a field and its values (ids for customer, ship-to and
 *  product; names otherwise; "configured" · "unconfigured" · "both" for
 *  configurations). */
export interface Condition {
  field: CondField | "";
  values: string[];
}
export const blankCondition = (): Condition => ({ field: "", values: [] });
/** "All" picked for a condition — every value, now and later (Yash, 2026-11-18). */
export const ALL_VALUES = "*";
export const ALL_LABEL: Record<CondField, string> = {
  region: "All regions",
  market: "All markets",
  businessLine: "All business lines",
  los: "All LOS",
  customer: "All customers",
  shipto: "All ship-tos",
  product: "All products",
  category: "All product categories",
  rateType: "All rate types",
  applied: "Any applied pricing",
  configurations: "Both",
  /* ONE OF THREE — Both, First party or 3PL (Yash, 2026-11-19). */
  source: "Both",
  freight: "Any freight",
};

export const APPLIED: Record<ConfigRow["applied"], string> = { shipto: "Ship-to", customer: "Customer", hub: "Hub" };

/** What a price reads for a condition's field. */
export function fieldValue(f: CondField, r: ConfigRow, ents: EntityMap): string {
  if (f === "customer") return r.customerId;
  if (f === "shipto") return r.shiptoId;
  if (f === "product") return r.productId;
  if (f === "configurations") return r.configured ? "configured" : "unconfigured";
  if (f === "category") return categoryOf(productOf(r.productId).categoryId).name;
  if (f === "rateType") return ents.get(r.rateType)?.name ?? "";
  if (f === "applied") return APPLIED[r.applied];
  if (f === "source") return sourceOf(r) === "3pl" ? "3PL" : "First party";
  if (f === "freight") {
    const x = rowFreight(r, ents);
    return x.contract ? "Contract" : x.text;
  }
  const facts = factsOfRow(r, ents);
  return f === "businessLine" ? facts.businessLine : f === "los" ? facts.los : f === "market" ? facts.market : facts.region;
}

/** A price meets a condition — an unfinished one (no field, no value) asks nothing. */
export function conditionHits(c: Condition, r: ConfigRow, ents: EntityMap) {
  if (!c.field || !c.values.length || c.values.includes(ALL_VALUES)) return true;
  if (c.field === "configurations") return whichHits(c.values[0] as Which, r);
  if (c.field === "market" && c.values.includes(NEAREST_MARKET) && isNearestRow(r)) return true;
  return c.values.includes(fieldValue(c.field, r, ents));
}

export interface RuleDef {
  name: string;
  source: Source;
  /** VERSION 2 — the IF as ordered conditions; when present it stands in
   *  for `where` and `targets`. */
  conditions?: Condition[];
  /** IF, AS GROUPS (Yash, 2026-11-19): the conditions in a group all hold
   *  (AND); any one group is enough (OR). When present it stands in for
   *  `conditions`. */
  groups?: Condition[][];
  /** Per combination: every condition holds ("all") or any one does ("any"). */
  matches?: ("all" | "any")[];
  /** Between combinations: all of them ("and") or any one ("or"). */
  join?: "and" | "or";
  where: WhereRow[];
  targets: TargetRow[];
  changes: ChangeRow[];
  exclude: TargetRow[];
}

export interface RunResult {
  rowId: string;
  outcome: "updated" | "unchanged" | "skipped" | "failed";
  reason?: string;
  /** For a price the run touched: how it stood, and what moved. */
  before?: ConfigRow;
  lines?: { label: string; before: string; after: string }[];
  priceBefore?: number | null;
  priceAfter?: number | null;
}
export interface Run {
  id: string;
  n: number;
  /** When it runs, or ran. */
  at: number;
  by: string;
  status: "scheduled" | "running" | "done";
  /** Prices it covers, and how many are through. */
  total: number;
  progress: number;
  results: RunResult[];
}

export interface Rule extends RuleDef {
  id: string;
  /** Planned day and time; `timeSet` false = run when created. */
  at: number;
  timeSet: boolean;
  createdBy: string;
  createdAt: number;
  runs: Run[];
}

export interface Template extends RuleDef {
  id: string;
  editedAt: number;
  editedBy: string;
}

export const blankWhere = (): WhereRow => ({ businessLines: [], los: [], region: "", markets: [] });
export const blankTarget = (): TargetRow => ({ customerId: "", shiptoIds: [], productIds: [], which: "configured" });
export const blankChange = (): ChangeRow => ({ setting: "", action: "set", entityIds: [], amount: "" });
export const blankDef = (): RuleDef => ({
  name: "",
  source: "first",
  where: [blankWhere()],
  targets: [blankTarget()],
  changes: [blankChange()],
  exclude: [],
});
/* A NEW RULE STARTS WITH PRICING SOURCE, CUSTOMER AND SHIP-TO (Yash,
   2026-11-23; the source since 2026-12-22) — First party, then both at All, to
   change or remove; a combination added later starts empty. */
export const blankDefV2 = (): RuleDef => ({
  ...blankDef(),
  conditions: [blankCondition()],
  groups: [[{ field: "source", values: ["First party"] }, { field: "customer", values: [ALL_VALUES] }, { field: "shipto", values: [ALL_VALUES] }]],
  matches: ["all"],
});
/** A version 1 definition read as version 2 conditions — a v1 template
 *  loaded into a v2 rule keeps what it says. */
export function toConditions(d: RuleDef): Condition[] {
  if (d.conditions) return d.conditions;
  /* THE SOURCE LEADS (Yash, 2026-12-22), as on a new rule. */
  const out: Condition[] = [{ field: "source", values: [d.source === "3pl" ? "3PL" : "First party"] }];
  /* EVERY CONDITION ROW, MERGED — version 2 takes several values per condition. */
  const all = <K extends "businessLines" | "los" | "markets">(k: K) => uniq(d.where.flatMap((w) => w[k]));
  const regions = uniq(d.where.map((w) => w.region).filter(Boolean));
  if (regions.length) out.push({ field: "region", values: regions });
  if (all("markets").length) out.push({ field: "market", values: all("markets") });
  const customers = d.targets.map((t) => t.customerId).filter(Boolean);
  if (customers.length) out.push({ field: "customer", values: customers });
  const shiptos = d.targets.flatMap((t) => t.shiptoIds);
  if (shiptos.length) out.push({ field: "shipto", values: shiptos });
  const products = uniq(d.targets.flatMap((t) => t.productIds));
  if (products.length) out.push({ field: "product", values: products });
  const which = d.targets.find((t) => t.which !== "configured")?.which;
  if (which) out.push({ field: "configurations", values: [which] });
  return out;
}
export const defOf = (r: RuleDef): RuleDef => ({
  name: r.name,
  source: r.source,
  ...(r.conditions ? { conditions: r.conditions } : {}),
  ...(r.groups ? { groups: r.groups } : {}),
  ...(r.matches ? { matches: r.matches } : {}),
  ...(r.join ? { join: r.join } : {}),
  where: r.where,
  targets: r.targets,
  changes: r.changes,
  exclude: r.exclude,
});

export const whereSet = (w: WhereRow) => w.businessLines.length + w.los.length + w.markets.length > 0 || !!w.region;
export const targetSet = (t: TargetRow) => !!t.customerId || t.shiptoIds.length > 0 || t.productIds.length > 0 || t.which !== "configured";

// --------------------------------------------------------------- matching --

const hit = (cell: string[], v: string) => cell.length === 0 || cell.includes(v);
const inTarget = (t: TargetRow, r: ConfigRow) =>
  (!t.customerId || t.customerId === r.customerId) && hit(t.shiptoIds, r.shiptoId) && hit(t.productIds, r.productId) && hit(t.assetIds ?? [], assetOf(r));
/** An Except row asks something — one left at "All" leaves nothing out. */
export const exceptSet = (t: TargetRow) => !!t.customerId || t.shiptoIds.length > 0 || t.productIds.length > 0 || (t.assetIds?.length ?? 0) > 0;

/** The IF as groups: AND inside a group, OR between groups. */
export const groupsOf = (d: RuleDef): Condition[][] => d.groups ?? [d.conditions ?? toConditions(d)];
/** A group asks about configurations — else it takes set-up prices only. */
const asksWhich = (g: Condition[]) => g.some((c) => c.field === "configurations" && c.values.length > 0);
/** A record meets a combination: every condition holds ("all"), or any
 *  one picked does ("any"). */
export const groupHits = (g: Condition[], r: ConfigRow, ents: EntityMap, match: "all" | "any" = "all") => {
  if (!(asksWhich(g) || r.configured)) return false;
  if (match === "all") return g.every((c) => conditionHits(c, r, ents));
  /* THE SOURCE ALWAYS HOLDS — the rule runs on one channel, so "any" is asked
     of the other conditions; else every record would match by its source. */
  const asked = g.filter((c) => c.field && c.field !== "source" && c.values.length);
  return asked.length === 0 || asked.some((c) => conditionHits(c, r, ents));
};
/* WHERE A CHANGE IS WRITTEN (Yash, 2026-11-20) — the hierarchy. A
   combination with a Ship-to, or a Product / Product category, writes to the
   ship-to configuration (customer configuration has no products); every
   other combination writes to the customer configuration, and only the
   ship-tos that inherit from the customer take it. Region, Market, LOS and
   the rest only narrow who is affected. */
export type Level = "customer" | "shipto";
const SHIPTO_LEVEL = new Set<CondField>(["shipto", "product", "category"]);
/* "All ship-tos" / "All products" narrow nothing — only a picked ship-to or product sends the change down. */
export const levelOf = (g: Condition[]): Level =>
  g.some((c) => c.field && SHIPTO_LEVEL.has(c.field) && c.values.length && !c.values.includes(ALL_VALUES)) ? "shipto" : "customer";

/** How a rule's combinations match and join. */
export const matchOf = (d: RuleDef, i: number) => d.matches?.[i] ?? "all";
export const joinOf = (d: RuleDef) => d.join ?? "or";
/** A group that asks nothing yet — no field picked. */
export const groupEmpty = (g: Condition[]) => !g.some((c) => c.field && c.values.length);
/** Two groups ask the same — same fields, same values, any order. */
export const sameGroup = (a: Condition[], b: Condition[]) => {
  const key = (g: Condition[]) =>
    g
      .filter((c) => c.field && c.values.length)
      .map((c) => `${c.field}=${[...c.values].sort().join("|")}`)
      .sort()
      .join("&");
  return key(a) !== "" && key(a) === key(b);
};
const whichHits = (w: Which, r: ConfigRow) => w === "both" || (w === "configured") === r.configured;

/** IF: the pricing source, and any one of the condition rows. */
export function whereMatches(def: Pick<RuleDef, "where" | "source">, r: ConfigRow, ents: EntityMap) {
  const f = factsOfRow(r, ents);
  if (f.source !== def.source) return false;
  return def.where.some(
    (w) => hit(w.businessLines, f.businessLine) && hit(w.los, f.los) && (!w.region || w.region === f.region) && hit(w.markets, f.market)
  );
}

/** The prices a rule reaches: IF, AND a customer line (with its
 *  configurations), EXCEPT what is left out. An exclusion left at "All"
 *  leaves nothing out. */
export function matchRows(def: RuleDef, rows: ConfigRow[], ents: EntityMap): ConfigRow[] {
  if (def.groups || def.conditions) {
    /* IF THIS: the source, then ANY group whose conditions ALL hold; set-up
       prices only unless the group asks about configurations. Except after,
       across every group. */
    /* IF: the combinations that ask something, joined AND (all) or OR (any),
       each matching ALL or ANY of its conditions; Exclude after. The pricing
       source is a condition now, not a filter of its own. */
    const exclude2 = def.exclude.filter(exceptSet);
    const all = groupsOf(def);
    const asked = all.map((g, i) => ({ g, i })).filter((x) => !groupEmpty(x.g));
    if (!asked.length) return [];
    const hit = (r: ConfigRow) => {
      const hits = asked.map((x) => groupHits(x.g, r, ents, matchOf(def, x.i)));
      return joinOf(def) === "and" ? hits.every(Boolean) : hits.some(Boolean);
    };
    return rows.filter((r) => sourceOf(r) === (def.source ?? "first") && hit(r) && !exclude2.some((t) => inTarget(t, r)));
  }
  const exclude = def.exclude.filter((t) => !!t.customerId || t.shiptoIds.length > 0 || t.productIds.length > 0);
  return rows.filter(
    (r) =>
      whereMatches(def, r, ents) &&
      (def.targets.length === 0 ? r.configured : def.targets.some((t) => inTarget(t, r) && whichHits(t.which, r))) &&
      !exclude.some((t) => inTarget(t, r))
  );
}

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** The row's price, $/gal. */
export const priceOf = effectivePrice;

const LIST_KEY = { fee: "fees", tax: "taxes", adder: "adders" } as const;

/* ------------------------------------------------------------- freight -- */

/** The freight sources a condition picks from. */
/** THE FREIGHT CONDITION — the freight itself, by name (Yash, 2026-12-07):
 *  Not configured, No freight, Contract, then each standard freight. */
export const freightCondValues = () => ["Not configured", "No freight", "Contract", ...standardFreightNames()];
export const NO_FREIGHT = "none";
/** A PRICE'S PLACE — its own market (and that market's hub), the ship-to's state and county. */
export const placeOfConfig = (r: ConfigRow, ents: EntityMap): Place => {
  const market = ents.get(r.market)?.name ?? "";
  const st = SHIPTOS.find((x) => x.id === r.shiptoId);
  return { shiptoId: r.shiptoId, customerId: r.customerId, hub: `${market || "Houston"} hub`, market, state: st ? stateOf(st) : "", county: factsOf(r, ents).county };
};
/** The freight a price's orders get first, and how it got there. */
export function rowFreight(r: ConfigRow, ents: EntityMap): { text: string; source: string; contract: boolean } {
  const place = placeOfConfig(r, ents);
  const all = matchesFor(place, null);
  const m = all[0] && matchForProduct(all[0], all, r.productId, place);
  if (!m) return isNoFreight(r.shiptoId) ? { text: "No freight", source: "No freight", contract: false } : { text: "Not configured", source: "Not configured", contract: false };
  return { text: m.freight.name, source: LEVEL_LABEL[shownLevel(m.level, m.freight)], contract: m.level === "contract" };
}
const freightName = (id: string) => (id === NO_FREIGHT ? "No freight" : (freightById(id)?.name ?? id));
/** Run a rule's freight change — the same pin the ship-to's own page writes. */
function writeFreight(def: RuleDef, rows: ConfigRow[]) {
  const c = def.changes.find((x) => changeReady(x) && assignsFreight(x));
  if (!c || !rows.length) return;
  const id = c.entityIds[0];
  assignFreight(uniq(rows.map((r) => r.shiptoId)), id === NO_FREIGHT ? null : id);
}

function applyChange(r: ConfigRow, c: ChangeRow): ConfigRow {
  const s = c.setting;
  if (!s || assignsFreight(c)) return r;
  if (s === "rateType") return { ...r, rateType: c.entityIds[0] };
  if (s === "market") return { ...r, market: c.entityIds[0] === NEAREST_ID ? (nearestMarketFor(r.shiptoId) ?? r.market) : c.entityIds[0] };
  if (s === "base") {
    const a = num(c.amount);
    if (c.action === "set") return { ...r, base: a };
    if (c.action === "adjustAmount") return { ...r, base: round4(r.base + a) };
    return { ...r, base: round4(r.base * (1 + a / 100)) };
  }
  if (s === "margin" && (c.action === "add" || c.action === "replace")) return c.action === "add" && r.margin ? r : { ...r, margin: c.entityIds[0] };
  if (s === "margin") return { ...r, margin: marginOf(c.action === "set" ? num(c.amount) : round4(marginValue(r.margin) + num(c.amount))) };
  if (s !== "adder" && c.action === "passThrough")
    return r.channel === "3pl" ? { ...r, passThrough: { ...NO_PASS, ...r.passThrough, [s]: { on: true, value: c.amount } } } : r;
  if (s === "freight") return r;
  /* PASSED THROUGH, a record takes no fees (or taxes) of ours. */
  if (s !== "adder" && passes(r, s)) return r;
  const key = LIST_KEY[s];
  const ids = r[key];
  if (c.action === "add") return { ...r, [key]: uniq([...ids, ...c.entityIds]) };
  if (c.action === "replace") return { ...r, [key]: [...c.entityIds] };
  return { ...r, [key]: ids.filter((id) => !c.entityIds.includes(id)) };
}

/** How one setting reads on a row. */
export function settingText(s: ChangeSetting, r: ConfigRow, ents: EntityMap): string {
  if (s === "freight") return r.configured && passes(r, s) ? passText(r.passThrough![s]) : rowFreight(r, ents).text;
  if (!r.configured) return "Not set";
  switch (s) {
    case "rateType":
      return ents.get(r.rateType)?.name ?? "—";
    case "market":
      return ents.get(r.market)?.name ?? "—";
    case "base":
      return money(r.base);
    case "margin":
      return isTemplate(r.margin) || isPercentMargin(r.margin) || !r.margin ? marginText(r.margin, ents) : money(marginValue(r.margin));
    default: {
      if (s !== "adder" && passes(r, s)) return passText(r.passThrough![s]);
      const v = readSetting(r, s, ents);
      /* THE TOTAL ONLY — which ones are in the row's breakdown. */
      return v.ids.length ? money(v.value) : "None";
    }
  }
}

export interface Preview {
  row: ConfigRow;
  outcome: "updated" | "unchanged" | "skipped";
  reason?: string;
  /** Each setting the rule changes, before → after. */
  lines: { label: string; before: string; after: string }[];
  /** The price on the row, before → after. */
  priceBefore: number | null;
  priceAfter: number | null;
  next: ConfigRow;
  /** Where it is written. */
  level: Level;
  /** An inherited (customer) or hub ship-to this write gives its own pricing. */
  override?: "customer" | "hub";
  /** Where the market it sets comes from. */
  via?: MarketFrom;
}

/** WHY AN AMOUNT CANNOT BE ADDED TO A MARGIN — said beside the record. */
const MARGIN_SKIP = { order: "Margin is an order-level template", template: "Margin is linked to a template", percent: "Margin is a percent", has: "Already has a margin" } as const;
export const isMarginSkip = (reason?: string) => (Object.values(MARGIN_SKIP) as string[]).includes(reason ?? "");

/** What one rule does to one price. */
export function previewRow(def: RuleDef, r: ConfigRow, ents: EntityMap, adjusted?: Set<string>, level: Level = "shipto"): Preview {
  const changes = def.changes.filter(changeReady);
  const price = r.configured ? priceOf(r, ents) : null;
  /* EVERY RECORD SAYS WHAT IT HOLDS FOR EACH SETTING THE RULE TOUCHES —
     old → new, the same when nothing changes (Yash, 2026-11-19), so a
     skipped record still names the entity. */
  const asIs = uniq(changes.map((c) => c.setting as ChangeSetting)).map((s) => ({ label: settingLabel(s), before: settingText(s, r, ents), after: settingText(s, r, ents) }));
  const base = { row: r, priceBefore: price, priceAfter: price, next: r, lines: asIs, level };
  if (!changes.length) return { ...base, outcome: "skipped", reason: "No change set" };
  /* FREIGHT IS THE SHIP-TO'S, not the price's: a contract keeps its lane,
     and a freight-only rule creates no price. */
  const fc = changes.find(assignsFreight);
  if (fc && r.configured && passes(r, "freight")) return { ...base, outcome: "unchanged", reason: "Pass-through is on" };
  if (fc && rowFreight(r, ents).contract) return { ...base, outcome: "skipped", reason: "Contract freight" };
  if (fc && changes.length === 1) {
    const after = freightName(fc.entityIds[0]);
    const lines = [{ label: settingLabel("freight"), before: settingText("freight", r, ents), after }];
    const already = fc.entityIds[0] === NO_FREIGHT ? isNoFreight(r.shiptoId) : rowFreight(r, ents).text === after;
    return already ? { ...base, outcome: "unchanged", reason: "Already on this freight", lines } : { ...base, outcome: "updated", lines };
  }
  const market = changes.find((c) => c.setting === "market");
  const toNearest = market?.entityIds[0] === NEAREST_ID;
  /* A CUSTOMER-LEVEL CHANGE reaches only the ship-tos that inherit it — for
     the market, a ship-to whose market Nearest market picked inherits too. */
  if (level === "customer" && r.configured && r.applied !== "customer" && !(market && isNearestRow(r)))
    return { ...base, outcome: "skipped", reason: r.applied === "hub" ? "Priced from a hub" : "Has its own ship-to pricing" };
  /* AN ADJUSTMENT LANDS ONCE — running the rule again does not add +2% on
     top of +2% where an earlier run already did it. */
  if (adjusted?.has(r.id) && changes.some((c) => c.action === "adjustAmount" || c.action === "adjustPercent"))
    return { ...base, outcome: "unchanged", reason: "Already adjusted by this rule" };
  /* CREATING A PRICE takes a rate type and a base price. */
  if (!r.configured) {
    const has = (s: ChangeSetting) => changes.some((c) => c.setting === s && (s !== "base" || c.action === "set"));
    if (!has("rateType") || !has("base")) return { ...base, outcome: "skipped", reason: "Needs a rate type and base price to create" };
  }
  /* AN AMOUNT IS ADDED TO A $/GAL MARGIN ONLY (PRI-265) — a % or a template
     keeps its own; one Not set takes the amount, up or down (Yash, 2026-12-29). */
  if (changes.some((c) => c.setting === "margin" && c.action === "adjustAmount") && r.configured) {
    const t = isTemplate(r.margin) ? ents.get(r.margin) : undefined;
    const reason = t ? (isOrderLevel(t) ? MARGIN_SKIP.order : MARGIN_SKIP.template) : isPercentMargin(r.margin) ? MARGIN_SKIP.percent : null;
    if (reason) return { ...base, outcome: "skipped", reason };
  }
  if (r.configured && r.margin && changes.some((c) => c.setting === "margin" && c.action === "add")) return { ...base, outcome: "skipped", reason: MARGIN_SKIP.has };
  let next: ConfigRow = { ...r, configured: true };
  for (const c of changes) next = applyChange(next, c);
  if (next.base < 0) return { ...base, outcome: "skipped", reason: "Base price would fall below zero" };
  const lines = uniq(changes.map((c) => c.setting as ChangeSetting)).map((s) => ({
    label: settingLabel(s),
    before: settingText(s, r, ents),
    after: s === "freight" && fc ? freightName(fc.entityIds[0]) : settingText(s, next, ents),
  }));
  const priceAfter = priceOf(next, ents);
  const via: MarketFrom | undefined = market ? (toNearest ? "nearest" : "rule") : undefined;
  if (market && toNearest) {
    const l = lines.find((x) => x.label === settingLabel("market"));
    if (l) l.after = `${l.after} (nearest market)`;
  }
  const same = lines.every((l) => l.before === l.after.replace(" (nearest market)", "")) && priceAfter === price && (!market || toNearest === isNearestRow(r));
  const passed = changes.some((c) => (c.setting === "fee" || c.setting === "tax") && c.action !== "passThrough" && passes(next, c.setting));
  if (same) return { ...base, outcome: "unchanged", reason: passed ? "Pass-through is on" : "Already at this price", lines };
  /* A CUSTOMER-LEVEL MARKET: Nearest market gives each ship-to its own
     market (Ship-to pricing, as the pricing sheet does); one market is the
     customer's, inherited. */
  if (market && level === "customer" && r.configured) {
    const applied = toNearest ? "shipto" : "customer";
    if (applied !== r.applied) {
      next = { ...next, applied };
      lines.push({ label: "Applied pricing", before: APPLIED[r.applied], after: APPLIED[applied] });
    }
  }
  /* A SHIP-TO WRITE IS AN ASSIGNMENT (PRD §6, 2026-11-16) — an inherited or
     hub ship-to gets its own pricing, and says so (Yash, 2026-11-20). */
  const override = level === "shipto" && r.configured && r.applied !== "shipto" ? r.applied : undefined;
  if (override) {
    next = { ...next, applied: "shipto" };
    lines.push({ label: "Applied pricing", before: APPLIED[r.applied], after: APPLIED.shipto });
  }
  return { ...base, next, outcome: "updated", lines, priceAfter, override, via };
}

/** The prices a rule's runs have already updated. */
export const adjustedBy = (r: { runs?: Run[] }) => new Set((r.runs ?? []).flatMap((x) => x.results.filter((y) => y.outcome === "updated").map((y) => y.rowId)));

/** ONE GROUP'S SHARE (Yash, 2026-11-19) — what it matches on its own, what
 *  it adds that no group above it has, and what it would update. */
export interface GroupImpact {
  matched: number;
  customers: number;
  shiptos: number;
  update: number;
  /** Matched here and in an earlier group — counted once overall. */
  shared: number;
  /** The same conditions as an earlier group (its number, 1-based). */
  sameAs: number | null;
  /** Every price it matches is already in other groups. */
  addsNothing: boolean;
  empty: boolean;
  /** Something is picked in it. */
  asked: boolean;
  /** Matched by this combination alone. */
  unique: number;
  /** Also matched by another — how many, with each other one (1-based). */
  repeated: number;
  repeatedWith: { with: number; n: number }[];
}

/** WHICH COMBINATIONS MATCHED A RECORD, as the records list reads it:
 *  "Combination 1", or "Combinations 1, 2" (Yash, 2026-11-19). */
export const comboLabel = (ks: number[]) => (ks.length === 1 ? `Combination ${ks[0]}` : `Combinations ${ks.join(", ")}`);

/** EACH COMBINATION ON ITS OWN — what it matches by itself, after Exclude.
 *  Cheap enough to run on every edit: it matches, it doesn't price. */
export function combinationsOf(def: RuleDef, rows: ConfigRow[], ents: EntityMap, willUpdate: Set<string> = new Set()) {
  const groups = groupsOf(def);
  const excl = def.exclude.filter(exceptSet);
  const pool = rows.filter((r) => !excl.some((t) => inTarget(t, r)));
  /* A combination with nothing picked matches nothing — no counts (Yash, 2026-11-19). */
  const sets = groups.map((g, i) => (groupEmpty(g) ? [] : pool.filter((r) => groupHits(g, r, ents, matchOf(def, i)))));
  /* SETS, NOT ARRAYS — at 50K+ records an includes() per record never ends. */
  const setIds = sets.map((st) => new Set(st.map((r) => r.id)));
  const groupImpacts: GroupImpact[] = groups.map((g, i) => {
    const mine = sets[i];
    const elsewhere = new Set(sets.filter((_, k) => k !== i).flatMap((s) => s.map((r) => r.id)));
    const earlier = new Set(sets.slice(0, i).flatMap((s) => s.map((r) => r.id)));
    const same = groups.slice(0, i).findIndex((h) => sameGroup(h, g));
    return {
      matched: mine.length,
      customers: uniq(mine.map((r) => r.customerId)).length,
      shiptos: uniq(mine.map((r) => r.shiptoId)).length,
      update: mine.filter((r) => willUpdate.has(r.id)).length,
      shared: mine.filter((r) => earlier.has(r.id)).length,
      sameAs: same >= 0 ? same + 1 : null,
      /* A copy is flagged as the copy (sameAs) — neither half also says "adds nothing". */
      addsNothing: joinOf(def) === "or" && !groupEmpty(g) && groups.length > 1 && mine.length > 0 && mine.every((r) => elsewhere.has(r.id)) && !groups.some((h, k) => k !== i && sameGroup(h, g)),
      empty: !groupEmpty(g) && mine.length === 0,
      asked: !groupEmpty(g),
      unique: mine.filter((r) => !elsewhere.has(r.id)).length,
      repeated: mine.filter((r) => elsewhere.has(r.id)).length,
      repeatedWith: setIds
        .map((st, k) => ({ with: k + 1, n: k === i ? 0 : mine.filter((r) => st.has(r.id)).length }))
        .filter((x) => x.n > 0),
    };
  });
  return { groups, sets, setIds, groupImpacts };
}

export function previewRule(def: RuleDef, rows: ConfigRow[], ents: EntityMap, adjusted?: Set<string>) {
  const matched = matchRows(def, rows, ents);
  /* A RECORD ANY SHIP-TO-LEVEL COMBINATION REACHES is written at the ship-to. */
  const atShipto = new Set(
    groupsOf(def)
      .map((g, i) => ({ g, i }))
      .filter((x) => !groupEmpty(x.g) && levelOf(x.g) === "shipto")
      .flatMap((x) => rows.filter((r) => groupHits(x.g, r, ents, matchOf(def, x.i))).map((r) => r.id))
  );
  const freight = def.changes.some((c) => changeReady(c) && assignsFreight(c));
  const list = matched.map((r) => previewRow(def, r, ents, adjusted, freight || atShipto.has(r.id) ? "shipto" : "customer"));
  const updated = list.filter((p) => p.outcome === "updated");
  const willUpdate = new Set(updated.map((p) => p.row.id));
  const kept = new Set(matched.map((r) => r.id));
  const { groups, sets, setIds, groupImpacts } = combinationsOf(def, rows, ents, willUpdate);
  const askedSets = setIds.filter((_, k) => !groupEmpty(groups[k]));
  /* EACH RECORD'S COMBINATIONS — and the outcomes split by them. */
  const combos: Record<string, number[]> = {};
  sets.forEach((st, k) => st.forEach((r) => (combos[r.id] = [...(combos[r.id] ?? []), k + 1])));
  const splitOf = (ids: string[]) => {
    const by = new Map<string, number>();
    ids.forEach((id) => {
      const l = comboLabel(combos[id] ?? []);
      by.set(l, (by.get(l) ?? 0) + 1);
    });
    return [...by].map(([label, n]) => ({ label, n })).sort((a, b) => a.label.localeCompare(b.label));
  };
  const inMany = askedSets.length > 1 ? matched.filter((r) => askedSets.filter((s) => s.has(r.id)).length > 1).length : 0;
  /* WHY NOT CHANGING, IN WORDS — and how many each. */
  const reasons = uniq(list.filter((p) => p.outcome !== "updated").map((p) => p.reason ?? "Not changing")).map((reason) => ({
    reason,
    n: list.filter((p) => p.outcome !== "updated" && (p.reason ?? "Not changing") === reason).length,
  }));
  void kept;
  const byCust = new Map<string, ConfigRow[]>();
  for (const r of matched) {
    const m = byCust.get(r.customerId);
    if (m) m.push(r);
    else byCust.set(r.customerId, [r]);
  }
  const custOfSet = sets.map((st) => new Set(st.map((r) => r.customerId)));
  return {
    groups: groupImpacts,
    combos,
    split: { update: splitOf(updated.map((p) => p.row.id)), skip: splitOf(list.filter((p) => p.outcome !== "updated").map((p) => p.row.id)) },
    inMany,
    reasons,
    /* THE HIERARCHY — each customer, its ship-tos, its prices matched and to update. */
    byCustomer: [...byCust].map(([customerId, mine]) => {
      return {
        customerId,
        shiptos: uniq(mine.map((r) => r.shiptoId)).length,
        matched: mine.length,
        update: mine.filter((r) => willUpdate.has(r.id)).length,
        /* WHICH GROUPS REACH THIS CUSTOMER (1-based) — the card says it beside the name. */
        groups: custOfSet.map((cs, k) => (cs.has(customerId) ? k + 1 : 0)).filter(Boolean),
      };
    }),
    list,
    matched: matched.length,
    updated,
    /* NOT CHANGING — skipped, and already at this price — with why. */
    skipped: list.filter((p) => p.outcome !== "updated"),
    /* WRITTEN TO CUSTOMER CONFIGURATION ONLY (Yash, 2026-11-20) — every
       record at customer level and no base price (base is per product). The
       screens then read customers, not ship-to × product records. */
    customerMode: list.length > 0 && list.every((p) => p.level === "customer") && !def.changes.some((c) => changeReady(c) && (c.setting === "base" || assignsFreight(c))),
    /* SHIP-TOS THIS RUN GIVES THEIR OWN PRICING — out of the ship-tos it updates. */
    overrides: {
      customer: uniq(updated.filter((p) => p.override === "customer").map((p) => p.row.shiptoId)).length,
      hub: uniq(updated.filter((p) => p.override === "hub").map((p) => p.row.shiptoId)).length,
    },
    customers: uniq(updated.map((p) => p.row.customerId)),
    shiptos: uniq(updated.map((p) => p.row.shiptoId)),
    products: uniq(updated.map((p) => p.row.productId)),
    /* SET-UP PRICES A SET, REPLACE OR REMOVE OVERWRITES — said with the review. */
    overwrites: updated.filter((p) => p.row.configured && def.changes.some((c) => changeReady(c) && (c.action === "set" || c.action === "replace" || c.action === "remove" || c.action === "passThrough"))).length,
  };
}

/* ONE PRICE IN THIRTY FAILS on a first try, for a reason a person can act on;
   a later run of the same rule mostly gets them through. */
const FAIL_REASONS = ["Rate type not posted at this market today", "Price locked by an open order", "Ship-to on credit hold"];
/* MOSTLY DONE (Yash, 2026-11-26) — one sample rule partly fails (Contractor
   margin, so Review failures can be shown); of the rules made in the
   prototype, about one in four. The rest finish clean. */
const FAILING_SEEDS = new Set(["rule-2"]);
const mayFail = (ruleId: string) => (ruleId.startsWith("rule-") && Number(ruleId.slice(5)) < 100 ? FAILING_SEEDS.has(ruleId) : hash(`rulefail${ruleId}`) < 0.25);
function failureOf(ruleId: string, runN: number, rowId: string) {
  if (!mayFail(ruleId)) return null;
  const h = hash(`fail${ruleId}${rowId}`);
  if (h > 0.035) return null;
  if (runN > 1 && hash(`retry${ruleId}${rowId}${runN}`) > 0.2) return null;
  return FAIL_REASONS[Math.floor(hash(`why${rowId.split("~")[0]}`) * FAIL_REASONS.length)];
}

// ----------------------------------------------------------------- store --

interface State {
  /** Which iteration of the create form the list opens (Yash, 2026-11-18). */
  version: 1 | 2;
  rules: Rule[];
  templates: Template[];
  /** What runs have set, by configuration row. */
  overlay: Record<string, ConfigRow>;
  /** Where a market a run set came from: Nearest market, or the rule's own. */
  via: Record<string, MarketFrom>;
  seeded: boolean;
}

let state: State = { version: 2, rules: [], templates: [], overlay: {}, via: {}, seeded: false };
export const setVersion = (version: 1 | 2) => set({ version });
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const withOverlay = (rows: ConfigRow[], overlay: Record<string, ConfigRow>) => rows.map((r) => overlay[r.id] ?? r);

let seq = 100;
const newId = (p: string) => `${p}-${++seq}`;

/** Run a rule now: the results are worked out at once, the progress plays out. */
function startRun(rule: Rule, rows: ConfigRow[], ents: EntityMap, at: number): { run: Run; overlay: Record<string, ConfigRow>; via: Record<string, MarketFrom> } {
  const n = rule.runs.length + 1;
  const p = previewRule(rule, withOverlay(rows, state.overlay), ents, adjustedBy(rule));
  const overlay: Record<string, ConfigRow> = {};
  const via: Record<string, MarketFrom> = {};
  const results: RunResult[] = p.list.map((x) => {
    if (x.outcome !== "updated") return { rowId: x.row.id, outcome: x.outcome, reason: x.reason, lines: x.lines };
    const why = failureOf(rule.id, n, x.row.id);
    if (why) return { rowId: x.row.id, outcome: "failed", reason: why, lines: x.lines.map((l) => ({ ...l, after: l.before })) };
    overlay[x.row.id] = x.next;
    if (x.via) via[x.row.id] = x.via;
    return { rowId: x.row.id, outcome: "updated", before: x.row, lines: x.lines, priceBefore: x.priceBefore, priceAfter: x.priceAfter };
  });
  writeFreight(rule, p.list.filter((x) => results.some((y) => y.rowId === x.row.id && y.outcome === "updated")).map((x) => x.row));
  return { run: { id: newId("run"), n, at, by: CURRENT_USER, status: "running", total: results.length, progress: 0, results }, overlay, via };
}

/* THE PROGRESS PLAYS OUT over a few seconds — an eighth of the prices a beat. */
const timers = new Map<string, number>();
/* A RUN TAKES TIME BY ITS SIZE (Yash, 2026-11-26) — about 80 records a
   second, never under 30 s, so the one-run-at-a-time hold can be tried on
   any rule; a beat a second. */
const beatsFor = (total: number) => Math.min(180, Math.max(30, Math.ceil(total / 80)));
function play(ruleId: string, runId: string, beat = 1000, beats?: number) {
  if (timers.has(runId)) return;
  const tick = () => {
    const rule = state.rules.find((r) => r.id === ruleId);
    const run = rule?.runs.find((x) => x.id === runId);
    if (!rule || !run) return void timers.delete(runId);
    const step = Math.max(1, Math.ceil(run.total / (beats ?? beatsFor(run.total))));
    const progress = Math.min(run.total, run.progress + step);
    const done = progress >= run.total;
    updateRun(ruleId, runId, { progress, status: done ? "done" : "running" });
    if (done) {
      timers.delete(runId);
      onRunDone?.(rule, { ...run, progress, status: "done" });
    } else timers.set(runId, window.setTimeout(tick, beat));
  };
  timers.set(runId, window.setTimeout(tick, beat));
}
let onRunDone: ((rule: Rule, run: Run) => void) | null = null;
/** The list's toast when a run finishes, wherever the reader is. */
export const setRunDoneHandler = (fn: typeof onRunDone) => {
  onRunDone = fn;
};

function updateRun(ruleId: string, runId: string, patch: Partial<Run>) {
  set({
    rules: state.rules.map((r) => (r.id === ruleId ? { ...r, runs: r.runs.map((x) => (x.id === runId ? { ...x, ...patch } : x)) } : r)),
  });
}

/** Create a rule. Today with no time set runs now; a later moment waits. */
export function createRule(def: RuleDef, at: number, timeSet: boolean, rows: ConfigRow[], ents: EntityMap): Rule {
  const rule: Rule = { ...def, id: newId("rule"), at, timeSet, createdBy: CURRENT_USER, createdAt: NOW, runs: [] };
  if (at > NOW) {
    rule.runs = [{ id: newId("run"), n: 1, at, by: CURRENT_USER, status: "scheduled", total: 0, progress: 0, results: [] }];
    set({ rules: [rule, ...state.rules] });
    return rule;
  }
  const { run, overlay, via } = startRun(rule, rows, ents, NOW);
  rule.runs = [run];
  set({ rules: [rule, ...state.rules], overlay: { ...state.overlay, ...overlay }, via: { ...state.via, ...via } });
  play(rule.id, run.id);
  return rule;
}

/** Run again: matches everything afresh — new ship-tos come in, failed prices
 *  are tried again, prices already right read unchanged. A scheduled run
 *  that has not happened runs now instead. */
export function runAgain(ruleId: string, rows: ConfigRow[], ents: EntityMap) {
  const rule = state.rules.find((r) => r.id === ruleId);
  if (!rule) return;
  const kept = rule.runs.filter((x) => x.status !== "scheduled");
  const { run, overlay, via } = startRun({ ...rule, runs: kept }, rows, ents, NOW);
  set({
    rules: state.rules.map((r) => (r.id === ruleId ? { ...r, runs: [...kept, run] } : r)),
    overlay: { ...state.overlay, ...overlay },
    via: { ...state.via, ...via },
  });
  play(ruleId, run.id);
}

/** An edit to a rule — it applies from the next run; past runs keep theirs. */
export function updateRule(id: string, patch: Partial<Rule>) {
  set({ rules: state.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
}

export function createTemplate(def: RuleDef): Template {
  const t: Template = { ...defOf(def), id: newId("tpl"), editedAt: NOW, editedBy: CURRENT_USER };
  set({ templates: [t, ...state.templates] });
  return t;
}
export function updateTemplate(id: string, def: RuleDef) {
  set({ templates: state.templates.map((t) => (t.id === id ? { ...t, ...defOf(def), editedAt: NOW, editedBy: CURRENT_USER } : t)) });
}

/* ONE RUN AT A TIME (Yash, 2026-11-26) — while a rule runs, no other rule
   runs and customer or ship-to configuration can't change; a preview can. */
export const runningRule = (rules: Rule[]) => rules.find((r) => lastRun(r)?.status === "running") ?? null;
export const lockMessage = (name: string) =>
  `Bulk rule “${name}” is currently being applied. Please wait for it to finish before making another change.`;
/** The rule running now, for screens outside bulk rules (customer and ship-to pricing). */
/** THE RUN ON THE LIST'S BANNER (Yash, 2026-11-26) — the customer and ship-to
    lists say what is running and how far it has got. Keyed by run, so a ✕
    holds for this run only. */
export function bulkRunAlert(rule: Rule | null): BannerAlert[] {
  const run = rule && lastRun(rule);
  if (!rule || !run || run.status !== "running") return [];
  return [
    {
      id: `bulk-${run.id}`,
      status: "caution",
      tag: "In progress",
      title: `Bulk rule “${rule.name}”`,
      detail: `· ${run.progress.toLocaleString()} of ${run.total.toLocaleString()} records updated`,
    },
  ];
}

export function useBulkLock(): Rule | null {
  const log = useChangeLog();
  if (!state.seeded) seed(withVolume(log.rows), log.entityMap);
  const s = React.useSyncExternalStore(subscribe, () => state);
  return runningRule(s.rules);
}

/* OVER 50K RECORDS, SUPPORT RUNS IT (Yash, 2026-11-26) — a run that size
   takes hours and holds every other change; the rule is kept as a draft. */
export const SUPPORT_LIMIT = 50_000;
/** The Impact card's warning over the limit, with the real count (Yash, 2026-11-26). */
export const supportTitle = (n: number) => `Large update: ${n.toLocaleString()} records`;
/* ONE SENTENCE (Yash, 2026-11-26) — the count is in the title. */
export const supportMessage = (_n: number) =>
  "This update is too large to apply at once. Bulk updates are limited to 50,000 records at a time. To continue, split this into smaller updates, or reach out to FleetPanda support for further assistance.";
/* NO CONTACT SUPPORT BUTTON (Yash, 2026-11-26) — the bar says what to do. */
export const SUPPORT_BAR = "Update exceeds the 50,000-record limit. Split it into smaller updates or contact FleetPanda Support.";

/** A rule kept without running — over the limit, it waits for Support. */
export function saveDraft(def: RuleDef, id: string | null): Rule {
  const was = id ? state.rules.find((r) => r.id === id) : null;
  if (was) {
    const next = { ...was, ...defOf(def), name: def.name.trim() };
    set({ rules: state.rules.map((r) => (r.id === was.id ? next : r)) });
    return next;
  }
  const rule: Rule = { ...defOf(def), name: def.name.trim(), id: newId("rule"), at: NOW, timeSet: false, createdBy: CURRENT_USER, createdAt: NOW, runs: [] };
  set({ rules: [rule, ...state.rules] });
  return rule;
}
/** Run a draft for the first time — now, or at a later moment. */
export function runDraft(ruleId: string, at: number, timeSet: boolean, rows: ConfigRow[], ents: EntityMap) {
  if (at > NOW) {
    /* AN EDITED RULE KEEPS ITS PAST RUNS; the scheduled one goes after them. */
    set({
      rules: state.rules.map((r) => {
        if (r.id !== ruleId) return r;
        const kept = r.runs.filter((x) => x.status !== "scheduled");
        return { ...r, at, timeSet, runs: [...kept, { id: newId("run"), n: kept.length + 1, at, by: CURRENT_USER, status: "scheduled" as const, total: 0, progress: 0, results: [] }] };
      }),
    });
    return;
  }
  updateRule(ruleId, { at: NOW, timeSet: false });
  runAgain(ruleId, rows, ents);
}

/* SAMPLE VOLUME, INVENTED AND FLAGGED (Yash, 2026-11-26) — 480 more
   customers in Central and West Texas, about 9,600 ship-tos and 96,000
   records, so "All customers · All ship-tos" changes more than 50K. Bulk rules only:
   the customer and ship-to screens keep the 12 sample customers. No propane,
   no Houston, Louisiana, Mobile or Beaumont — the seeded rules don't reach them. */
const VOL_A = ["Caprock", "Llano", "Brazos", "Pecos", "Big Spring", "Hill Country", "Comanche", "Lampasas", "Concho", "Edwards", "Balcones", "Colorado River", "San Saba", "Blanco", "Kerr", "Mesa", "Sandhills", "Guadalupe", "Burnet", "Pedernales", "Midway", "Red Bluff", "Stockton", "Wichita"];
const VOL_B = ["Hauling", "Aggregates", "Ag Supply", "Well Service", "Paving", "Ready Mix", "Transport", "Rental", "Farms", "Oilfield Services", "Construction", "Utilities", "Fleet", "Materials", "Drilling", "Logistics", "Energy", "Services", "Supply Co.", "Partners"];
const VOL_TOWNS: [string, "k-austin" | "k-midland"][] = [
  ["Austin", "k-austin"], ["Round Rock", "k-austin"], ["San Marcos", "k-austin"], ["Georgetown", "k-austin"], ["Kyle", "k-austin"], ["Bastrop", "k-austin"],
  ["Midland", "k-midland"], ["Odessa", "k-midland"], ["Andrews", "k-midland"], ["Big Spring", "k-midland"], ["Stanton", "k-midland"], ["Crane", "k-midland"],
];
const VOL_SITES = ["Yard", "Plant", "Pit", "Shop", "Terminal", "Site", "Depot", "Field Office"];
let volume: ConfigRow[] | null = null;
function volumeRows(): ConfigRow[] {
  if (volume) return volume;
  const products = PRODUCTS.filter((p) => p.id !== "lpg");
  const customers: Customer[] = [];
  const shiptos: ShipTo[] = [];
  const rows: ConfigRow[] = [];
  const share = {
    margins: ["0.15", "0.18"],
    fees: [["f-environmental-fee"], ["f-environmental-fee", "f-delivery-fee"]],
    taxes: ["t-federal-excise", "t-tx-state-excise"],
    rates: ["r-opis-rack-avg", "r-opis-rack-low", "r-opis-rack-high", "r-contract-rack"],
  };
  for (let i = 0; i < VOL_A.length * VOL_B.length; i++) {
    const id = `vol-${i + 1}`;
    customers.push({ id, name: `${VOL_A[i % VOL_A.length]} ${VOL_B[Math.floor(i / VOL_A.length)]}`, account: String(9880000 + i * 7), salesperson: { name: "George Leiato", email: "george.leiato@gulfstatesfuel.com", phone: "(318) 555-0142" } });
    const sites = 14 + Math.floor(hash(`vs${id}`) * 13);
    for (let k = 0; k < sites; k++) {
      const [town, market] = VOL_TOWNS[Math.floor(hash(`vt${id}${k}`) * VOL_TOWNS.length)];
      const sid = `${id}-${k + 1}`;
      shiptos.push({ id: sid, customerId: id, name: `${town} ${VOL_SITES[k % VOL_SITES.length]} ${k + 1}`, account: `${9880000 + i * 7}-${k + 1}`, address: `${100 + k * 17} Ranch Rd, ${town}, TX`, tz: "CT" });
      const n = 8 + Math.floor(hash(`vn${sid}`) * 5);
      const start = Math.floor(hash(`vp${sid}`) * products.length);
      const ap = hash(`va${sid}`);
      for (let j = 0; j < n; j++) {
        const p = products[(start + j * 3) % products.length];
        const rid = `${sid}~${p.id}`;
        const configured = hash(`vc${rid}`) < 0.95;
        rows.push({
          id: rid,
          customerId: id,
          shiptoId: sid,
          productId: p.id,
          rateType: configured ? share.rates[Math.floor(hash(`vr${rid}`) * 4)] : "",
          /* AN UNPRICED ROW KEEPS ITS MARKET — one without reads as Houston. */
          market,
          margin: configured ? share.margins[hash(`vm${sid}`) > 0.8 ? 1 : 0] : "",
          fees: configured ? share.fees[hash(`vf${rid}`) > 0.55 ? 1 : 0] : [],
          taxes: configured ? share.taxes : [],
          adders: [],
          discount: 0,
          applied: !configured ? "shipto" : ap > 0.9 ? "hub" : ap > 0.6 ? "shipto" : "customer",
          configured,
          base: 2.4 + Math.round(hash(`vb${rid}`) * 1100) / 1000,
        });
      }
    }
  }
  registerVolume(customers, shiptos);
  volume = rows;
  return rows;
}
const withVolume = (rows: ConfigRow[]) => [...rows, ...volumeRows()];

// ------------------------------------------------------------------ seed --

const ch = (setting: ChangeSetting, action: ChangeAction, value: string | string[]): ChangeRow => ({
  setting,
  action,
  entityIds: Array.isArray(value) ? value : [],
  amount: Array.isArray(value) ? "" : value,
});
const def = (p: Partial<RuleDef> & { name: string; changes: ChangeRow[] }): RuleDef => ({ ...blankDef(), ...p });
const cust = (...ids: string[]): TargetRow[] => ids.map((customerId) => ({ ...blankTarget(), customerId }));
const DIESEL = ["dct", "ddt", "dcb", "ddb", "ulsd"];

const TPL: RuleDef[] = [
  def({
    name: "Missing diesel base",
    where: [{ ...blankWhere(), region: "Upper Texas Coast", markets: ["Houston"] }],
    targets: [{ ...blankTarget(), productIds: DIESEL, which: "unconfigured" }],
    changes: [ch("rateType", "set", ["r-opis-rack-avg"]), ch("base", "set", "2.85"), ch("margin", "set", "0.15")],
  }),
  def({ name: "Contractor margin", targets: cust("onsite", "bayou"), changes: [ch("margin", "set", "0.22")] }),
  def({ name: "Propane delivery fee", targets: [{ ...blankTarget(), productIds: ["lpg"] }], changes: [ch("fee", "add", ["f-delivery-fee"])] }),
  def({ name: "Base increase 2%", changes: [ch("base", "adjustPercent", "2")] }),
];

const RULES: (RuleDef & { daysAgo: number; runs: number; future?: number; inProgress?: number })[] = [
  { ...TPL[0], name: "Houston missing diesel base", daysAgo: 6, runs: 1 },
  { ...TPL[1], name: "Contractor margin to $0.22", targets: cust("onsite", "bayou", "redriver"), daysAgo: 4, runs: 1 },
  { ...TPL[2], daysAgo: 0, runs: 0, future: 2 },
  {
    ...TPL[3],
    name: "Gulf base +2%",
    where: [{ ...blankWhere(), markets: ["Mobile", "Beaumont"] }],
    exclude: [{ ...blankTarget(), customerId: "coastal", productIds: ["u87"] }],
    daysAgo: 9,
    runs: 1,
  },
  {
    ...def({
      name: "Louisiana surcharge and margin",
      where: [{ ...blankWhere(), region: "Louisiana" }],
      changes: [ch("fee", "add", ["f-fuel-surcharge"]), ch("margin", "set", "0.19")],
    }),
    daysAgo: 2,
    runs: 1,
  },
  { ...def({ name: "Permian base +$0.03", targets: cust("permian", "mustang"), changes: [ch("base", "adjustAmount", "0.03")] }), daysAgo: 1, runs: 1 },
  /* NO RULE IN PROGRESS AT THE START (Yash, 2026-11-26) — one is made in the
     demo, under 50K records, to show the hold. */
];

function seed(rows: ConfigRow[], ents: EntityMap) {
  state = {
    ...state,
    seeded: true,
    templates: TPL.map((d, i) => ({ ...d, id: `tpl-${i + 1}`, editedAt: NOW - (i + 3) * DAY, editedBy: ["Yash J", "Deepika Jain", "Ankit Rao", "Yash J"][i] })),
  };
  const out: Rule[] = [];
  RULES.forEach((d, i) => {
    const { daysAgo, runs, future, inProgress, ...legacy } = d;
    /* SEEDS RUN AS THE SHEET READS THEM (Yash, 2026-11-26) — as one combination
       of conditions, so a run and its preview count the same records; the old
       form left 3PL ship-tos out of the run but not out of the preview. */
    const rest = { ...legacy, groups: [toConditions(legacy)], matches: ["all" as const], conditions: undefined };
    const at = future ? startOfDay(NOW + future * DAY) + 6 * 3_600_000 : inProgress ? NOW - 40 * 60_000 : NOW - daysAgo * DAY - 3 * 3_600_000;
    let rule: Rule = { ...rest, id: `rule-${i + 1}`, at, timeSet: !!future, createdBy: i % 2 ? "Deepika Jain" : "Yash J", createdAt: at - DAY, runs: [] };
    if (future) rule.runs = [{ id: `run-${i}-1`, n: 1, at, by: rule.createdBy, status: "scheduled", total: 0, progress: 0, results: [] }];
    for (let k = 0; k < runs; k++) {
      const { run, overlay } = startRun(rule, rows, ents, at + k * 2 * DAY);
      const going = inProgress && k === runs - 1;
      rule = { ...rule, runs: [...rule.runs, { ...run, by: rule.createdBy, status: going ? "running" : "done", progress: going ? Math.floor(run.total * inProgress) : run.total }] };
      state = { ...state, overlay: { ...state.overlay, ...overlay } };
      /* SLOW — a beat every 3 s, a hundredth of the prices each: minutes, not seconds. */
      if (going) play(rule.id, run.id, 3000, 100);
    }
    out.unshift(rule);
  });
  state = { ...state, rules: out.sort((a, b) => b.createdAt - a.createdAt) };
}
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Bulk rules and templates, with the configuration as runs have left it. */
export function useBulkRules() {
  const log = useChangeLog();
  if (!state.seeded) seed(withVolume(log.rows), log.entityMap);
  const s = React.useSyncExternalStore(subscribe, () => state);
  const rows = React.useMemo(() => withOverlay(withVolume(log.rows), s.overlay), [log.rows, s.overlay]);
  const tplRows = React.useMemo(() => withOverlay(log.tplRows, s.overlay), [log.tplRows, s.overlay]);
  /** The records a rule of this pricing source reaches. */
  const rowsOf = React.useCallback((src: Source | undefined) => (src === "3pl" ? tplRows : rows), [rows, tplRows]);
  return { version: s.version, rules: s.rules, templates: s.templates, rows, tplRows, rowsOf, entityMap: log.entityMap, entities: log.entities };
}

// ------------------------------------------------------------------ reads --

export const lastRun = (r: Rule) => r.runs[r.runs.length - 1] ?? null;
export const countOf = (run: Run, o: RunResult["outcome"]) => run.results.filter((x) => x.outcome === o).length;

/** "Scheduled" · "In progress" · "Done" · "Partly failed". */
export function ruleStatus(r: Rule): "Draft" | "Scheduled" | "In progress" | "Done" | "Partly failed" {
  const run = lastRun(r);
  /* A RULE THAT NEVER RAN — kept as a draft (Yash, 2026-11-26). */
  if (!run) return "Draft";
  if (run.status === "scheduled") return "Scheduled";
  /* IN PROGRESS, NOT RUNNING (Yash, 2026-11-20) — a run takes time. */
  if (run.status === "running") return "In progress";
  return countOf(run, "failed") ? "Partly failed" : "Done";
}

/** One change as it reads: "Margin $0.2200", "Base price +2%". */
export function changeText(c: ChangeRow, ents: EntityMap) {
  if (!c.setting || !changeReady(c)) return "";
  const v = changeValue(c, ents);
  /* A LIST CHANGE LEADS WITH ITS VERB — "Add Delivery Fee", "Fees: replace
     with …" — a value change with its setting: "Margin $0.2200". */
  if (c.action === "add" || c.action === "remove") return v.charAt(0).toUpperCase() + v.slice(1);
  if (c.action === "replace" || c.action === "passThrough") return `${settingLabel(c.setting)}: ${v}`;
  return `${settingLabel(c.setting)} ${v}`;
}

/** A change's value, without its setting's name. */
export function changeValue(c: ChangeRow, ents: EntityMap) {
  const names = c.entityIds.map((id) => (id === NEAREST_ID ? NEAREST_MARKET : (ents.get(id)?.name ?? id)));
  const list = names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
  const a = num(c.amount);
  switch (c.action) {
    case "set":
      return c.setting === "freight" ? freightName(c.entityIds[0]) : c.setting === "rateType" || c.setting === "market" ? list : money(a);
    case "adjustAmount":
      return `${a >= 0 ? "+" : "−"}${money(Math.abs(a))}`;
    case "adjustPercent":
      return `${a >= 0 ? "+" : ""}${a}%`;
    case "add":
      return `add ${list}`;
    case "replace":
      return `replace with ${list}`;
    case "remove":
      return `remove ${list}`;
    case "passThrough":
      return passText({ on: true, value: c.amount });
  }
}

/** What a definition changes: the settings, and the values. */
export function changesText(d: RuleDef, ents: EntityMap) {
  const ready = d.changes.filter(changeReady);
  const first = ready[0];
  return {
    settings: ready.length ? uniq(ready.map((c) => settingLabel(c.setting as ChangeSetting))).join(" · ") : "—",
    values: !first ? "—" : ready.length === 1 ? changeText(first, ents) : `${changeText(first, ents)} +${ready.length - 1}`,
    all: ready.map((c) => changeText(c, ents)).join(" · ") || "—",
  };
}

/** The IF rows, in a few words: "Fuel · Tank Wagon · Louisiana". */
export function whereText(d: RuleDef) {
  const rows = d.where.filter(whereSet);
  if (!rows.length) return "Any record";
  const one = (w: WhereRow) => [...w.businessLines, ...w.los, ...(w.region ? [w.region] : []), ...w.markets].join(" · ");
  return rows.length === 1 ? one(rows[0]) : `${one(rows[0])} +${rows.length - 1} more`;
}

/** WHERE A RULE APPLIES, IN FULL (Yash, 2026-11-19) — every value of every
 *  condition, the pricing source included, as far as the cell has room; each
 *  combination's conditions joined by "·" (all) or "or" (any), combinations
 *  by AND / OR. */
export function scopeText(d: RuleDef) {
  const name = (c: Condition, v: string) =>
    c.field === "customer"
      ? customerOf(v).name
      : c.field === "shipto"
        ? shiptoOf(v).name
        : c.field === "product"
          ? productOf(v).name
          : c.field === "configurations"
            ? whichLabel(v as Which)
            : v;
  const groups = groupsOf(d)
    .map((g, i) => {
      const set = g.filter((c) => c.field && c.values.length && !c.values.includes(ALL_VALUES));
      return set.map((c) => c.values.map((v) => name(c, v)).join(", ")).join(matchOf(d, i) === "any" ? " or " : " · ");
    })
    .filter(Boolean);
  if (!groups.length) return "All records";
  return groups.length === 1 ? groups[0] : groups.map((g) => `(${g})`).join(` ${joinOf(d).toUpperCase()} `);
}

export const shiptoName = (id: string) => shiptoOf(id).name;

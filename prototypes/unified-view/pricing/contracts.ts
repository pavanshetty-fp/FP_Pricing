import * as React from "react";
import { DAY, ENTITIES, NOW, isTemplate, marginRate, marginSaid, marginText, templateRateOf, type MarginBasis } from "./changeLog";
import { logSnapshot } from "./changeLogStore";
import { COUNTIES } from "./taxes";
import { CURRENT_USER, CUSTOMERS, customerOf, shiptoOf, shiptosOfCustomer, stateOf } from "./seed";

/*
  CONTRACTS (Yash, 2026-12-21) — a customer's agreement to buy a number of
  gallons of some products at an agreed price between two dates. Built from
  `Contract Management PRD.md` and the Lovable mock (pricing-contracts):
  every field, page and act it has.

  ONE CONTRACT AT A TIME (Yash, 2026-12-21) — contracts that cover the same
  order never draw at once: the first in line is used until its gallons run
  out, then the next takes over. A delivery that crosses the line is split
  across the two. The line's order is the matching selection rule, else the
  default contract priority. Only when nothing is next in line does the
  contract's overage rule decide: block the order, or deliver the excess at
  the agreed overage price or at the standard price — Pricing configuration's
  (back 2026-12-24, confirmed by the PM).

  THE USAGE LEDGER IS THE AUDIT (Yash, 2026-12-21) — every gallon a contract
  gives up is one ledger entry (delivered, reserved by an open order, or
  overage), with the balance left after it and the invoice it was billed on,
  so a contract reconciles line by line against its orders and invoices.

  A DELIVERY KEEPS ITS PRICE — an applied amendment takes effect from its
  date; entries before it keep the price they were drawn at.
*/

// -------------------------------------------------------------------- terms --

export type OverageRule = "block" | "set" | "standard";
export const OVERAGE_LABEL: Record<OverageRule, string> = {
  block: "Block the order",
  set: "Allow at overage price",
  standard: "Allow at standard price",
};

export type ContractKind = "new" | "renewal" | "volume";
export const KIND_LABEL: Record<ContractKind, string> = { new: "New", renewal: "Renewal", volume: "Additional volume" };

export type AppliesTo = "customer" | "shiptos" | "assets";
export const APPLIES_LABEL: Record<AppliesTo, string> = { customer: "All ship-tos", shiptos: "Specific ship-tos", assets: "Specific assets" };

/**
 * TWO BASES (Yash, 2026-12-22 — Fixed and Cost-plus dropped). Firm locks the
 * contract price for the term. Index-linked prices each delivery from that
 * day's OPIS benchmark plus the index adjustment — no recorded reference
 * rate or date, the day's index is used.
 */
export type PriceBasis = "firm" | "index";
export const BASIS_LABEL: Record<PriceBasis, string> = { firm: "Firm · locked for the term", index: "Index-linked" };

/** The daily OPIS benchmarks an index-linked price can follow. */
export const BENCHMARKS = ["OPIS Low", "OPIS Medium", "OPIS Average", "OPIS High", "OPIS Branded"];

/** Index-linked only: the day's index alone, or the higher / lower of it and the contract price. */
export type Comparison = "none" | "higher" | "lower";
export const COMPARISONS: Comparison[] = ["none", "higher", "lower"];
export const comparisonLabel = (k: Comparison, benchmark: string) =>
  k === "none" ? "No comparison" : `${k === "higher" ? "Higher" : "Lower"} of contract and ${benchmark || "index"}`;

/**
 * PRICING ARTIFACTS (Yash, 2026-12-22) — fees, tax, adders and freight from
 * Pricing setup (a margin is typed or a template, and kept beside them), each its own field, each with a custom value
 * typed in its list; charged on top of the fuel price. Kept as picked: name
 * and $/gal as they stood. Split terms give each product its own margin; the
 * rest stay shared.
 */
export type ArtifactKind = "margin" | "fee" | "tax" | "adder" | "freight";
export const ARTIFACT_KINDS: ArtifactKind[] = ["fee", "tax", "adder", "freight"];
/** Pricing setup's own names for them. */
export const ARTIFACT_KIND_LABEL: Record<ArtifactKind, string> = { margin: "Margin", fee: "Fees", tax: "Tax", adder: "Adders", freight: "Freight" };
export interface PriceArtifact {
  id: string;
  kind: ArtifactKind;
  name: string;
  /** $/gal; null — freight, priced by its program on each order. */
  value: number | null;
  /** A margin as Pricing keeps it: typed ("0.18", "5%") or a template ("m-…"). */
  margin?: string;
  /** A value typed in, not one from Pricing setup. */
  custom?: boolean;
}
export const customArtifact = (kind: ArtifactKind, value: number): PriceArtifact => ({ id: `custom-${kind}`, kind, name: `Custom ${ARTIFACT_KIND_LABEL[kind].toLowerCase()}`, value, custom: true });
/** A contract's margin: typed or a template (PRI-265, 2026-12-29); a % is of
 *  the contract price, so it is read against it. */
export const contractMargin = (margin: string): PriceArtifact => ({ id: "margin", kind: "margin", name: "Margin", value: 0, margin });
/** The artifacts in $/gal on a fuel price. */
export const artifactsPerGal = (a: PriceArtifact[] | undefined, on: MarginBasis) =>
  (a ?? []).reduce((n, x) => n + (x.margin !== undefined ? (marginRate(x.margin, on) ?? 0) : (x.value ?? 0)), 0);
/** An artifact's value, as the record and its history print it. */
export const artifactValue = (a: PriceArtifact) =>
  a.margin !== undefined ? (isTemplate(a.margin) ? `${marginText(a.margin)} · ${templateRateOf(a.margin)}` : marginSaid(a.margin)) : a.value === null ? "By program" : `${money4(a.value)}/gal`;
export const artifactText = (a: PriceArtifact) => (a.margin !== undefined ? `${a.name} · ${artifactValue(a)}` : a.value === null ? `${a.name} · by program` : `${a.name} · ${money4(a.value)}`);

/** The mock's three (Yash, 2026-12-21): paid up front, paid as each delivery is invoiced, or budget billing — a down-payment and equal installments. */
export type PaymentType = "prepaid" | "deferred" | "budget";
export const PAYMENT_LABEL: Record<PaymentType, string> = { prepaid: "Prepaid", deferred: "Deferred", budget: "Budget billing" };

export type Priority = "ending" | "oldest" | "smallest" | "largest" | "lowest";
export const PRIORITY_LABEL: Record<Priority, string> = {
  ending: "Ending soonest",
  oldest: "Oldest first",
  smallest: "Smallest balance",
  largest: "Largest balance",
  lowest: "Lowest price",
};

export type Fulfillment = "own" | "carrier";
export const FULFILLMENT_LABEL: Record<Fulfillment, string> = { own: "Own driver", carrier: "Common carrier" };

export const REVIEWER_ROLES = ["Pricing manager", "Finance", "Sales manager"];
export const WINDOWS = ["06:00 – 10:00", "10:00 – 14:00", "14:00 – 18:00", "Any time"];
export const DOC_KINDS = ["Signed contract", "Amendment", "Renewal", "Other"] as const;

export interface ProductTerm {
  productId: string;
  /** Firm: the contract price. Index-linked: the contract price the index is compared with. */
  price: number;
  gallons: number;
  /** Gallons delivered before the contract came into FleetPanda. */
  opening?: number;
  /** Index-linked: the product's own adjustment on the benchmark. */
  adjustment?: number;
  /** The product's own margin — split terms price it per product. */
  artifacts?: PriceArtifact[];
}

/** What an update can change. */
export interface Terms {
  price: number;
  gallons: number;
  start: number;
  end: number;
  overage: OverageRule;
  overagePrice: number;
  alertAt: number;
  /** 0 = no monthly limit. */
  monthlyLimit: number;
  rollover: boolean;
  basis: PriceBasis;
  /** Index-linked: the daily OPIS benchmark. */
  benchmark: string;
  /** Index-linked: $/gal on the benchmark — usually a deduction. */
  adjustment: number;
  comparison: Comparison;
  /** Charged on top of the fuel price (shared terms; split terms carry their own). */
  artifacts: PriceArtifact[];
  /** Gallons delivered before the contract came into FleetPanda (shared pool). */
  opening: number;
  /** Product-specific rates and allocations. */
  split: boolean;
  productTerms: ProductTerm[];
  appliesTo: AppliesTo;
  shiptoIds: string[];
  assetIds: string[];
  /** "" = all markets / all counties. */
  market: string;
  county: string;
}
export type TermKey = keyof Terms;

export interface ContractUpdate {
  id: string;
  type: "amend" | "terminate";
  effective: number;
  reason: string;
  terms: Partial<Terms>;
  proposedAt: number;
  proposedBy: string;
  status: "pending" | "applied" | "withdrawn";
  /** The update process in force when it was proposed. */
  needsReview: boolean;
  reviewRole: string;
  needsAck: boolean;
  reviewedAt?: number;
  reviewedBy?: string;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
  doneAt?: number;
  doneBy?: string;
  before?: Partial<Terms>;
  version?: number;
}

export interface Payment {
  id: string;
  at: number;
  amount: number;
  reference: string;
  by: string;
}

export interface ContractDoc {
  id: string;
  name: string;
  kind: (typeof DOC_KINDS)[number];
  at: number;
  by: string;
}

export interface Contract extends Terms {
  id: string;
  code: string;
  customerId: string;
  productIds: string[];
  kind: ContractKind;
  followsId: string | null;
  payment: { type: PaymentType; down: number; installments: number; firstDue: number | null };
  commitment: { at: number | null; contact: string; recorded: boolean };
  owner: string;
  notes: string;
  version: number;
  createdAt: number;
  createdBy: string;
  terminatedAt: number | null;
  updates: ContractUpdate[];
  payments: Payment[];
  documents: ContractDoc[];
  audit: { at: number; by: string; change: string }[];
}

// ------------------------------------------------------------------- assets --

export interface Asset {
  id: string;
  customerId: string;
  shiptoId: string;
  equipment: string;
  status: "Active" | "Inactive";
}
const EQUIPMENT = ["Bulk tank · 10,000 gal", "Skid tank · 1,000 gal", "Frac tank · 21,000 gal", "Generator · 500 gal"];

// ------------------------------------------------------------------- orders --

/** One order line that draws on contracts. */
export interface OrderLine {
  id: string;
  orderId: string;
  at: number;
  customerId: string;
  shiptoId: string;
  assetId: string | null;
  productId: string;
  gallons: number;
  status: "delivered" | "open";
  fulfillment: Fulfillment;
  /** The driver, or the common carrier. */
  carrier: string;
  /** Delivered only. */
  bol: string | null;
  pulled: number | null;
  window: string;
  /** CREDIT HOLD keeps the order's gallons (the PM, 2026-12-24) — it stays reserved. */
  creditHold?: boolean;
  /** RELEASED BY HAND — a blocked order let through, with who and why. */
  release?: { note: string; by: string; at: number };
}

export type EntryKind = "delivered" | "reserved" | "overage";
export const ENTRY_LABEL: Record<EntryKind, string> = { delivered: "Delivered", reserved: "Reserved", overage: "Overage" };

export interface LedgerEntry {
  id: string;
  contractId: string;
  line: OrderLine;
  kind: EntryKind;
  gallons: number;
  price: number;
  /** Gallons left in the pool it drew on (the contract, or its product's share). */
  balance: number;
  from: string | null;
  to: string | null;
  overagePrice?: "set" | "standard";
}

export type BlockReason = "exhausted" | "monthly" | "index" | "standard";
export const BLOCK_LABEL: Record<BlockReason, string> = { exhausted: "Allocation exhausted", monthly: "Monthly limit reached", index: "Index price missing", standard: "No standard price" };

export interface Blocked {
  line: OrderLine;
  contractId: string;
  reason: BlockReason;
  /** Gallons the contracts could still give. */
  available: number;
}

export interface Invoice {
  id: string;
  lineId: string;
  at: number;
  gallons: number;
  amount: number;
}
export type Recon = "matched" | "gallons" | "amount" | "none";
export const RECON_LABEL: Record<Recon, string> = { matched: "Matched", gallons: "Gallons differ", amount: "Amount differs", none: "Not invoiced" };
export const RECON_KIND = { matched: "success", gallons: "critical", amount: "critical", none: "neutral" } as const;

// ------------------------------------------------------------------- status --

export type ContractStatus = "upcoming" | "queued" | "active" | "exhausted" | "expired" | "terminated";
export const STATUS_LABEL: Record<ContractStatus, string> = {
  upcoming: "Upcoming",
  queued: "Next in line",
  active: "Active",
  exhausted: "Exhausted",
  expired: "Expired",
  terminated: "Terminated",
};
export const STATUS_ORDER: ContractStatus[] = ["upcoming", "queued", "active", "exhausted", "expired", "terminated"];
export const STATUS_KIND = {
  upcoming: "info",
  queued: "info",
  active: "success",
  exhausted: "critical",
  expired: "neutral",
  terminated: "neutral",
} as const;

export interface PoolUse {
  allocated: number;
  delivered: number;
  reserved: number;
  available: number;
}

export interface Usage {
  delivered: number;
  reserved: number;
  overage: number;
  remaining: number;
  available: number;
  used: number;
  status: ContractStatus;
  nextId: string | null;
  blocked: number;
  /** Per product — its own share when split, the shared pool otherwise. */
  byProduct: Map<string, PoolUse>;
  byFulfillment: Record<Fulfillment, { delivered: number; pulled: number; reserved: number }>;
  /** Gallons drawn this calendar month, for a monthly limit. */
  thisMonth: number;
}

// ---------------------------------------------------------- selection rules --

export type Dim = "customer" | "shipto" | "product" | "market" | "county" | "gallons";
export const DIM_LABEL: Record<Dim, string> = { customer: "Customer", shipto: "Ship-to", product: "Product", market: "Market", county: "County", gallons: "Gallons" };
export type Op = "is" | "isNot" | "atLeast" | "atMost";
export const OP_LABEL: Record<Op, string> = { is: "is", isNot: "is not", atLeast: "at least", atMost: "at most" };
export const opsOf = (d: Dim): Op[] => (d === "gallons" ? ["atLeast", "atMost"] : ["is", "isNot"]);

export interface Cond {
  dim: Dim;
  op: Op;
  /** An id for customer, ship-to and product; a name for market and county; a number for gallons. */
  value: string;
}

export interface SelectionRule {
  id: string;
  name: string;
  priority: number;
  match: "all" | "any";
  conds: Cond[];
  rank: Priority;
  /** Drawn first, in this order. */
  preferred: string[];
  createdAt: number;
  createdBy: string;
  audit: { at: number; by: string; change: string }[];
}

export interface Process {
  requireReason: boolean;
  requireReview: boolean;
  reviewerRole: string;
  requireAck: boolean;
}

// ------------------------------------------------------------------ helpers --

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}
const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const endOf = (iso: string) => day(iso) + DAY - 1;
const ym = (t: number) => {
  const d = new Date(t);
  return d.getFullYear() * 12 + d.getMonth();
};

export const MARKETS = ["Houston", "Beaumont", "Lake Charles", "Baton Rouge", "Shreveport"];
/** A ship-to's market and county — where its rack and its county tax are. */
export function placeOf(shiptoId: string) {
  const st = shiptoOf(shiptoId);
  const state = stateOf(st);
  const counties = COUNTIES[state] ?? COUNTIES.TX;
  const markets = state === "LA" ? ["Lake Charles", "Baton Rouge", "Shreveport"] : state === "TX" ? ["Houston", "Beaumont"] : MARKETS;
  return { market: markets[Math.floor(hash(`m${shiptoId}`) * markets.length)], county: counties[Math.floor(hash(`c${shiptoId}`) * counties.length)] };
}
export const ALL_COUNTIES = [...new Set(Object.values(COUNTIES).flat())].sort();


export const covers = (c: Contract, l: Pick<OrderLine, "customerId" | "shiptoId" | "productId" | "assetId">) => {
  if (c.customerId !== l.customerId || !c.productIds.includes(l.productId)) return false;
  if (c.appliesTo === "shiptos" && !c.shiptoIds.includes(l.shiptoId)) return false;
  if (c.appliesTo === "assets" && !(l.assetId && c.assetIds.includes(l.assetId))) return false;
  if (c.market || c.county) {
    const p = placeOf(l.shiptoId);
    if (c.market && p.market !== c.market) return false;
    if (c.county && p.county !== c.county) return false;
  }
  return true;
};

export const isLive = (c: Contract, t: number) => c.start <= t && t <= c.end && (c.terminatedAt === null || t < c.terminatedAt);

/** The terms in force at a time — an applied amendment counts from its date. */
export function termsAt(c: Contract, t: number): Pick<Terms, "price" | "productTerms" | "adjustment"> {
  let price = c.price;
  let productTerms = c.productTerms;
  let adjustment = c.adjustment;
  const applied = c.updates.filter((u) => u.status === "applied" && u.type === "amend").sort((a, b) => b.effective - a.effective);
  for (const u of applied) {
    if (t >= u.effective) break;
    if (u.before?.price !== undefined) price = u.before.price;
    if (u.before?.productTerms !== undefined) productTerms = u.before.productTerms;
    if (u.before?.adjustment !== undefined) adjustment = u.before.adjustment;
  }
  return { price, productTerms, adjustment };
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const BENCH_SPREAD: Record<string, number> = { "OPIS Low": -0.045, "OPIS Medium": 0, "OPIS Average": 0.006, "OPIS High": 0.048, "OPIS Branded": 0.092 };
/** SAMPLE GAP — a benchmark the feed stopped posting; the rest are up to date. */
const LAST_POSTED: Record<string, number> = { "OPIS Average:def": NOW - 9 * DAY };
export const lastPosted = (benchmark: string, productId: string) => LAST_POSTED[`${benchmark}:${productId}`] ?? null;
/** Days since a contract's index was last posted for a product; 0 — up to date, or a firm price. */
export function indexAge(c: Pick<Contract, "basis" | "benchmark">, productId: string) {
  const at = c.basis === "index" ? lastPosted(c.benchmark, productId) : null;
  return at === null ? 0 : Math.floor((NOW - at) / DAY);
}
/** The benchmark as posted for a day, or the last one before it — a stand-in for the OPIS feed. */
export function benchmarkRate(benchmark: string, productId: string, t: number) {
  const d = Math.floor(Math.min(t, lastPosted(benchmark, productId) ?? t) / DAY);
  const base = 2.42 + hash(`p${productId}`) * 0.6;
  return round4(base + Math.sin(d / 9) * 0.05 + (hash(`${productId}${d}`) - 0.5) * 0.02 + (BENCH_SPREAD[benchmark] ?? 0));
}
/**
 * THE FUEL PRICE FOR A DELIVERY — firm: the contract price; index-linked: the
 * day's benchmark plus the adjustment, or the higher / lower of that and the
 * contract price. Pricing artifacts go on top of it.
 */
export function priceFor(c: Contract, productId: string, t: number) {
  const x = termsAt(c, t);
  const pt = c.split ? x.productTerms.find((p) => p.productId === productId) : undefined;
  const price = pt?.price ?? x.price;
  if (c.basis === "firm") return price;
  const idx = round4(benchmarkRate(c.benchmark, productId, t) + (pt ? (pt.adjustment ?? 0) : x.adjustment));
  return c.comparison === "higher" ? Math.max(price, idx) : c.comparison === "lower" ? Math.min(price, idx) : idx;
}
/** THE STANDARD PRICE — what Pricing configuration charges for the fuel; null when it has none. */
export function standardPrice(l: Pick<OrderLine, "shiptoId" | "productId">): number | null {
  const r = logSnapshot().rows.find((x) => x.shiptoId === l.shiptoId && x.productId === l.productId);
  return r?.configured && r.rateType ? r.base : null;
}
/** The pricing artifacts for a product. */
export const artifactsOf = (c: Pick<Terms, "split" | "productTerms" | "artifacts">, productId: string) =>
  c.split ? [...(c.productTerms.find((p) => p.productId === productId)?.artifacts ?? []), ...c.artifacts.filter((a) => a.kind !== "margin")] : c.artifacts;

/** Contracts that sit in one line — same customer, products and reach. */
export const sameLine = (a: Contract, b: Contract) =>
  a.customerId === b.customerId &&
  [...a.productIds].sort().join() === [...b.productIds].sort().join() &&
  a.appliesTo === b.appliesTo &&
  [...a.shiptoIds].sort().join() === [...b.shiptoIds].sort().join() &&
  [...a.assetIds].sort().join() === [...b.assetIds].sort().join() &&
  a.market === b.market &&
  a.county === b.county;

function rankBy(p: Priority, left: (c: Contract) => number) {
  return (a: Contract, b: Contract) => {
    const k =
      p === "ending" ? a.end - b.end : p === "oldest" ? a.start - b.start : p === "smallest" ? left(a) - left(b) : p === "largest" ? left(b) - left(a) : a.price - b.price;
    return k || a.createdAt - b.createdAt;
  };
}

type LineLike = Pick<OrderLine, "customerId" | "shiptoId" | "productId" | "gallons" | "assetId">;
export function condMatches(cond: Cond, l: LineLike) {
  const p = placeOf(l.shiptoId);
  const v =
    cond.dim === "customer" ? l.customerId : cond.dim === "shipto" ? l.shiptoId : cond.dim === "product" ? l.productId : cond.dim === "market" ? p.market : cond.dim === "county" ? p.county : "";
  if (cond.dim === "gallons") {
    const n = Number(cond.value);
    return cond.op === "atLeast" ? l.gallons >= n : l.gallons <= n;
  }
  return cond.op === "is" ? v === cond.value : v !== cond.value;
}
/** The ship-tos a contract reaches — through its assets too, inside its market and county. */
export function reachOf(c: Contract): string[] {
  const ids = (c.appliesTo === "shiptos" ? c.shiptoIds : c.appliesTo === "assets" ? c.assetIds.map((a) => state.assets.find((x) => x.id === a)?.shiptoId ?? "").filter(Boolean) : shiptosOfCustomer(c.customerId).map((x) => x.id)).filter(
    (id) => (!c.market || placeOf(id).market === c.market) && (!c.county || placeOf(id).county === c.county)
  );
  return [...new Set(ids)];
}
/**
 * CAN A CONTRACT SERVE A RULE'S ORDERS? — what a rule may prefer (Yash,
 * 2026-12-22): a rule for OnSite offers OnSite's contracts only. Conditions
 * still without a value, and gallons, rule nothing out.
 */
export function contractFits(c: Contract, conds: Cond[], match: SelectionRule["match"]) {
  const reach = reachOf(c);
  const fits = (k: Cond) => {
    if (k.dim === "gallons") return true;
    const vals = k.dim === "customer" ? [c.customerId] : k.dim === "product" ? c.productIds : k.dim === "shipto" ? reach : reach.map((id) => placeOf(id)[k.dim as "market" | "county"]);
    return k.op === "is" ? vals.includes(k.value) : vals.some((v) => v !== k.value);
  };
  const set = conds.filter((k) => k.value);
  return !set.length || (match === "all" ? set.every(fits) : set.some(fits));
}
export function ruleFor(rules: SelectionRule[], l: LineLike) {
  return (
    [...rules]
      .sort((a, b) => a.priority - b.priority)
      .find((r) => r.conds.length > 0 && (r.match === "all" ? r.conds.every((c) => condMatches(c, l)) : r.conds.some((c) => condMatches(c, l)))) ?? null
  );
}
/** The order an order's contracts are drawn in. */
function orderFor(cands: Contract[], rule: SelectionRule | null, priority: Priority, left: (c: Contract) => number) {
  const by = rankBy(rule?.rank ?? priority, left);
  const pref = rule?.preferred ?? [];
  return [...cands].sort((a, b) => {
    const pa = pref.indexOf(a.id);
    const pb = pref.indexOf(b.id);
    if (pa !== pb) return (pa < 0 ? Infinity : pa) - (pb < 0 ? Infinity : pb);
    return by(a, b);
  });
}

// ------------------------------------------------------------------- engine --

interface Settings {
  rules: SelectionRule[];
  priority: Priority;
  /** How many days an index price that is no longer posted may still be used. */
  indexDays: number;
}

export function allocate(contracts: Contract[], lines: OrderLine[], s: Settings) {
  const drawn = new Map<string, number>(contracts.map((c) => [c.id, 0]));
  const drawnProd = new Map<string, number>();
  const drawnMonth = new Map<string, number>();
  const ledger: LedgerEntry[] = [];
  const blocked: Blocked[] = [];
  const left = (c: Contract) => c.gallons - drawn.get(c.id)!;
  const pk = (c: Contract, productId: string) => `${c.id}:${productId}`;
  const poolRoom = (c: Contract, productId: string) => {
    if (!c.split) return left(c);
    const pt = c.productTerms.find((p) => p.productId === productId);
    return Math.min(left(c), (pt?.gallons ?? 0) - (drawnProd.get(pk(c, productId)) ?? 0));
  };
  const monthRoom = (c: Contract, t: number) => {
    if (!c.monthlyLimit) return Infinity;
    const m = ym(t);
    if (!c.rollover) return c.monthlyLimit - (drawnMonth.get(`${c.id}:${m}`) ?? 0);
    /* ROLLOVER — unused gallons of earlier months carry forward. */
    const first = ym(c.start);
    let used = 0;
    for (let k = first; k <= m; k++) used += drawnMonth.get(`${c.id}:${k}`) ?? 0;
    return c.monthlyLimit * (m - first + 1) - used;
  };
  const take = (c: Contract, line: OrderLine, n: number) => {
    drawn.set(c.id, drawn.get(c.id)! + n);
    if (c.split) drawnProd.set(pk(c, line.productId), (drawnProd.get(pk(c, line.productId)) ?? 0) + n);
    const mk = `${c.id}:${ym(line.at)}`;
    drawnMonth.set(mk, (drawnMonth.get(mk) ?? 0) + n);
  };

  /* OPENING DELIVERED — gallons delivered before the contract came into
     FleetPanda count first, as a ledger line of their own. */
  for (const c of contracts) {
    const opens = c.split ? c.productTerms.filter((p) => (p.opening ?? 0) > 0).map((p) => [p.productId, p.opening!] as const) : c.opening > 0 ? [[c.productIds[0], c.opening] as const] : [];
    for (const [productId, n] of opens) {
      const line: OrderLine = {
        id: `open-${c.id}-${productId}`, orderId: "Opening balance", at: c.start, customerId: c.customerId, shiptoId: c.shiptoIds[0] ?? "", assetId: null, productId,
        gallons: n, status: "delivered", fulfillment: "own", carrier: "—", bol: null, pulled: null, window: "Any time",
      };
      take(c, line, n);
      ledger.push({ id: `${line.id}:${c.id}`, contractId: c.id, line, kind: "delivered", gallons: n, price: priceFor(c, productId, c.start), balance: poolRoom(c, productId), from: null, to: null });
    }
  }
  const ordered = [...lines].sort((a, b) => (a.status === b.status ? a.at - b.at : a.status === "delivered" ? -1 : 1));
  for (const line of ordered) {
    const kind: EntryKind = line.status === "delivered" ? "delivered" : "reserved";
    const live = contracts.filter((c) => covers(c, line) && isLive(c, line.at));
    if (!live.length) continue;
    /* A PREFERENCE ACTS ON OPEN ORDERS ONLY — a rule changed today never moves
       gallons already delivered to another contract. */
    const rule = ruleFor(s.rules, line);
    const cands = orderFor(live, rule && line.status === "delivered" ? { ...rule, preferred: [] } : rule, s.priority, left);
    let need = line.gallons;
    let prev: string | null = null;
    let monthHit = false;
    const parts: LedgerEntry[] = [];
    let stale: Contract | null = null;
    /* THE WHOLE ORDER WAITS — none of it is drawn. */
    const undo = () => parts.forEach((p) => take(contracts.find((x) => x.id === p.contractId)!, line, -p.gallons));
    for (const c of cands) {
      if (need <= 0) break;
      const pool = poolRoom(c, line.productId);
      const month = monthRoom(c, line.at);
      if (month < pool && month < need) monthHit = true;
      const n = Math.min(pool, month, need);
      if (n <= 0) continue;
      /* AN INDEX PRICE TOO OLD to use blocks the order (2026-12-24). */
      if (line.status === "open" && !line.release && indexAge(c, line.productId) > s.indexDays) {
        stale = c;
        break;
      }
      take(c, line, n);
      need -= n;
      const price = priceFor(c, line.productId, line.at);
      parts.push({ id: `${line.id}:${c.id}`, contractId: c.id, line, kind, gallons: n, price, balance: poolRoom(c, line.productId), from: prev, to: null });
      prev = c.id;
    }
    if (stale) {
      undo();
      blocked.push({ line, contractId: stale.id, reason: "index", available: line.gallons });
      continue;
    }
    parts.forEach((p, i) => (p.to = parts[i + 1]?.contractId ?? null));
    if (need > 0) {
      /* NOTHING NEXT IN LINE — the last contract's overage rule decides. */
      const last = contracts.find((c) => c.id === (prev ?? cands[cands.length - 1].id))!;
      /* RELEASED BY HAND — the extra goes at the contract's overage price, or
         at the standard price when it has none. */
      const how = last.overage === "block" && line.release ? "standard" : last.overage;
      const std = how === "standard" ? standardPrice(line) : null;
      if (how === "block" || (how === "standard" && std === null)) {
        undo();
        blocked.push({ line, contractId: last.id, reason: how === "standard" ? "standard" : monthHit ? "monthly" : "exhausted", available: line.gallons - need });
        continue;
      }
      if (parts.length) parts[parts.length - 1].to = last.id;
      parts.push({
        id: `${line.id}:${last.id}:over`,
        contractId: last.id,
        line,
        kind: "overage",
        gallons: need,
        price: std ?? last.overagePrice,
        balance: 0,
        from: parts.length ? prev : null,
        to: null,
        overagePrice: how,
      });
    }
    ledger.push(...parts);
  }
  return { ledger, blocked };
}

/** The ranking a contract's line is shown in, outside any one order. */
export function lineOrder(peers: Contract[], priority: Priority, avail: (c: Contract) => number) {
  return [...peers].sort(rankBy(priority, avail));
}

export function usageOf(contracts: Contract[], ledger: LedgerEntry[], blocked: Blocked[], priority: Priority) {
  const m = new Map<string, Usage>();
  const month = ym(NOW);
  for (const c of contracts) {
    const mine = ledger.filter((e) => e.contractId === c.id);
    const sum = (k: EntryKind, f: (e: LedgerEntry) => boolean = () => true) => mine.filter((e) => e.kind === k && f(e)).reduce((s, e) => s + e.gallons, 0);
    const delivered = sum("delivered");
    const reserved = sum("reserved");
    const byProduct = new Map<string, PoolUse>();
    for (const p of c.productIds) {
      const d = sum("delivered", (e) => e.line.productId === p);
      const r = sum("reserved", (e) => e.line.productId === p);
      const allocated = c.split ? (c.productTerms.find((x) => x.productId === p)?.gallons ?? 0) : c.gallons;
      byProduct.set(p, { allocated, delivered: d, reserved: r, available: c.split ? Math.max(0, allocated - d - r) : Math.max(0, c.gallons - delivered - reserved) });
    }
    const fu = (f: Fulfillment) => ({
      delivered: sum("delivered", (e) => e.line.fulfillment === f),
      pulled: mine.filter((e) => e.kind === "delivered" && e.line.fulfillment === f).reduce((s, e) => s + Math.round((e.gallons / e.line.gallons) * (e.line.pulled ?? e.line.gallons)), 0),
      reserved: sum("reserved", (e) => e.line.fulfillment === f),
    });
    m.set(c.id, {
      delivered,
      reserved,
      overage: sum("overage"),
      remaining: Math.max(0, c.gallons - delivered),
      available: Math.max(0, c.gallons - delivered - reserved),
      used: c.gallons ? (delivered + reserved) / c.gallons : 0,
      status: "active",
      nextId: null,
      blocked: blocked.filter((b) => b.contractId === c.id).length,
      byProduct,
      byFulfillment: { own: fu("own"), carrier: fu("carrier") },
      thisMonth: mine.filter((e) => e.kind !== "overage" && ym(e.line.at) === month).reduce((s, e) => s + e.gallons, 0),
    });
  }
  const avail = (c: Contract) => m.get(c.id)!.available;
  for (const c of contracts) {
    const u = m.get(c.id)!;
    const peers = lineOrder(
      contracts.filter((x) => sameLine(x, c) && x.terminatedAt === null && x.end >= NOW),
      priority,
      avail
    );
    const at = peers.findIndex((x) => x.id === c.id);
    u.nextId = at >= 0 ? (peers.slice(at + 1).find((x) => avail(x) > 0)?.id ?? null) : null;
    if (c.terminatedAt !== null && c.terminatedAt <= NOW) u.status = "terminated";
    else if (c.end < NOW) u.status = "expired";
    else if (c.start > NOW) u.status = "upcoming";
    else if (u.available <= 0) u.status = "exhausted";
    else {
      /* ONE AT A TIME — an earlier contract in its line still has gallons. */
      const before = peers.slice(0, Math.max(0, at)).some((x) => x.start <= NOW && avail(x) > 0);
      u.status = before ? "queued" : "active";
    }
  }
  return m;
}

/** What a delivered order was billed, against what its contracts say. */
function invoicesOf(lines: OrderLine[], ledger: LedgerEntry[]) {
  const out = new Map<string, Invoice>();
  for (const l of lines) {
    if (l.status !== "delivered" || l.at > NOW - 2 * DAY) continue;
    const mine = ledger.filter((e) => e.line.id === l.id);
    if (!mine.length) continue;
    const expected = mine.reduce((s, e) => s + e.gallons * e.price, 0);
    const h = hash(`inv${l.id}`);
    /* SAMPLE MISMATCHES — a few invoices billed other gallons or another rate. */
    const gallons = h < 0.05 ? l.gallons + 50 : l.gallons;
    const amount = h >= 0.05 && h < 0.09 ? expected + l.gallons * 0.02 : h < 0.05 ? expected + 50 * mine[0].price : expected;
    out.set(l.id, { id: `INV-${l.orderId.slice(4)}`, lineId: l.id, at: l.at + DAY, gallons, amount: Math.round(amount * 100) / 100 });
  }
  return out;
}
export function reconOf(line: OrderLine, inv: Invoice | undefined, ledger: LedgerEntry[]): Recon {
  if (!inv) return "none";
  if (inv.gallons !== line.gallons) return "gallons";
  const expected = ledger.filter((e) => e.line.id === line.id).reduce((s, e) => s + e.gallons * e.price, 0);
  return Math.abs(inv.amount - expected) > 0.01 ? "amount" : "matched";
}

// ------------------------------------------------------------------ billing --

/** What the agreement comes to — gallons at their price, freight, tax. */
export function estimateOf(c: Contract) {
  /* Index-linked prices at today's benchmark; freight by its program is left out. */
  const at = Math.max(NOW, c.start);
  const per = (productId: string) => {
    const base = priceFor(c, productId, at);
    return base + artifactsPerGal(artifactsOf(c, productId), { base, productId });
  };
  const total = c.split ? c.productTerms.reduce((n, p) => n + p.gallons * per(p.productId), 0) : c.gallons * (c.productIds.length ? per(c.productIds[0]) : c.price);
  return Math.round(total * 100) / 100;
}
export interface DueItem {
  id: string;
  due: number;
  type: string;
  amount: number;
}
export function scheduleOf(c: Contract, invoices: Invoice[]): DueItem[] {
  const est = estimateOf(c);
  const p = c.payment;
  if (p.type === "prepaid") return [{ id: "pre", due: c.start, type: "Prepayment", amount: est }];
  if (p.type === "budget") {
    const out: DueItem[] = [];
    if (p.down > 0) out.push({ id: "down", due: c.start, type: "Down-payment", amount: p.down });
    const n = Math.max(1, p.installments);
    const each = Math.round(((est - p.down) / n) * 100) / 100;
    const first = p.firstDue ?? c.start + 30 * DAY;
    for (let i = 0; i < n; i++) {
      const d = new Date(first);
      d.setMonth(d.getMonth() + i);
      out.push({ id: `i${i}`, due: d.getTime(), type: `Installment ${i + 1} of ${n}`, amount: i === n - 1 ? Math.round((est - p.down - each * (n - 1)) * 100) / 100 : each });
    }
    return out;
  }
  /* DEFERRED — each delivery is paid when it is invoiced. */
  return invoices.map((i) => ({ id: i.id, due: i.at, type: `Invoice ${i.id}`, amount: i.amount }));
}
export function billingOf(c: Contract, invoices: Invoice[]) {
  const schedule = scheduleOf(c, invoices);
  const recorded = c.payments.reduce((s, p) => s + p.amount, 0);
  const owed = c.payment.type === "deferred" ? schedule.reduce((s, d) => s + d.amount, 0) : estimateOf(c);
  const dueSoFar = schedule.filter((d) => d.due <= NOW).reduce((s, d) => s + d.amount, 0);
  return { estimate: estimateOf(c), schedule, recorded, outstanding: Math.max(0, owed - recorded), dueNow: Math.max(0, dueSoFar - recorded) };
}

// --------------------------------------------------------------------- seed --

let seq = 0;
const lineId = () => `L${(++seq).toString().padStart(5, "0")}`;
let orderNo = 201100100;
const DRIVERS = ["Ana Torres", "Marcus Webb", "Luis Ortega", "Dana Pruitt"];
const CARRIERS = ["Prairie Fuel Transport", "Gulf Coast Haulers", "Bayou Tank Lines"];

function lineFields(key: string, delivered: boolean, gallons: number) {
  const own = hash(`f${key}`) < 0.55;
  return {
    fulfillment: (own ? "own" : "carrier") as Fulfillment,
    carrier: own ? DRIVERS[Math.floor(hash(`d${key}`) * DRIVERS.length)] : CARRIERS[Math.floor(hash(`k${key}`) * CARRIERS.length)],
    bol: delivered ? `763${String(orderNo).slice(-6)}` : null,
    pulled: delivered ? gallons + Math.round(hash(`p${key}`) * 4) * 10 : null,
    window: WINDOWS[Math.floor(hash(`w${key}`) * WINDOWS.length)],
  };
}

/** Delivered order lines spread over a window, adding up to a total. */
function demand(customerId: string, productIds: string[], where: { shiptoIds?: string[]; assets?: Asset[] }, from: string, to: string, total: number): OrderLine[] {
  const sts = where.assets?.length ? where.assets.map((a) => a.shiptoId) : where.shiptoIds?.length ? where.shiptoIds : shiptosOfCustomer(customerId).slice(0, 4).map((s) => s.id);
  const out: OrderLine[] = [];
  const a = day(from);
  const b = Math.min(endOf(to), NOW - DAY);
  let sum = 0;
  let i = 0;
  while (sum < total) {
    const h = hash(`${customerId}${productIds.join()}${i}`);
    const gal = Math.min(total - sum, Math.round((1500 + h * 3000) / 50) * 50);
    const key = `${customerId}${i}${from}`;
    out.push({
      id: lineId(),
      orderId: String(orderNo),
      at: 0,
      customerId,
      shiptoId: sts[i % sts.length],
      assetId: where.assets?.length ? where.assets[i % where.assets.length].id : null,
      productId: productIds[Math.floor(hash(`p${customerId}${i}`) * productIds.length)],
      gallons: gal,
      status: "delivered",
      ...lineFields(key, true, gal),
    });
    orderNo++;
    sum += gal;
    i++;
  }
  out.forEach((l, k) => (l.at = a + Math.round(((b - a) * (k + 0.5)) / out.length / 3_600_000) * 3_600_000 + 9 * 3_600_000));
  return out;
}
function orderLine(p: { customerId: string; shiptoId: string; productId: string; at: number; gallons: number; status?: OrderLine["status"]; assetId?: string | null; creditHold?: boolean }): OrderLine {
  const status = p.status ?? "open";
  const l: OrderLine = { id: lineId(), orderId: String(orderNo), assetId: null, status, ...p, ...lineFields(`${orderNo}`, status === "delivered", p.gallons) };
  orderNo++;
  return l;
}

const USERS = ["Yash J", "Priya Nair", "Cody McLelland", "Deepika Jain"];

/** A seeded contract's artifact, picked from Pricing setup by name. */
function art(name: string): PriceArtifact {
  const e = ENTITIES.find((x) => x.name === name)!;
  return { id: e.id, kind: e.setting as ArtifactKind, name: e.name, value: e.value ?? 0 };
}

type Seed = Partial<Omit<Contract, "start" | "end">> & Pick<Contract, "customerId" | "productIds" | "price" | "gallons"> & { start: string; end: string; made: string };
const BLANK_TERMS: Omit<Terms, "price" | "gallons" | "start" | "end"> = {
  overage: "block",
  overagePrice: 0,
  alertAt: 80,
  monthlyLimit: 0,
  rollover: false,
  basis: "firm",
  benchmark: "",
  adjustment: 0,
  comparison: "none",
  artifacts: [],
  opening: 0,
  split: false,
  productTerms: [],
  appliesTo: "customer",
  shiptoIds: [],
  assetIds: [],
  market: "",
  county: "",
};

function contract(n: number, p: Seed): Contract {
  const by = USERS[n % USERS.length];
  const createdAt = day(p.made) + 11 * 3_600_000;
  const { made: _m, start, end, ...rest } = p;
  const year = new Date(day(start)).getFullYear();
  return {
    ...BLANK_TERMS,
    kind: "new",
    followsId: null,
    payment: { type: "deferred", down: 0, installments: 1, firstDue: null },
    commitment: { at: null, contact: "", recorded: false },
    owner: "Pricing team",
    notes: "",
    ...rest,
    id: `ct${n}`,
    code: `FC-${year}-${n}`,
    start: day(start),
    end: endOf(end),
    version: 1,
    createdAt,
    createdBy: by,
    terminatedAt: null,
    updates: [],
    payments: rest.payments ?? [],
    documents: rest.documents ?? [{ id: `d${n}`, name: `FC-${year}-${n} signed.pdf`, kind: "Signed contract", at: createdAt + DAY, by }],
    audit: [{ at: createdAt, by, change: "Contract created" }],
  };
}

function seed() {
  const assets: Asset[] = [];
  /* THE THREE WITH CONTRACTS ON ASSETS FIRST (their TK numbers stay), then
     every other customer's first two ship-tos — Specific assets is always offered. */
  for (const id of ["panhandle", "permian-haul", "houma", ...CUSTOMERS.map((c) => c.id).filter((x) => !["panhandle", "permian-haul", "houma"].includes(x))]) {
    shiptosOfCustomer(id)
      .slice(0, 2)
      .forEach((st, i) => assets.push({ id: `TK-${2401 + assets.length}`, customerId: id, shiptoId: st.id, equipment: EQUIPMENT[(assets.length + i) % EQUIPMENT.length], status: "Active" }));
  }
  const panAssets = assets.filter((a) => a.customerId === "panhandle");
  /* THEN UP TO 24 A CUSTOMER, across its ship-tos — a list the length customers have. */
  for (const c of CUSTOMERS) {
    const sts = shiptosOfCustomer(c.id);
    for (let i = 2; sts.length && i < 24; i++)
      assets.push({ id: `TK-${2401 + assets.length}`, customerId: c.id, shiptoId: sts[i % sts.length].id, equipment: EQUIPMENT[(i * 3 + Math.floor(i / 4)) % EQUIPMENT.length], status: "Active" });
  }
  const mustangSts = shiptosOfCustomer("mustang").slice(0, 2).map((s) => s.id);
  const contact = (id: string) => customerOf(id).salesperson.name;
  const contracts: Contract[] = [
    contract(1001, {
      customerId: "onsite", productIds: ["ulsd", "ddt"], price: 2.845, gallons: 60000, start: "2026-09-01", end: "2027-03-31", made: "2026-08-20",
      payment: { type: "prepaid", down: 0, installments: 1, firstDue: null }, commitment: { at: day("2026-08-18"), contact: contact("onsite"), recorded: true },
      notes: "Seasonal diesel contract for the winter pour schedule.",
    }),
    contract(1002, { customerId: "onsite", productIds: ["ulsd", "ddt"], price: 2.905, gallons: 25000, start: "2026-12-10", end: "2027-03-31", made: "2026-12-10", kind: "volume", followsId: "ct1001", payment: { type: "prepaid", down: 0, installments: 1, firstDue: null } }),
    contract(1003, {
      customerId: "adamas", productIds: ["u87"], price: 2.615, gallons: 40000, start: "2026-07-01", end: "2026-12-31", made: "2026-06-24", overage: "set", overagePrice: 2.74,
      payment: { type: "budget", down: 20000, installments: 4, firstDue: day("2026-08-01") },
      payments: [{ id: "p1", at: day("2026-07-01"), amount: 20000, reference: "ACH 448812", by: "Priya Nair" }, { id: "p2", at: day("2026-08-03"), amount: 21150, reference: "ACH 451907", by: "Priya Nair" }],
    }),
    contract(1004, { customerId: "mustang", productIds: ["ddt"], price: 2.79, gallons: 30000, start: "2026-08-01", end: "2026-12-31", made: "2026-07-28", appliesTo: "shiptos", shiptoIds: mustangSts }),
    contract(1005, { customerId: "mustang", productIds: ["ddt"], price: 2.835, gallons: 45000, start: "2027-01-01", end: "2027-06-30", made: "2026-12-08", kind: "renewal", followsId: "ct1004", appliesTo: "shiptos", shiptoIds: mustangSts }),
    contract(1006, {
      customerId: "houma", productIds: ["mgo"], price: 3.12, gallons: 80000, start: "2026-10-01", end: "2027-09-30", made: "2026-09-22", overage: "set", overagePrice: 3.29,
      monthlyLimit: 12000, rollover: true, artifacts: [contractMargin("0.18"), art("Delivery Fee"), art("LA State Excise")], payment: { type: "deferred", down: 0, installments: 1, firstDue: null },
    }),
    contract(1007, { customerId: "magnolia", productIds: ["b20"], price: 3.04, gallons: 20000, start: "2026-08-15", end: "2027-02-28", made: "2026-08-10", overage: "set", overagePrice: 3.19 }),
    contract(1008, { customerId: "magnolia", productIds: ["b20"], price: 3.085, gallons: 20000, start: "2026-08-15", end: "2027-02-28", made: "2026-11-02", overage: "set", overagePrice: 3.19, kind: "volume", followsId: "ct1007" }),
    contract(1009, {
      customerId: "panhandle", productIds: ["lpg"], price: 1.92, gallons: 50000, start: "2026-10-01", end: "2027-04-30", made: "2026-09-15", overage: "set", overagePrice: 2.05,
      appliesTo: "assets", assetIds: panAssets.map((a) => a.id),
    }),
    contract(1010, { customerId: "east-tx", productIds: ["dct"], basis: "index", benchmark: "OPIS Average", adjustment: 0.04, artifacts: [art("Delivery Fee")], price: 2.88, gallons: 40000, start: "2026-06-01", end: "2026-11-30", made: "2026-05-26" }),
    contract(1011, {
      customerId: "red-stick", productIds: ["u87", "m89"], price: 2.71, gallons: 30000, start: "2026-09-01", end: "2027-02-28", made: "2026-08-25",
      split: true, opening: 1500,
      artifacts: [art("Environmental Fee")],
      productTerms: [
        { productId: "u87", price: 2.71, gallons: 20000, opening: 1500, artifacts: [contractMargin("0.15")] },
        { productId: "m89", price: 2.86, gallons: 10000, artifacts: [contractMargin("0.18")] },
      ],
    }),
    contract(1012, { customerId: "san-jacinto", productIds: ["ulsd"], price: 2.86, gallons: 35000, start: "2027-02-01", end: "2027-07-31", made: "2026-12-15", documents: [] }),
    contract(1013, {
      customerId: "gulf-south", productIds: ["ulsd"], price: 2.79, gallons: 45000, start: "2026-11-01", end: "2027-04-30", made: "2026-10-20",
      basis: "index", benchmark: "OPIS Low", adjustment: -0.05, comparison: "lower", artifacts: [contractMargin("0.03"), art("Delivery Fee")],
    }),
    contract(1014, { customerId: "hill-country", productIds: ["dct"], price: 2.83, gallons: 48000, start: "2026-10-01", end: "2027-03-31", made: "2026-09-25", monthlyLimit: 8000, market: "Houston" }),
  ];
  const onsiteSts = shiptosOfCustomer("onsite").slice(0, 4).map((s) => s.id);
  /* MORE FOR THE FIRST TWO CUSTOMERS (Yash, 2026-12-22, for demos) — every
     status, price basis and reach. Those on a line another contract is already
     drawing sit behind it, so the balances above stay as they were. */
  const adamasSts = shiptosOfCustomer("adamas").slice(0, 3).map((s) => s.id);
  const onsiteAssets = assets.filter((a) => a.customerId === "onsite").slice(0, 5);
  const adamasAssets = assets.filter((a) => a.customerId === "adamas").slice(0, 6);
  contracts.push(
    contract(1015, { customerId: "onsite", productIds: ["ulsd", "ddt"], price: 2.93, gallons: 30000, start: "2026-12-18", end: "2027-04-30", made: "2026-12-18", kind: "volume", followsId: "ct1002" }),
    contract(1016, { customerId: "onsite", productIds: ["dcb"], price: 2.965, gallons: 36000, start: "2026-10-01", end: "2027-03-31", made: "2026-09-18", overage: "set", overagePrice: 3.08, artifacts: [contractMargin("0.15"), art("Delivery Fee")] }),
    contract(1017, { customerId: "onsite", productIds: ["kero"], price: 3.24, gallons: 15000, start: "2026-11-01", end: "2027-03-31", made: "2026-10-22", appliesTo: "assets", assetIds: onsiteAssets.map((a) => a.id), monthlyLimit: 5000 }),
    contract(1018, { customerId: "onsite", productIds: ["def"], price: 2.38, gallons: 24000, start: "2026-09-15", end: "2027-09-14", made: "2026-09-08", appliesTo: "shiptos", shiptoIds: onsiteSts.slice(0, 3), basis: "index", benchmark: "OPIS Average", adjustment: -0.03 }),
    contract(1019, { customerId: "onsite", productIds: ["ulsd", "ddt"], price: 2.71, gallons: 40000, start: "2026-03-01", end: "2026-08-31", made: "2026-02-19" }),
    contract(1020, { customerId: "onsite", productIds: ["ulsd", "ddt"], price: 2.88, gallons: 65000, start: "2027-05-01", end: "2027-10-31", made: "2026-12-16", kind: "renewal", followsId: "ct1001", documents: [] }),
    contract(1021, { customerId: "adamas", productIds: ["u87"], price: 2.665, gallons: 50000, start: "2027-01-01", end: "2027-06-30", made: "2026-12-11", kind: "renewal", followsId: "ct1003", overage: "set", overagePrice: 2.79 }),
    contract(1022, { customerId: "adamas", productIds: ["dct"], price: 2.82, gallons: 60000, start: "2026-09-01", end: "2027-02-28", made: "2026-08-21", basis: "index", benchmark: "OPIS Low", adjustment: -0.04, artifacts: [contractMargin("0.22"), art("Fuel Surcharge")] }),
    contract(1023, { customerId: "adamas", productIds: ["dct"], price: 2.875, gallons: 25000, start: "2026-12-15", end: "2027-03-31", made: "2026-12-15", kind: "volume", followsId: "ct1022" }),
    contract(1024, {
      customerId: "adamas", productIds: ["m89", "p93"], price: 2.94, gallons: 28000, start: "2026-10-15", end: "2027-04-14", made: "2026-10-06", appliesTo: "shiptos", shiptoIds: adamasSts, split: true,
      productTerms: [
        { productId: "m89", price: 2.84, gallons: 16000, artifacts: [contractMargin("0.18")] },
        { productId: "p93", price: 3.02, gallons: 12000, artifacts: [contractMargin("0.22")] },
      ],
    }),
    contract(1025, { customerId: "adamas", productIds: ["ddt"], price: 2.77, gallons: 32000, start: "2026-08-01", end: "2027-01-31", made: "2026-07-24", appliesTo: "assets", assetIds: adamasAssets.map((a) => a.id) }),
    contract(1026, { customerId: "adamas", productIds: ["u87e"], price: 2.52, gallons: 30000, start: "2026-01-01", end: "2026-06-30", made: "2025-12-18" })
  );
  const houmaSt = shiptosOfCustomer("houma")[0].id;
  const gulfSt = shiptosOfCustomer("gulf-south")[0].id;
  const hillSts = shiptosOfCustomer("hill-country").filter((s) => placeOf(s.id).market === "Houston").map((s) => s.id);
  const hill = hillSts.length ? hillSts : [shiptosOfCustomer("hill-country")[0].id];
  if (!hillSts.length) contracts[13].market = "";
  const lines: OrderLine[] = [
    ...demand("onsite", ["ulsd", "ddt"], {}, "2026-09-02", "2026-12-20", 52800),
    orderLine({ customerId: "onsite", shiptoId: onsiteSts[0], productId: "ulsd", at: NOW + DAY, gallons: 2500 }),
    orderLine({ customerId: "onsite", shiptoId: onsiteSts[1], productId: "ddt", at: NOW + 2 * DAY, gallons: 1800 }),
    ...demand("adamas", ["u87"], {}, "2026-07-02", "2026-12-19", 43200),
    ...demand("mustang", ["ddt"], { shiptoIds: mustangSts }, "2026-08-02", "2026-12-18", 30000),
    orderLine({ customerId: "mustang", shiptoId: mustangSts[0], productId: "ddt", at: NOW + 2 * DAY, gallons: 4000 }),
    ...demand("houma", ["mgo"], {}, "2026-10-02", "2026-12-20", 28000),
    orderLine({ customerId: "houma", shiptoId: houmaSt, productId: "mgo", at: NOW + DAY, gallons: 3000 }),
    ...demand("magnolia", ["b20"], {}, "2026-08-16", "2026-12-20", 26500),
    ...demand("panhandle", ["lpg"], { assets: panAssets }, "2026-10-02", "2026-12-20", 21000),
    ...demand("east-tx", ["dct"], {}, "2026-06-02", "2026-11-29", 33000),
    ...demand("red-stick", ["u87", "m89"], {}, "2026-09-02", "2026-11-30", 12000),
    ...demand("gulf-south", ["ulsd"], { shiptoIds: [gulfSt] }, "2026-11-02", "2026-12-18", 9600),
    orderLine({ customerId: "gulf-south", shiptoId: gulfSt, productId: "ulsd", at: NOW + 3 * DAY, gallons: 4200 }),
    ...demand("hill-country", ["dct"], { shiptoIds: hill }, "2026-10-02", "2026-11-28", 15000),
    orderLine({ customerId: "hill-country", shiptoId: hill[0], productId: "dct", at: day("2026-12-04") + 9 * 3_600_000, gallons: 3400, status: "delivered" }),
    orderLine({ customerId: "hill-country", shiptoId: hill[0], productId: "dct", at: day("2026-12-12") + 9 * 3_600_000, gallons: 3100, status: "delivered" }),
    orderLine({ customerId: "hill-country", shiptoId: hill[0], productId: "dct", at: NOW + 2 * DAY, gallons: 2600 }),
  ];
  lines.push(
    ...demand("onsite", ["dcb"], {}, "2026-10-02", "2026-12-19", 21400),
    ...demand("onsite", ["kero"], { assets: onsiteAssets }, "2026-11-02", "2026-12-18", 6200),
    ...demand("onsite", ["def"], { shiptoIds: onsiteSts.slice(0, 3) }, "2026-09-16", "2026-12-17", 7800),
    ...demand("onsite", ["ulsd", "ddt"], {}, "2026-03-02", "2026-08-30", 38600),
    ...demand("adamas", ["dct"], {}, "2026-09-02", "2026-12-14", 41500),
    ...demand("adamas", ["m89", "p93"], { shiptoIds: adamasSts }, "2026-10-16", "2026-12-19", 9800),
    ...demand("adamas", ["ddt"], { assets: adamasAssets }, "2026-08-02", "2026-12-18", 27900),
    ...demand("adamas", ["u87e"], {}, "2026-01-02", "2026-06-29", 28200),
    orderLine({ customerId: "onsite", shiptoId: onsiteSts[2], productId: "dcb", at: NOW + 2 * DAY, gallons: 2200 }),
    orderLine({ customerId: "adamas", shiptoId: adamasSts[0], productId: "dct", at: NOW + DAY, gallons: 3600 }),
    orderLine({ customerId: "adamas", shiptoId: adamasSts[1], productId: "dct", at: NOW + 3 * DAY, gallons: 2900, creditHold: true }),
    /* Its index stopped posting 9 days ago — blocked until it is, or released. */
    orderLine({ customerId: "onsite", shiptoId: onsiteSts[0], productId: "def", at: NOW + 2 * DAY, gallons: 900 })
  );
  /* SAMPLE HISTORY — a price amendment applied on FC-2026-1001, one waiting
     on FC-2026-1006 for its review, and FC-2026-1011 terminated. */
  const at = (iso: string, h = 15) => day(iso) + h * 3_600_000;
  const c1001 = contracts[0];
  c1001.updates.push({
    id: "u1", type: "amend", effective: day("2026-10-01"), reason: "Rack moved; customer agreed the new rate on the Sep 24 call", terms: { price: 2.845 }, before: { price: 2.795 },
    proposedAt: at("2026-09-24"), proposedBy: "Priya Nair", status: "applied", needsReview: true, reviewRole: "Pricing manager", needsAck: true,
    reviewedAt: at("2026-09-25", 10), reviewedBy: "Cody McLelland", acknowledgedAt: at("2026-09-28", 12), acknowledgedBy: contact("onsite"), doneAt: at("2026-10-01", 9), doneBy: "Yash J", version: 2,
  });
  c1001.version = 2;
  c1001.documents.push({ id: "d1001b", name: "FC-2026-1001 amendment 1.pdf", kind: "Amendment", at: at("2026-09-28", 12), by: "Priya Nair" });
  c1001.audit.push(
    { at: at("2026-09-24"), by: "Priya Nair", change: "Update proposed: price $2.7950 → $2.8450" },
    { at: at("2026-09-25", 10), by: "Cody McLelland", change: "Update reviewed · Pricing manager" },
    { at: at("2026-09-28", 12), by: "Priya Nair", change: `Customer acknowledgement recorded · ${contact("onsite")}` },
    { at: at("2026-10-01", 9), by: "Yash J", change: "Update applied · version 2" }
  );
  const c1006 = contracts[5];
  c1006.updates.push({
    id: "u2", type: "amend", effective: NOW + 10 * DAY, reason: "Winter volume increase requested by the customer", terms: { gallons: 100000, price: 3.095 },
    proposedAt: NOW - 2 * DAY, proposedBy: "Cody McLelland", status: "pending", needsReview: true, reviewRole: "Pricing manager", needsAck: true,
  });
  c1006.audit.push({ at: NOW - 2 * DAY, by: "Cody McLelland", change: "Update proposed: gallons 80,000 → 100,000 · price $3.1200 → $3.0950" });
  const c1011 = contracts[10];
  const term = day("2026-12-01");
  c1011.updates.push({
    id: "u3", type: "terminate", effective: term, reason: "Customer closed two job sites", terms: {}, proposedAt: term - 6 * DAY, proposedBy: "Deepika Jain", status: "applied",
    needsReview: false, reviewRole: "", needsAck: false, doneAt: term, doneBy: "Yash J", version: 2,
  });
  c1011.version = 2;
  c1011.terminatedAt = term;
  c1011.audit.push({ at: term - 6 * DAY, by: "Deepika Jain", change: "Termination proposed" }, { at: term, by: "Yash J", change: "Terminated · version 2" });

  const rules: SelectionRule[] = [
    {
      id: "r1", name: "OnSite draws the oldest contract first", priority: 1, match: "all", conds: [{ dim: "customer", op: "is", value: "onsite" }], rank: "oldest", preferred: [],
      createdAt: at("2026-12-10", 11), createdBy: "Priya Nair", audit: [{ at: at("2026-12-10", 11), by: "Priya Nair", change: "Rule created" }],
    },
    {
      id: "r2", name: "Large marine deliveries use the largest balance", priority: 2, match: "all",
      conds: [{ dim: "product", op: "is", value: "mgo" }, { dim: "gallons", op: "atLeast", value: "5000" }], rank: "largest", preferred: [],
      createdAt: at("2026-12-12", 14), createdBy: "Cody McLelland", audit: [{ at: at("2026-12-12", 14), by: "Cody McLelland", change: "Rule created" }],
    },
  ];
  return { contracts, lines, assets, rules };
}

// -------------------------------------------------------------------- store --

interface State {
  contracts: Contract[];
  lines: OrderLine[];
  assets: Asset[];
  rules: SelectionRule[];
  priority: Priority;
  process: Process;
  indexDays: number;
  ledger: LedgerEntry[];
  blocked: Blocked[];
  usage: Map<string, Usage>;
  invoices: Map<string, Invoice>;
}
type Base = Omit<State, "ledger" | "blocked" | "usage" | "invoices">;

function derive(b: Base): State {
  const { ledger, blocked } = allocate(b.contracts, b.lines, { rules: b.rules, priority: b.priority, indexDays: b.indexDays });
  return { ...b, ledger, blocked, usage: usageOf(b.contracts, ledger, blocked, b.priority), invoices: invoicesOf(b.lines, ledger) };
}

const start = seed();
let state: State = derive({
  ...start,
  priority: "ending",
  indexDays: 7,
  process: { requireReason: true, requireReview: true, reviewerRole: "Pricing manager", requireAck: true },
});
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function commit(patch: Partial<Base>) {
  const { ledger: _l, blocked: _b, usage: _u, invoices: _i, ...base } = state;
  state = derive({ ...base, ...patch });
  listeners.forEach((l) => l());
}
const patchContract = (id: string, fn: (c: Contract) => Contract) => commit({ contracts: state.contracts.map((c) => (c.id === id ? fn(c) : c)) });
const log = (c: Contract, by: string, change: string): Contract => ({ ...c, audit: [...c.audit, { at: NOW, by, change }] });

export const useContracts = () => React.useSyncExternalStore(subscribe, () => state);
export const contractById = (id: string) => state.contracts.find((c) => c.id === id) ?? null;
export const assetOf = (id: string) => state.assets.find((a) => a.id === id) ?? null;
export const assetsOfCustomer = (customerId: string) => state.assets.filter((a) => a.customerId === customerId);

/**
 * CONTRACT PRICING COMES FIRST (Yash, 2026-12-21) — the contract that prices
 * a ship-to's product at a time: the first live one in line that covers it,
 * ranked as orders draw on them. Pricing configuration shows it as the price
 * it cannot override; an order shows it as where its price came from.
 */
export function contractPricing(customerId: string, shiptoId: string, productId: string, t = NOW): { contract: Contract; price: number } | null {
  const line = { customerId, shiptoId, productId, gallons: 0, assetId: null as string | null };
  const live = state.contracts.filter((c) => covers(c, line) && isLive(c, t));
  if (!live.length) return null;
  const left = (c: Contract) => state.usage.get(c.id)?.available ?? 0;
  const ranked = orderFor(live, ruleFor(state.rules, line), state.priority, left);
  const c = ranked.find((x) => left(x) > 0) ?? ranked[0];
  return { contract: c, price: priceFor(c, productId, t) };
}

// ---------------------------------------------------------- formatting --

const money4 = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(4)}`;
export const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const productTermsText = (pts: ProductTerm[] | undefined) => (pts?.length ? pts.map((p) => `${p.productId.toUpperCase()} ${money4(p.price)} · ${p.gallons.toLocaleString()} gal`).join(", ") : "shared");

const TERM_NAME: Record<TermKey, string> = {
  price: "price",
  gallons: "gallons",
  start: "valid from",
  end: "valid through",
  overage: "overage",
  overagePrice: "overage price",
  alertAt: "alert at",
  monthlyLimit: "monthly limit",
  rollover: "rollover",
  basis: "price basis",
  benchmark: "benchmark",
  adjustment: "index adjustment",
  comparison: "price comparison",
  artifacts: "pricing artifacts",
  opening: "opening delivered",
  split: "product terms",
  productTerms: "product rates",
  appliesTo: "applies to",
  shiptoIds: "ship-tos",
  assetIds: "assets",
  market: "market",
  county: "county",
};
export function termText(k: TermKey, v: unknown): string {
  if (v === undefined || v === null) return "—";
  switch (k) {
    case "price":
    case "overagePrice":
    case "adjustment":
      return money4(v as number);
    case "comparison":
      return comparisonLabel(v as Comparison, "index");
    case "artifacts":
      return (v as PriceArtifact[]).length ? (v as PriceArtifact[]).map(artifactText).join(", ") : "None";
    case "opening":
      return `${(v as number).toLocaleString()} gal`;
    case "gallons":
      return `${(v as number).toLocaleString()} gal`;
    case "monthlyLimit":
      return (v as number) ? `${(v as number).toLocaleString()} gal` : "No limit";
    case "start":
    case "end":
      return fmtDay(v as number);
    case "overage":
      return OVERAGE_LABEL[v as OverageRule];
    case "alertAt":
      return `${v}%`;
    case "rollover":
      return v ? "On" : "Off";
    case "split":
      return v ? "Split by product" : "Shared";
    case "basis":
      return BASIS_LABEL[v as PriceBasis];
    case "appliesTo":
      return APPLIES_LABEL[v as AppliesTo];
    case "shiptoIds":
      return (v as string[]).length ? (v as string[]).map((id) => shiptoOf(id).name).join(", ") : "All";
    case "assetIds":
      return (v as string[]).length ? (v as string[]).join(", ") : "None";
    case "productTerms":
      return productTermsText(v as ProductTerm[]);
    case "market":
    case "county":
    case "benchmark":
      return (v as string) || "All";
    default:
      return String(v);
  }
}
/** One term's change, in words: "price $2.7950 → $2.8450". */
export const termChange = (k: TermKey, before: unknown, after: unknown) => `${TERM_NAME[k]} ${termText(k, before)} → ${termText(k, after)}`;
export const changedTerms = (c: Contract, t: Partial<Terms>) => (Object.keys(t) as TermKey[]).filter((k) => JSON.stringify(t[k]) !== JSON.stringify(c[k]));

// --------------------------------------------------------------------- acts --

export type ContractDraft = Omit<Contract, "id" | "code" | "version" | "createdAt" | "createdBy" | "terminatedAt" | "updates" | "payments" | "documents" | "audit">;

export function createContract(d: ContractDraft, by = CURRENT_USER): Contract {
  const n = Math.max(...state.contracts.map((c) => Number(c.code.slice(-4)))) + 1;
  const follows = d.followsId ? contractById(d.followsId) : null;
  const c: Contract = {
    ...d,
    id: `ct${n}`,
    code: `FC-${new Date(d.start).getFullYear()}-${n}`,
    version: 1,
    createdAt: NOW,
    createdBy: by,
    terminatedAt: null,
    updates: [],
    payments: [],
    documents: [],
    audit: [{ at: NOW, by, change: follows ? `Contract created · ${KIND_LABEL[d.kind].toLowerCase()} of ${follows.code}` : "Contract created" }],
  };
  const next = [...state.contracts, c].map((x) => (follows && x.id === follows.id ? log(x, by, `${KIND_LABEL[d.kind]} created: ${c.code}`) : x));
  commit({ contracts: next });
  return c;
}

/** Only an upcoming contract with no orders can be deleted. */
export const canDelete = (c: Contract) => c.start > NOW && !state.lines.some((l) => state.contracts.some((x) => x.id === c.id && covers(x, l)));
export function deleteContract(id: string) {
  const c = contractById(id);
  commit({ contracts: state.contracts.filter((x) => x.id !== id) });
  return c;
}
export function restoreContract(c: Contract) {
  commit({ contracts: [...state.contracts, c] });
}

/** The scope is locked once orders, deliveries or an update hang on it. */
export const scopeLocked = (c: Contract) => !!pendingOf(c) || state.ledger.some((e) => e.contractId === c.id) || state.blocked.some((b) => b.contractId === c.id);

export const pendingOf = (c: Contract) => c.updates.find((u) => u.status === "pending") ?? null;
export type Step = "review" | "acknowledge" | "apply";
export const STEP_LABEL: Record<Step, string> = { review: "Waiting for review", acknowledge: "Waiting for acknowledgement", apply: "Ready to apply" };
export const stepOf = (u: ContractUpdate): Step => (u.needsReview && !u.reviewedAt ? "review" : u.needsAck && !u.acknowledgedAt ? "acknowledge" : "apply");

export function proposeUpdate(id: string, u: Pick<ContractUpdate, "type" | "effective" | "reason" | "terms">, by = CURRENT_USER) {
  const p = state.process;
  patchContract(id, (c) => {
    const words =
      u.type === "terminate"
        ? `Termination proposed for ${fmtDay(u.effective)}`
        : `Update proposed: ${(Object.keys(u.terms) as TermKey[]).map((k) => termChange(k, c[k], u.terms[k])).join(" · ")}`;
    return log(
      { ...c, updates: [...c.updates, { ...u, id: `u${Date.now()}`, proposedAt: NOW, proposedBy: by, status: "pending", needsReview: p.requireReview, reviewRole: p.reviewerRole, needsAck: p.requireAck }] },
      by,
      words
    );
  });
}
export function reviewUpdate(id: string, by = CURRENT_USER) {
  patchContract(id, (c) => {
    const u = pendingOf(c);
    if (!u) return c;
    return log({ ...c, updates: c.updates.map((x) => (x.id === u.id ? { ...x, reviewedAt: NOW, reviewedBy: by } : x)) }, by, `Update reviewed · ${u.reviewRole}`);
  });
}
export function acknowledgeUpdate(id: string, contact: string, by = CURRENT_USER) {
  patchContract(id, (c) => {
    const u = pendingOf(c);
    if (!u) return c;
    return log({ ...c, updates: c.updates.map((x) => (x.id === u.id ? { ...x, acknowledgedAt: NOW, acknowledgedBy: contact } : x)) }, by, `Customer acknowledgement recorded · ${contact}`);
  });
}
export function applyUpdate(id: string, by = CURRENT_USER) {
  patchContract(id, (c) => {
    const u = pendingOf(c);
    if (!u) return c;
    const version = c.version + 1;
    if (u.type === "terminate") {
      return log(
        { ...c, version, terminatedAt: Math.max(u.effective, NOW), updates: c.updates.map((x) => (x.id === u.id ? { ...x, status: "applied", doneAt: NOW, doneBy: by, version } : x)) },
        by,
        `Terminated · version ${version}`
      );
    }
    const before = Object.fromEntries((Object.keys(u.terms) as TermKey[]).map((k) => [k, c[k]])) as Partial<Terms>;
    return log(
      { ...c, ...u.terms, version, updates: c.updates.map((x) => (x.id === u.id ? { ...x, status: "applied", doneAt: NOW, doneBy: by, before, version } : x)) },
      by,
      `Update applied · version ${version}`
    );
  });
}
export function withdrawUpdate(id: string, by = CURRENT_USER) {
  patchContract(id, (c) => {
    const u = pendingOf(c);
    if (!u) return c;
    return log({ ...c, updates: c.updates.map((x) => (x.id === u.id ? { ...x, status: "withdrawn", doneAt: NOW, doneBy: by } : x)) }, by, "Update withdrawn");
  });
}

export function setNotes(id: string, notes: string, by = CURRENT_USER) {
  patchContract(id, (c) => (c.notes === notes ? c : log({ ...c, notes }, by, "Notes changed")));
}
export function recordPayment(id: string, p: Omit<Payment, "id" | "by">, by = CURRENT_USER) {
  patchContract(id, (c) => log({ ...c, payments: [...c.payments, { ...p, id: `p${Date.now()}`, by }] }, by, `Payment recorded · $${p.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} · ${p.reference}`));
}
export function addDocument(id: string, d: Pick<ContractDoc, "name" | "kind">, by = CURRENT_USER) {
  patchContract(id, (c) => log({ ...c, documents: [...c.documents, { ...d, id: `d${Date.now()}`, at: NOW, by }] }, by, `Document added · ${d.name}`));
}
export function removeDocument(id: string, docId: string, by = CURRENT_USER) {
  patchContract(id, (c) => {
    const d = c.documents.find((x) => x.id === docId);
    return d ? log({ ...c, documents: c.documents.filter((x) => x.id !== docId) }, by, `Document removed · ${d.name}`) : c;
  });
}

// ------------------------------------------------------------------- orders --

export interface OrderDraft {
  customerId: string;
  shiptoId: string;
  assetId: string | null;
  productId: string;
  at: number;
  gallons: number;
  fulfillment: Fulfillment;
  window: string;
}

/** What an order would do — its contracts, the rule that ranked them, and how it draws. */
export function previewOrder(o: OrderDraft) {
  const probe: OrderLine = { id: "probe", orderId: "—", status: "open", carrier: "", bol: null, pulled: null, ...o };
  const live = state.contracts.filter((c) => covers(c, probe) && isLive(c, probe.at));
  const rule = ruleFor(state.rules, probe);
  const avail = (c: Contract) => state.usage.get(c.id)?.available ?? 0;
  const linked = orderFor(live, rule, state.priority, avail);
  const out = allocate(state.contracts, [...state.lines, probe], { rules: state.rules, priority: state.priority, indexDays: state.indexDays });
  const entries = out.ledger.filter((e) => e.line.id === "probe");
  const blocked = out.blocked.find((b) => b.line.id === "probe") ?? null;
  return { linked, rule, entries, blocked };
}

/** What a release would draw, before it is done. Empty when it has no price to use. */
export function previewRelease(lineId: string): LedgerEntry[] {
  const lines = state.lines.map((l) => (l.id === lineId ? { ...l, release: { note: "", by: "", at: NOW } } : l));
  return allocate(state.contracts, lines, { rules: state.rules, priority: state.priority, indexDays: state.indexDays }).ledger.filter((e) => e.line.id === lineId);
}
/** RELEASE ONE BLOCKED ORDER (the PM, 2026-12-24) — Billing and accounting's act, always with a note. */
export function releaseOrder(lineId: string, note: string, by = CURRENT_USER) {
  const was = state.blocked.find((b) => b.line.id === lineId);
  if (!was) return;
  commit({ lines: state.lines.map((l) => (l.id === lineId ? { ...l, release: { note, by, at: NOW } } : l)) });
  patchContract(was.contractId, (c) => log(c, by, `Order ${was.line.orderId} released · ${note}`));
}

export function createOrder(o: OrderDraft, by = CURRENT_USER) {
  const line = orderLine({ ...o, status: "open" });
  line.fulfillment = o.fulfillment;
  line.window = o.window;
  const before = new Set(state.blocked.map((b) => b.line.id));
  commit({ lines: [...state.lines, line] });
  /* EARLIEST DELIVERY FIRST — an earlier order can take a later one's gallons. */
  const displaced = state.blocked.filter((b) => b.line.id !== line.id && !before.has(b.line.id));
  for (const d of displaced) patchContract(d.contractId, (c) => log(c, by, `Order ${d.line.orderId} blocked · ${BLOCK_LABEL[d.reason].toLowerCase()} · order ${line.orderId} delivers earlier`));
  const blocked = state.blocked.find((b) => b.line.id === line.id) ?? null;
  const entries = state.ledger.filter((e) => e.line.id === line.id);
  for (const id of new Set([...entries.map((e) => e.contractId), ...(blocked ? [blocked.contractId] : [])])) {
    patchContract(id, (c) => log(c, by, blocked ? `Order ${line.orderId} blocked · ${BLOCK_LABEL[blocked.reason].toLowerCase()}` : `Order ${line.orderId} reserved · ${line.gallons.toLocaleString()} gal`));
  }
  return { line, blocked, entries, displaced };
}

// ------------------------------------------------------------------ settings --

export function setPriority(p: Priority) {
  commit({ priority: p });
}
export function setIndexDays(indexDays: number) {
  commit({ indexDays });
}
export function setProcess(p: Process) {
  commit({ process: p });
}
/** What an edit to a rule did, each in words. */
function ruleChanges(a: SelectionRule, b: Omit<SelectionRule, "id" | "createdAt" | "createdBy" | "audit">): string[] {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  return [
    a.name !== b.name && `Name: ${b.name}`,
    a.priority !== b.priority && `Priority: ${b.priority}`,
    !(same(a.conds, b.conds) && a.match === b.match) && "Conditions changed",
    a.rank !== b.rank && `Ranked by: ${PRIORITY_LABEL[b.rank].toLowerCase()}`,
    /* WHAT HAPPENED, no codes or counts (Yash, 2026-12-22) — the table beside it shows the rest. */
    !same(a.preferred, b.preferred) && `${!a.preferred.length ? "Added" : !b.preferred.length ? "Removed" : "Updated"} contract preference`,
  ].filter((x): x is string => !!x);
}
export function saveRule(r: Omit<SelectionRule, "id" | "createdAt" | "createdBy" | "audit"> & { id?: string }, by = CURRENT_USER) {
  const was = r.id ? state.rules.find((x) => x.id === r.id) : null;
  if (was) {
    const changes = ruleChanges(was, r);
    if (!changes.length) return was.id;
    /* ONE LINE PER THING CHANGED — typing a name is one entry, not one a letter. */
    const audit = [...was.audit];
    for (const change of changes) {
      const last = audit[audit.length - 1];
      if (last && last.by === by && last.at === NOW && last.change.split(":")[0] === change.split(":")[0]) audit.pop();
      audit.push({ at: NOW, by, change });
    }
    commit({ rules: state.rules.map((x) => (x.id === was.id ? { ...was, ...r, id: was.id, audit } : x)) });
    return was.id;
  }
  const id = `r${Date.now()}`;
  commit({ rules: [...state.rules, { ...r, id, createdAt: NOW, createdBy: by, audit: [{ at: NOW, by, change: "Rule created" }] }] });
  return id;
}
export function deleteRule(id: string) {
  const r = state.rules.find((x) => x.id === id) ?? null;
  commit({ rules: state.rules.filter((x) => x.id !== id) });
  return r;
}
export function restoreRule(r: SelectionRule) {
  commit({ rules: [...state.rules, r] });
}

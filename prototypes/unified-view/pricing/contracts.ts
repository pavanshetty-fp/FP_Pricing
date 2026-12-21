import * as React from "react";
import { DAY, NOW } from "./changeLog";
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
  the contract price, the standard price or a set overage price.

  THE USAGE LEDGER IS THE AUDIT (Yash, 2026-12-21) — every gallon a contract
  gives up is one ledger entry (delivered, reserved by an open order, or
  overage), with the balance left after it and the invoice it was billed on,
  so a contract reconciles line by line against its orders and invoices.

  A DELIVERY KEEPS ITS PRICE — an applied amendment takes effect from its
  date; entries before it keep the price they were drawn at.
*/

// -------------------------------------------------------------------- terms --

export type OverageRule = "block" | "contract" | "standard" | "set";
export const OVERAGE_LABEL: Record<OverageRule, string> = {
  block: "Block the order",
  contract: "Allow at contract price",
  standard: "Allow at standard price",
  set: "Allow at overage price",
};

export type ContractKind = "new" | "renewal" | "volume";
export const KIND_LABEL: Record<ContractKind, string> = { new: "New", renewal: "Renewal", volume: "Additional volume" };

export type AppliesTo = "customer" | "shiptos" | "assets";
export const APPLIES_LABEL: Record<AppliesTo, string> = { customer: "All ship-tos", shiptos: "Specific ship-tos", assets: "Specific assets" };

export type PriceBasis = "fixed" | "firm" | "index" | "costplus";
export const BASIS_LABEL: Record<PriceBasis, string> = { fixed: "Fixed", firm: "Firm · locked for the term", index: "Index-linked", costplus: "Cost-plus" };
/** Index-linked and cost-plus price off a recorded benchmark rate plus an adjustment (cost-plus: a margin). */
export const linked = (b: PriceBasis) => b === "index" || b === "costplus";
export const ADJUST_LABEL: Record<"index" | "costplus", string> = { index: "Index adjustment", costplus: "Margin" };

export type Determination = "agreed" | "deferred";
export const DETERMINATION_LABEL: Record<Determination, string> = { agreed: "Agreed", deferred: "Deferred" };

export type Comparison = "contract" | "higher" | "lower";
export const COMPARISON_LABEL: Record<Comparison, string> = {
  contract: "Contract price only",
  higher: "Higher of contract and OPIS Low + margin",
  lower: "Lower of contract and OPIS Low + margin",
};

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

export const BENCHMARKS = ["OPIS Low", "Market", "Custom"];
export const REVIEWER_ROLES = ["Pricing manager", "Finance", "Sales manager"];
export const WINDOWS = ["06:00 – 10:00", "10:00 – 14:00", "14:00 – 18:00", "Any time"];
export const DOC_KINDS = ["Signed contract", "Amendment", "Renewal", "Other"] as const;

export interface ProductTerm {
  productId: string;
  /** The rate — for index-linked and cost-plus, its benchmark rate plus the adjustment. */
  price: number;
  gallons: number;
  /** Index-linked and cost-plus: the product's recorded benchmark rate. */
  base?: number;
  /** Gallons delivered before the contract came into FleetPanda. */
  opening?: number;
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
  /** $/gal; 0 = included in the agreed rate. */
  freight: number;
  /** %; 0 = no separate tax charge. */
  tax: number;
  basis: PriceBasis;
  benchmark: string;
  /** Index-linked and cost-plus — the benchmark rate as recorded, the day it was read, and the adjustment (cost-plus: margin) on top. */
  refRate: number;
  refDate: number | null;
  adjustment: number;
  /** Gallons delivered before the contract came into FleetPanda (shared pool). */
  opening: number;
  /** "OPIS Low + margin" for the higher-of / lower-of comparison. */
  compareMargin: number;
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
  determination: Determination;
  comparison: Comparison;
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
  overagePrice?: Exclude<OverageRule, "block">;
}

export type BlockReason = "exhausted" | "monthly" | "pricing";
export const BLOCK_LABEL: Record<BlockReason, string> = { exhausted: "Allocation exhausted", monthly: "Monthly limit reached", pricing: "Pricing pending" };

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

/** The standard price an overage falls back to — the customer's usual price. */
export const standardPrice = (productId: string) => Math.round((2.95 + hash(`std${productId}`) * 0.6) * 10000) / 10000;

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
export function termsAt(c: Contract, t: number): Pick<Terms, "price" | "productTerms"> {
  let price = c.price;
  let productTerms = c.productTerms;
  const applied = c.updates.filter((u) => u.status === "applied" && u.type === "amend").sort((a, b) => b.effective - a.effective);
  for (const u of applied) {
    if (t >= u.effective) break;
    if (u.before?.price !== undefined) price = u.before.price;
    if (u.before?.productTerms !== undefined) productTerms = u.before.productTerms;
  }
  return { price, productTerms };
}
const priceFor = (c: Contract, productId: string, t: number) => {
  const x = termsAt(c, t);
  return c.split ? (x.productTerms.find((p) => p.productId === productId)?.price ?? x.price) : x.price;
};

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
  rates: Record<string, number>;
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
    const cands = orderFor(live, ruleFor(s.rules, line), s.priority, left);
    const lead = cands.find((c) => poolRoom(c, line.productId) > 0) ?? cands[0];
    /* A DEFERRED PRICE WAITS FOR ITS RATE — the order holds no gallons. */
    if (line.status === "open" && lead.determination === "deferred" && s.rates[line.id] === undefined) {
      blocked.push({ line, contractId: lead.id, reason: "pricing", available: Math.max(0, poolRoom(lead, line.productId)) });
      continue;
    }
    let need = line.gallons;
    let prev: string | null = null;
    let monthHit = false;
    const parts: LedgerEntry[] = [];
    for (const c of cands) {
      if (need <= 0) break;
      const pool = poolRoom(c, line.productId);
      const month = monthRoom(c, line.at);
      if (month < pool && month < need) monthHit = true;
      const n = Math.min(pool, month, need);
      if (n <= 0) continue;
      take(c, line, n);
      need -= n;
      const price = s.rates[line.id] ?? priceFor(c, line.productId, line.at);
      parts.push({ id: `${line.id}:${c.id}`, contractId: c.id, line, kind, gallons: n, price, balance: poolRoom(c, line.productId), from: prev, to: null });
      prev = c.id;
    }
    parts.forEach((p, i) => (p.to = parts[i + 1]?.contractId ?? null));
    if (need > 0) {
      /* NOTHING NEXT IN LINE — the last contract's overage rule decides. */
      const last = contracts.find((c) => c.id === (prev ?? cands[cands.length - 1].id))!;
      if (last.overage === "block") {
        /* THE WHOLE ORDER WAITS — none of it is drawn. */
        for (const p of parts) {
          const c = contracts.find((x) => x.id === p.contractId)!;
          take(c, line, -p.gallons);
        }
        blocked.push({ line, contractId: last.id, reason: monthHit ? "monthly" : "exhausted", available: line.gallons - need });
        continue;
      }
      if (parts.length) parts[parts.length - 1].to = last.id;
      parts.push({
        id: `${line.id}:${last.id}:over`,
        contractId: last.id,
        line,
        kind: "overage",
        gallons: need,
        price: last.overage === "contract" ? priceFor(last, line.productId, line.at) : last.overage === "set" ? last.overagePrice : standardPrice(line.productId),
        balance: 0,
        from: parts.length ? prev : null,
        to: null,
        overagePrice: last.overage,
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
  const fuel = c.split ? c.productTerms.reduce((s, p) => s + p.price * p.gallons, 0) : c.price * c.gallons;
  return Math.round((fuel + c.freight * c.gallons) * (1 + c.tax / 100) * 100) / 100;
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
function orderLine(p: { customerId: string; shiptoId: string; productId: string; at: number; gallons: number; status?: OrderLine["status"]; assetId?: string | null }): OrderLine {
  const status = p.status ?? "open";
  const l: OrderLine = { id: lineId(), orderId: String(orderNo), assetId: null, status, ...p, ...lineFields(`${orderNo}`, status === "delivered", p.gallons) };
  orderNo++;
  return l;
}

const USERS = ["Yash J", "Priya Nair", "Cody McLelland", "Deepika Jain"];

type Seed = Partial<Omit<Contract, "start" | "end">> & Pick<Contract, "customerId" | "productIds" | "price" | "gallons"> & { start: string; end: string; made: string };
const BLANK_TERMS: Omit<Terms, "price" | "gallons" | "start" | "end"> = {
  overage: "block",
  overagePrice: 0,
  alertAt: 80,
  monthlyLimit: 0,
  rollover: false,
  freight: 0,
  tax: 0,
  basis: "fixed",
  benchmark: "",
  refRate: 0,
  refDate: null,
  adjustment: 0,
  opening: 0,
  compareMargin: 0,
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
    determination: "agreed",
    comparison: "contract",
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
      customerId: "adamas", productIds: ["u87"], price: 2.615, gallons: 40000, start: "2026-07-01", end: "2026-12-31", made: "2026-06-24", overage: "contract",
      payment: { type: "budget", down: 20000, installments: 4, firstDue: day("2026-08-01") },
      payments: [{ id: "p1", at: day("2026-07-01"), amount: 20000, reference: "ACH 448812", by: "Priya Nair" }, { id: "p2", at: day("2026-08-03"), amount: 21150, reference: "ACH 451907", by: "Priya Nair" }],
    }),
    contract(1004, { customerId: "mustang", productIds: ["ddt"], price: 2.79, gallons: 30000, start: "2026-08-01", end: "2026-12-31", made: "2026-07-28", appliesTo: "shiptos", shiptoIds: mustangSts }),
    contract(1005, { customerId: "mustang", productIds: ["ddt"], price: 2.835, gallons: 45000, start: "2027-01-01", end: "2027-06-30", made: "2026-12-08", kind: "renewal", followsId: "ct1004", appliesTo: "shiptos", shiptoIds: mustangSts }),
    contract(1006, {
      customerId: "houma", productIds: ["mgo"], price: 3.12, gallons: 80000, start: "2026-10-01", end: "2027-09-30", made: "2026-09-22", overage: "standard",
      monthlyLimit: 12000, rollover: true, freight: 0.085, tax: 2.5, payment: { type: "deferred", down: 0, installments: 1, firstDue: null },
    }),
    contract(1007, { customerId: "magnolia", productIds: ["b20"], price: 3.04, gallons: 20000, start: "2026-08-15", end: "2027-02-28", made: "2026-08-10", overage: "standard" }),
    contract(1008, { customerId: "magnolia", productIds: ["b20"], price: 3.085, gallons: 20000, start: "2026-08-15", end: "2027-02-28", made: "2026-11-02", overage: "standard", kind: "volume", followsId: "ct1007" }),
    contract(1009, {
      customerId: "panhandle", productIds: ["lpg"], price: 1.92, gallons: 50000, start: "2026-10-01", end: "2027-04-30", made: "2026-09-15", overage: "set", overagePrice: 2.05,
      appliesTo: "assets", assetIds: panAssets.map((a) => a.id),
    }),
    contract(1010, { customerId: "east-tx", productIds: ["dct"], price: 2.88, gallons: 40000, start: "2026-06-01", end: "2026-11-30", made: "2026-05-26" }),
    contract(1011, {
      customerId: "red-stick", productIds: ["u87", "m89"], price: 2.71, gallons: 30000, start: "2026-09-01", end: "2027-02-28", made: "2026-08-25",
      split: true, opening: 1500, productTerms: [{ productId: "u87", price: 2.71, gallons: 20000, opening: 1500 }, { productId: "m89", price: 2.86, gallons: 10000 }],
    }),
    contract(1012, { customerId: "san-jacinto", productIds: ["ulsd"], price: 2.86, gallons: 35000, start: "2027-02-01", end: "2027-07-31", made: "2026-12-15", documents: [] }),
    contract(1013, {
      customerId: "gulf-south", productIds: ["ulsd"], price: 2.79, gallons: 45000, start: "2026-11-01", end: "2027-04-30", made: "2026-10-20",
      determination: "deferred", basis: "index", benchmark: "OPIS Low", refRate: 2.74, refDate: day("2026-10-20"), adjustment: 0.05, comparison: "lower", compareMargin: 0.08,
    }),
    contract(1014, { customerId: "hill-country", productIds: ["dct"], price: 2.83, gallons: 48000, start: "2026-10-01", end: "2027-03-31", made: "2026-09-25", monthlyLimit: 8000, market: "Houston" }),
  ];
  const onsiteSts = shiptosOfCustomer("onsite").slice(0, 4).map((s) => s.id);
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
  rates: Record<string, { price: number; by: string; at: number }>;
  ledger: LedgerEntry[];
  blocked: Blocked[];
  usage: Map<string, Usage>;
  invoices: Map<string, Invoice>;
}
type Base = Omit<State, "ledger" | "blocked" | "usage" | "invoices">;

function derive(b: Base): State {
  const rates = Object.fromEntries(Object.entries(b.rates).map(([k, v]) => [k, v.price]));
  const { ledger, blocked } = allocate(b.contracts, b.lines, { rules: b.rules, priority: b.priority, rates });
  return { ...b, ledger, blocked, usage: usageOf(b.contracts, ledger, blocked, b.priority), invoices: invoicesOf(b.lines, ledger) };
}

const start = seed();
let state: State = derive({
  ...start,
  priority: "ending",
  process: { requireReason: true, requireReview: true, reviewerRole: "Pricing manager", requireAck: true },
  rates: {},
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
  const live = state.contracts.filter((c) => covers(c, line) && isLive(c, t) && c.determination === "agreed");
  if (!live.length) return null;
  const left = (c: Contract) => state.usage.get(c.id)?.available ?? 0;
  const ranked = orderFor(live, ruleFor(state.rules, line), state.priority, left);
  const c = ranked.find((x) => left(x) > 0) ?? ranked[0];
  return { contract: c, price: priceFor(c, productId, t) };
}
export const rateOf = (lineId: string) => state.rates[lineId] ?? null;

// ---------------------------------------------------------- formatting --

const money4 = (n: number) => `$${n.toFixed(4)}`;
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
  freight: "freight",
  tax: "tax",
  basis: "price basis",
  benchmark: "benchmark",
  refRate: "reference rate",
  refDate: "reference date",
  adjustment: "adjustment",
  opening: "opening delivered",
  compareMargin: "comparison margin",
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
    case "refRate":
    case "adjustment":
    case "compareMargin":
      return money4(v as number);
    case "refDate":
      return fmtDay(v as number);
    case "opening":
      return `${(v as number).toLocaleString()} gal`;
    case "freight":
      return (v as number) ? `${money4(v as number)}/gal` : "Included";
    case "tax":
      return (v as number) ? `${v}%` : "None";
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
  const rates = Object.fromEntries(Object.entries(state.rates).map(([k, v]) => [k, v.price]));
  const out = allocate(state.contracts, [...state.lines, probe], { rules: state.rules, priority: state.priority, rates });
  const entries = out.ledger.filter((e) => e.line.id === "probe");
  const blocked = out.blocked.find((b) => b.line.id === "probe") ?? null;
  return { linked, rule, entries, blocked };
}

export function createOrder(o: OrderDraft, by = CURRENT_USER) {
  const line = orderLine({ ...o, status: "open" });
  line.fulfillment = o.fulfillment;
  line.window = o.window;
  commit({ lines: [...state.lines, line] });
  const blocked = state.blocked.find((b) => b.line.id === line.id) ?? null;
  const entries = state.ledger.filter((e) => e.line.id === line.id);
  for (const id of new Set([...entries.map((e) => e.contractId), ...(blocked ? [blocked.contractId] : [])])) {
    patchContract(id, (c) => log(c, by, blocked ? `Order ${line.orderId} blocked · ${BLOCK_LABEL[blocked.reason].toLowerCase()}` : `Order ${line.orderId} reserved · ${line.gallons.toLocaleString()} gal`));
  }
  return { line, blocked, entries };
}

export function proposeRate(lineId: string, price: number, by = CURRENT_USER) {
  const b = state.blocked.find((x) => x.line.id === lineId);
  commit({ rates: { ...state.rates, [lineId]: { price, by, at: NOW } } });
  if (b) patchContract(b.contractId, (c) => log(c, by, `Rate proposed for order ${b.line.orderId} · ${money4(price)}`));
}

// ------------------------------------------------------------------ settings --

export function setPriority(p: Priority) {
  commit({ priority: p });
}
export function setProcess(p: Process) {
  commit({ process: p });
}
export function saveRule(r: Omit<SelectionRule, "id" | "createdAt" | "createdBy" | "audit"> & { id?: string }, by = CURRENT_USER) {
  const was = r.id ? state.rules.find((x) => x.id === r.id) : null;
  if (was) {
    commit({ rules: state.rules.map((x) => (x.id === was.id ? { ...was, ...r, id: was.id, audit: [...was.audit, { at: NOW, by, change: "Rule changed" }] } : x)) });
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

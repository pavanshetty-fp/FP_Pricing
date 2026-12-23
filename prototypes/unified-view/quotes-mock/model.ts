import * as React from "react";
import { marginValue, type ConfigRow, type EntityMap } from "../pricing/changeLog";
import type { Fee } from "../pricing/fees";
import type { Tax } from "../pricing/taxes";
import {
  CUSTOMERS,
  PRODUCTS,
  productOf,
  shiptoOf,
  shiptosOfCustomer,
} from "../pricing/seed";

/*
  THE QUOTES MOCK (Yash, 2026-12-17) — the live Sales app's quote, priced
  from Pricing. A product added to a quote takes what Pricing has for that
  ship-to and product: rate type, market, base price, margins, taxes, fees,
  adders and freight. Anything Pricing does not have can be added — one of
  Pricing's own, or a custom one for this quote. Quote-wide fees and sales
  tax come from Fee setup and Tax setup.

  PRICE PARTS (price notices' Price parts, on a quote) say how each part
  reaches the customer: included in the price, or shown separately. Base
  price is never a part — it is the price.
*/

// ---------------------------------------------------------------- types --

export type Unit = "perGal" | "flat" | "percent";
export type Source = "pricing" | "custom";

/** A margin, tax, fee, adder, freight charge or sales tax on a quote. */
export interface Item {
  id: string;
  name: string;
  value: number;
  unit: Unit;
  source: Source;
  /** A range-based fee — its band is set by the gallons. */
  range?: boolean;
}

export type Kind =
  "margin" | "tax" | "fee" | "adder" | "freight" | "quoteFee" | "salesTax";
export const KIND_LABEL: Record<Kind, string> = {
  margin: "Margin",
  tax: "Tax",
  fee: "Fee",
  adder: "Adder",
  freight: "Freight",
  quoteFee: "Fee",
  salesTax: "Sales tax",
};

/** One column of the pricing table — a product (or, Multi-ship-to, a ship-to). */
export interface Column {
  key: string;
  shiptoId: string;
  productId: string;
  gallons: number | null;
  topOff: boolean;
  /** An entity id from Pricing, or CUSTOM. */
  rateType: string;
  market: string;
  base: number | null;
  margins: Item[];
  taxes: Item[];
  fees: Item[];
  adders: Item[];
  freight: Item[];
}
export const CUSTOM = "custom";

export type DeliveredBy = "fleetpanda" | "3pl";
export type Template = "single" | "multiProduct" | "multiShipto";
export const TEMPLATE_LABEL: Record<Template, string> = {
  single: "Single",
  multiProduct: "Multi-product",
  multiShipto: "Multi-ship-to",
};

/** The parts a quote can include in the price or show separately. */
export type Part =
  "margin" | "freight" | "adders" | "taxes" | "fees" | "quoteFees" | "salesTax";
export const PARTS: Part[] = [
  "margin",
  "freight",
  "adders",
  "taxes",
  "fees",
  "quoteFees",
  "salesTax",
];
export const PART_LABEL: Record<Part, string> = {
  margin: "Margin",
  freight: "Freight",
  adders: "Adders",
  taxes: "Taxes",
  fees: "Product fees",
  quoteFees: "Quote-wide fees",
  salesTax: "Sales tax",
};
export type ShowAs = "include" | "separate";
export const SHOW_AS: { value: ShowAs; label: string }[] = [
  { value: "include", label: "Include in price" },
  { value: "separate", label: "Show separately" },
];
export const DEFAULT_PARTS: Record<Part, ShowAs> = {
  margin: "include",
  freight: "include",
  adders: "include",
  taxes: "separate",
  fees: "separate",
  quoteFees: "separate",
  salesTax: "separate",
};

export type Stage = "Draft" | "Sent" | "Accepted";

export interface ActivityEntry {
  at: string;
  by: string;
  text: string;
}

export interface MockQuote {
  id: string;
  no: string;
  stage: Stage;
  deliveredBy: DeliveredBy;
  template: Template;
  customerId: string;
  /** Single and Multi-product: the one ship-to. */
  shiptoId: string;
  email: string;
  validThrough: string;
  deliveryDate: string;
  columns: Column[];
  quoteFees: Item[];
  salesTax: Item[];
  notes: string;
  parts: Record<Part, ShowAs>;
  emailSubject?: string;
  emailBody?: string;
  updatedAt: string;
  audit: ActivityEntry[];
}

// -------------------------------------------------------------- pricing --

/** What the Pricing module holds, read once per render. */
export interface PricingCtx {
  rows: ConfigRow[];
  tplRows: ConfigRow[];
  ents: EntityMap;
  fees: Fee[];
  taxes: Tax[];
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}
const r5 = (n: number) => Math.round(n * 100000) / 100000;

export const rateTypesOf = (ctx: PricingCtx) =>
  [...ctx.ents.values()].filter((e) => e.setting === "rateType");
export const marketsOf = (ctx: PricingCtx) =>
  [...ctx.ents.values()].filter((e) => e.setting === "market");
export const entName = (ctx: PricingCtx, id: string) =>
  id === CUSTOM ? "Custom" : (ctx.ents.get(id)?.name ?? "");

/** The Pricing record for a ship-to and product. */
export function rowOf(
  ctx: PricingCtx,
  by: DeliveredBy,
  shiptoId: string,
  productId: string,
): ConfigRow | undefined {
  const rows = by === "3pl" ? ctx.tplRows : ctx.rows;
  return rows.find(
    (r) => r.shiptoId === shiptoId && r.productId === productId && r.configured,
  );
}

/** The day's base for a rate type and market — the record's own when it is the record's pair. */
export function baseFor(
  _ctx: PricingCtx,
  row: ConfigRow | undefined,
  rateType: string,
  market: string,
  productId: string,
): number | null {
  if (!rateType || rateType === CUSTOM || !market) return null;
  if (row && row.rateType === rateType && row.market === market)
    return row.base;
  return r5(2.1 + hash(`${rateType}${market}${productId}`) * 1.3);
}

const fromEnt = (ctx: PricingCtx, id: string): Item | null => {
  const e = ctx.ents.get(id);
  return e
    ? {
        id: e.id,
        name: e.name,
        value: e.value ?? 0,
        unit: "perGal",
        source: "pricing",
      }
    : null;
};

let seq = 0;
export const newId = (p: string) => `${p}-${Date.now().toString(36)}-${++seq}`;

/** A new column, priced from Pricing as soon as it is added. */
export function columnFor(
  ctx: PricingCtx,
  by: DeliveredBy,
  shiptoId: string,
  productId: string,
  gallons: number | null = null,
): Column {
  const row =
    shiptoId && productId ? rowOf(ctx, by, shiptoId, productId) : undefined;
  const list = (ids: string[] | undefined) =>
    (ids ?? []).map((id) => fromEnt(ctx, id)).filter((x): x is Item => !!x);
  const freight: Item[] = row
    ? [
        {
          id: `fr-${row.id}`,
          name: "Freight",
          value: r5(0.03 + hash(`fr${row.id}`) * 0.12),
          unit: "perGal",
          source: "pricing",
        },
      ]
    : [];
  return {
    key: newId("col"),
    shiptoId,
    productId,
    gallons,
    topOff: false,
    rateType: row?.rateType ?? "",
    market: row?.market ?? "",
    base: row ? row.base : null,
    /* One typed $/gal in Pricing, not a named artifact (Yash, 2026-12-22). */
    margins:
      row && marginValue(row.margin)
        ? [{ id: `mg-${row.id}`, name: "Margin", value: marginValue(row.margin), unit: "perGal", source: "pricing" }]
        : [],
    taxes: row ? list(row.taxes) : [],
    fees: row ? list(row.fees) : [],
    adders: row ? list(row.adders) : [],
    freight,
  };
}

/** Pricing's own, to add from — per gallon. */
export function libraryOf(
  ctx: PricingCtx,
  kind: "margin" | "tax" | "fee" | "adder",
): Item[] {
  return [...ctx.ents.values()]
    .filter((e) => e.setting === kind)
    .map((e) => ({
      id: e.id,
      name: e.name,
      value: e.value ?? 0,
      unit: "perGal" as Unit,
      source: "pricing" as Source,
    }));
}

/** Fee setup's per-delivery fees — the quote-wide ones. */
export function quoteFeeLibrary(ctx: PricingCtx, gallons: number): Item[] {
  return ctx.fees
    .filter(
      (f) => f.active && f.amount.per === "delivery" && f.amount.unit === "$",
    )
    .map((f) => {
      const a = f.amount;
      const band =
        a.kind === "range"
          ? (a.bands.find(
              (b) => gallons >= b.from && (b.to === null || gallons <= b.to),
            ) ?? a.bands[a.bands.length - 1])
          : undefined;
      return {
        id: f.id,
        name: f.name,
        value: band ? band.rate : a.rate,
        unit: "flat" as Unit,
        source: "pricing" as Source,
        range: a.kind === "range",
      };
    });
}

const stateCode = (shiptoId: string) =>
  shiptoOf(shiptoId).address.split(", ").slice(-1)[0]?.trim() ?? "";

/** Tax setup's sales taxes for a ship-to's state. */
export function salesTaxLibrary(ctx: PricingCtx, shiptoId: string): Item[] {
  const st = shiptoId ? stateCode(shiptoId) : "";
  return ctx.taxes
    .filter(
      (t) =>
        t.active &&
        t.type === "sales" &&
        (!st ||
          t.jurisdiction.length === 0 ||
          t.jurisdiction.some((j) => j.state === "*" || j.state === st)),
    )
    .map((t) => ({
      id: t.id,
      name: t.name,
      value: t.rate,
      unit: "percent" as Unit,
      source: "pricing" as Source,
    }));
}

/** What a quote for this ship-to starts with — the always-on quote-wide fees and the state's sales tax. */
export function quoteChargesFor(
  ctx: PricingCtx,
  shiptoId: string,
): { quoteFees: Item[]; salesTax: Item[] } {
  const quoteFees = quoteFeeLibrary(ctx, 0).filter((f) => {
    const fee = ctx.fees.find((x) => x.id === f.id)!;
    return fee.when === "always" && !fee.review;
  });
  return {
    quoteFees: quoteFees.slice(0, 2),
    salesTax: salesTaxLibrary(ctx, shiptoId).slice(0, 1),
  };
}

// ------------------------------------------------------------ arithmetic --

export interface ColPrice {
  /** Gallons it is priced at — 1 while none are entered. */
  gal: number;
  galKnown: boolean;
  base: number;
  margin: number;
  freight: number;
  adders: number;
  before: number;
  taxes: number;
  fees: number;
  net: number;
  total: number;
  /** $/gal of each item, by id. */
  each: Map<string, number>;
  priced: boolean;
}

export function priceColumn(c: Column): ColPrice {
  const base = c.base ?? 0;
  const each = new Map<string, number>();
  const sum = (items: Item[], on: number) =>
    items.reduce((n, it) => {
      const v = it.unit === "percent" ? (on * it.value) / 100 : it.value;
      each.set(it.id, v);
      return n + v;
    }, 0);
  const margin = sum(c.margins, base);
  const freight = sum(c.freight, base);
  const adders = sum(c.adders, base);
  const before = base + margin + freight + adders;
  const taxes = sum(c.taxes, before);
  const fees = sum(c.fees, before);
  const net = before + taxes + fees;
  const galKnown = !c.topOff && (c.gallons ?? 0) > 0;
  const gal = galKnown ? c.gallons! : 1;
  return {
    gal,
    galKnown,
    base,
    margin,
    freight,
    adders,
    before,
    taxes,
    fees,
    net,
    total: net * gal,
    each,
    priced: c.base !== null,
  };
}

export interface QuotePrice {
  cols: ColPrice[];
  gallons: number;
  galKnown: boolean;
  products: number;
  quoteFees: { item: Item; amount: number }[];
  quoteFeesTotal: number;
  salesTax: { item: Item; amount: number }[];
  salesTaxTotal: number;
  total: number;
}

export function priceQuote(
  q: Pick<MockQuote, "columns" | "quoteFees" | "salesTax">,
): QuotePrice {
  const cols = q.columns.map(priceColumn);
  const gallons = cols.reduce((n, c) => n + c.gal, 0);
  const galKnown = cols.length > 0 && cols.every((c) => c.galKnown);
  const products = cols.reduce((n, c) => n + c.total, 0);
  const quoteFees = q.quoteFees.map((item) => ({
    item,
    amount:
      item.unit === "percent"
        ? (products * item.value) / 100
        : item.unit === "perGal"
          ? item.value * gallons
          : item.value,
  }));
  const quoteFeesTotal = quoteFees.reduce((n, f) => n + f.amount, 0);
  const salesTax = q.salesTax.map((item) => ({
    item,
    amount:
      item.unit === "percent"
        ? ((products + quoteFeesTotal) * item.value) / 100
        : item.value,
  }));
  const salesTaxTotal = salesTax.reduce((n, t) => n + t.amount, 0);
  return {
    cols,
    gallons,
    galKnown,
    products,
    quoteFees,
    quoteFeesTotal,
    salesTax,
    salesTaxTotal,
    total: products + quoteFeesTotal + salesTaxTotal,
  };
}

// ---------------------------------------------------------------- store --

let quotes: MockQuote[] = [];
let seeded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useMockQuotes(ctx: PricingCtx): MockQuote[] {
  if (!seeded) {
    seeded = true;
    quotes = seedQuotes(ctx);
  }
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => quotes,
  );
}

export const quoteById = (id: string) => quotes.find((q) => q.id === id);

export function updateQuote(id: string, patch: Partial<MockQuote>) {
  quotes = quotes.map((q) =>
    q.id === id ? { ...q, ...patch, updatedAt: new Date().toISOString() } : q,
  );
  emit();
}

export function addActivity(id: string, text: string) {
  const q = quoteById(id);
  if (!q) return;
  updateQuote(id, {
    audit: [{ at: new Date().toISOString(), by: ME, text }, ...q.audit],
  });
}

export const ME = "Yash J";

const dayKey = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const nextNo = () => `Q-2026-${quotes.length + 1}`;

export const contactEmail = (customerId: string) => {
  const c = CUSTOMERS.find((x) => x.id === customerId);
  return c
    ? `orders@${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`
    : "";
};

export function createQuote(): MockQuote {
  const q: MockQuote = {
    id: newId("qm"),
    no: nextNo(),
    stage: "Draft",
    deliveredBy: "fleetpanda",
    template: "single",
    customerId: "",
    shiptoId: "",
    email: "",
    validThrough: dayKey(30),
    deliveryDate: dayKey(0),
    columns: [],
    quoteFees: [],
    salesTax: [],
    notes: "",
    parts: { ...DEFAULT_PARTS },
    updatedAt: new Date().toISOString(),
    audit: [],
  };
  quotes = [q, ...quotes];
  emit();
  return q;
}

export function discardQuote(id: string) {
  quotes = quotes.filter((q) => q.id !== id);
  emit();
}

/* SAMPLE QUOTES — INVENTED, from Pricing's own records: each is a ship-to
   with configured products, so the prices are Pricing's. */
function seedQuotes(ctx: PricingCtx): MockQuote[] {
  const byShipto = new Map<string, ConfigRow[]>();
  for (const r of ctx.rows)
    if (r.configured)
      byShipto.set(r.shiptoId, [...(byShipto.get(r.shiptoId) ?? []), r]);
  /* One ship-to per customer, so the samples read as different accounts. */
  const seenCustomer = new Set<string>();
  const picks = [...byShipto.entries()]
    .filter(([, rs]) => rs.length >= 2)
    .filter(
      ([, rs]) =>
        !seenCustomer.has(rs[0].customerId) &&
        !!seenCustomer.add(rs[0].customerId),
    )
    .slice(0, 7);
  const plan: {
    template: Template;
    stage: Stage;
    gal: number[];
    valid: number;
    notes?: string;
  }[] = [
    {
      template: "single",
      stage: "Sent",
      gal: [6000],
      valid: 14,
      notes: "Deliveries Monday to Friday, 6 AM to 2 PM. Gate code 4417.",
    },
    { template: "multiProduct", stage: "Draft", gal: [4500, 1500], valid: 20 },
    { template: "single", stage: "Accepted", gal: [8000], valid: 7 },
    { template: "multiProduct", stage: "Sent", gal: [3000, 3000], valid: 10 },
    { template: "single", stage: "Draft", gal: [0], valid: 30 },
    { template: "multiShipto", stage: "Sent", gal: [2500, 2500], valid: 12 },
    { template: "single", stage: "Accepted", gal: [12000], valid: 3 },
  ];
  const out: MockQuote[] = [];
  picks.forEach(([shiptoId, rs], i) => {
    const p = plan[i % plan.length];
    const st = shiptoOf(shiptoId);
    let columns: Column[];
    if (p.template === "multiShipto") {
      const sts = shiptosOfCustomer(st.customerId)
        .filter((s) => rowOf(ctx, "fleetpanda", s.id, rs[0].productId))
        .slice(0, 2);
      columns = (sts.length ? sts : [st]).map((s, j) =>
        columnFor(
          ctx,
          "fleetpanda",
          s.id,
          rs[0].productId,
          p.gal[j] ?? p.gal[0],
        ),
      );
    } else {
      const n = p.template === "multiProduct" ? 2 : 1;
      columns = rs
        .slice(0, n)
        .map((r, j) =>
          columnFor(ctx, "fleetpanda", shiptoId, r.productId, p.gal[j] || null),
        );
    }
    const at = new Date(Date.now() - (i + 1) * 86400000 * 0.7).toISOString();
    out.push({
      id: `qm-seed-${i}`,
      no: `Q-2026-${picks.length - i}`,
      stage: p.stage,
      deliveredBy: "fleetpanda",
      template: p.template,
      customerId: st.customerId,
      shiptoId,
      email: contactEmail(st.customerId),
      validThrough: dayKey(p.valid),
      deliveryDate: dayKey(2),
      columns,
      ...quoteChargesFor(ctx, shiptoId),
      notes: p.notes ?? "",
      parts: { ...DEFAULT_PARTS },
      updatedAt: at,
      audit: [
        ...(p.stage !== "Draft"
          ? [
              {
                at,
                by: ME,
                text: `Quote Q-2026-${picks.length - i} shared for customer review`,
              },
            ]
          : []),
        { at, by: ME, text: `Quote Q-2026-${picks.length - i} created` },
      ],
    });
  });
  return out;
}

// ------------------------------------------------------------- readers --

export const productName = (id: string) =>
  id ? (productOf(id)?.name ?? id) : "";
export const customerName = (id: string) =>
  CUSTOMERS.find((c) => c.id === id)?.name ?? "";
export const shiptoName = (id: string) =>
  id ? (shiptoOf(id)?.name ?? "") : "";
export const shiptoAddress = (id: string) =>
  id ? (shiptoOf(id)?.address ?? "") : "";
export { CUSTOMERS, PRODUCTS, shiptosOfCustomer };

export const RATE = (n: number) => `$${n.toFixed(5)}`;
export const MONEY = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const printDate = (key: string) => {
  if (!key) return "—";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};
export const unitText = (it: Item) =>
  it.unit === "percent"
    ? `${it.value} %`
    : it.unit === "flat"
      ? `${it.value} $`
      : `${it.value} /gal`;

/** A range fee from Fee setup takes the band the quote's gallons fall in. */
export function withBands(ctx: PricingCtx, q: MockQuote): MockQuote {
  if (!q.quoteFees.some((f) => f.range && f.source === "pricing")) return q;
  const gal = q.columns.reduce(
    (n, c) => n + (!c.topOff && (c.gallons ?? 0) > 0 ? c.gallons! : 0),
    0,
  );
  const lib = new Map(quoteFeeLibrary(ctx, gal).map((f) => [f.id, f.value]));
  return {
    ...q,
    quoteFees: q.quoteFees.map((f) =>
      f.range && f.source === "pricing" && lib.has(f.id)
        ? { ...f, value: lib.get(f.id)! }
        : f,
    ),
  };
}

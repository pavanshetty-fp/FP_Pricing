import * as React from "react";
import { DAY, NOW, passes, readSetting, type ConfigRow, type EntityMap } from "./changeLog";
import { ASSUMED_GALLONS, basisFrom, loadCosts, type Basis, type QuantityRow, type QuantityTemplate } from "./noticeQuantity";
import { VENDOR_RATE_ID } from "./vendorPricing";
import { customerIn, useTenant } from "./tenant";
import { CATEGORIES, CUSTOMERS, PRODUCTS, SHIPTOS, customerOf, productOf, shiptoOf, shiptosOfCustomer, type Contact } from "./seed";

/*
  PRICE NOTICES (Yash, 2026-12-15) — built from the approved mock
  (fp-mockups.vercel.app/price-notices), which wins over the PM's PRD where
  they differ.

  A NOTICE RULE says who gets today's price, when, and in which template. At
  each send time the engine reads every scoped ship-to × product from Pricing
  configuration and builds one email per recipient:
  · a customer-level recipient gets one email with every scoped ship-to;
  · a ship-to recipient gets one email with the ship-tos they are on.

  THE PRICE IS THE ENGINE'S (PRD §1). Base + margin + fee + tax + adders −
  discount, exactly as Pricing configuration holds it, plus freight. Nobody
  edits it before it goes out. A template only says how it is shown.

  A LINE IS LEFT OUT, never sent blank, zero or stale:
  · held — it matches an active hold (rate type × market × product);
  · no pricing set up — the ship-to × product is unconfigured;
  · no base price today — the rate type's feed did not arrive;
  · base price not updated today — only yesterday's price is there.
  An email whose every line is left out is not sent.

  FREIGHT AND FEES ARE FOR A LOAD (Yash, 2026-12-23) — the rule's quantity
  template (or its own quantity) says how many gallons, from which benchmark
  terminal; see noticeQuantity.ts. The base price never depends on it.

  SAMPLE: which lines miss their base price is drawn per day.
*/

// ------------------------------------------------------------------ types --

export type Part = "margin" | "fee" | "tax" | "freight" | "adders";
export const PARTS: Part[] = ["margin", "fee", "tax", "freight", "adders"];
export const PART_LABEL: Record<Part, string> = { margin: "Margin", fee: "Fee", tax: "Taxes", freight: "Freight", adders: "Adders" };
/** Include in base price (folded into Price) · Show separately (its own
 *  column) · Not shown (not charged in what the email quotes). */
export type PartMode = "separate" | "include" | "hide";
export const MODE_LABEL: Record<PartMode, string> = { include: "Include in base price", separate: "Show separately", hide: "Not shown" };

export interface NoticeTemplate {
  id: string;
  name: string;
  isDefault?: boolean;
  /** Made inside a notice rule — that rule edits it in place. */
  custom?: boolean;
  parts: Record<Part, PartMode>;
  feeColumns: "one" | "each";
  taxColumns: "one" | "each";
  /** Decimal places; null = the tenant's setting. */
  decimals: number | null;
  subject: string;
  /** The logo's file name; null = no logo. */
  logo: string | null;
  /** An uploaded logo's image (a data URL); none = the tenant's mark. */
  logoSrc?: string | null;
  /** "PNG · 47 KB" — what the upload row reads. */
  logoMeta?: string;
  disclaimers: string;
  editedAt: number;
  editedBy: string;
}

export const TENANT_DECIMALS = 4;
export const SUBJECT_VARS = ["{Customer}", "{Date}", "{Ship-to}"];

export const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Monday first, the way a week is read. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** One row of a rule's schedule: on these days, at these times (ship-to
 *  local time). A day sits in one row at most, so weekdays can send at 6 AM
 *  and 2 PM while Saturday sends once. */
export interface SendSlot {
  days: number[];
  /** "HH:MM". */
  times: string[];
  /** Picked day by day, not as Weekdays / Weekends / All days. */
  custom?: boolean;
}

/** The day sets a row is usually one of; anything else is Custom. */
export const DAY_PRESETS: Record<string, number[]> = { Weekdays: [1, 2, 3, 4, 5], Weekends: [0, 6], "All days": [0, 1, 2, 3, 4, 5, 6] };

/** "Weekdays", "Weekends", "All days", or the days by name. */
export function daysLabel(days: number[]): string {
  const k = [...days].sort().join();
  if (k === "0,1,2,3,4,5,6") return "All days";
  if (k === "1,2,3,4,5") return "Weekdays";
  if (k === "0,6") return "Weekends";
  if (days.length === 1) return WEEKDAY_NAME[days[0]];
  return WEEK_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAY[d]).join(", ") || "No days";
}

/** One customer in a rule's scope. Empty lists mean all. */
export interface ScopeRow {
  customerId: string;
  /** null = all ship-tos, including new ones. */
  shiptoIds: string[] | null;
  categoryIds: string[];
  /** null = all products (in the categories picked). */
  productIds: string[] | null;
  /** PRICING SOURCE (Yash, 2026-12-17) — the prices the email carries for
   *  this customer and its ship-tos: first party (the default) or 3PL. */
  source?: NoticeSource;
}
export type NoticeSource = "first" | "3pl";
export const NOTICE_SOURCES: { key: NoticeSource; label: string }[] = [
  { key: "first", label: "First party" },
  { key: "3pl", label: "3PL" },
];

export interface Audit {
  at: number;
  by: string;
  changes: string[];
}

export interface NoticeRule {
  id: string;
  code: string;
  name: string;
  active: boolean;
  scope: ScopeRow[];
  schedule: SendSlot[];
  holidays: string[];
  templateId: string;
  /** null = Custom: one quantity and terminal, below, for every product. */
  quantityTemplateId: string | null;
  /** With a template: what a product it has no row for is priced at. */
  quantity: Basis;
  createdAt: number;
  audit: Audit[];
}

export interface Recipient {
  id: string;
  customerId: string;
  /** null = customer level: every ship-to the rule covers. */
  shiptoId: string | null;
  name: string;
  email: string;
  phone: string;
}

export interface Hold {
  id: string;
  /** Empty = all. */
  rateTypes: string[];
  markets: string[];
  products: string[];
  lasts: "nextUpdate" | "removed";
  reason: string;
  addedAt: number;
  addedBy: string;
  status: "active" | "approved" | "removed";
}

export type Trigger = "scheduled" | "sendNow" | "approved";
export const TRIGGER_LABEL: Record<Trigger, string> = { scheduled: "Scheduled", sendNow: "Send now", approved: "Hold approved" };

export interface PriceLine {
  rowId: string;
  shiptoId: string;
  productId: string;
  base: number;
  /** Net of the record's discount. */
  margin: number;
  fees: { name: string; value: number }[];
  taxes: { name: string; value: number }[];
  /** PASSED THROUGH — the vendor's figure, known only on the order. */
  onOrder?: { fee: boolean; tax: boolean; freight?: boolean };
  freight: number;
  /** No rate for this load — put in on the order. */
  freightQuoted?: boolean;
  adders: number;
  total: number;
  /** The load it is priced for. */
  basis: Basis;
}

export type SkipReason = "noPricing" | "noBase" | "vendor" | "stale";
export const SKIP_LABEL: Record<SkipReason, string> = {
  noPricing: "No pricing set up",
  noBase: "No base price today",
  /* VENDOR PRICING HAS NO BASE PRICE (Yash with Akshay, 2026-12-17) — the
     vendor gives it on the order, so the line is left out like one with no
     base price. */
  vendor: "Vendor pricing, no base price",
  stale: "Base price not updated today",
};

export interface LeftOut {
  rowId: string;
  shiptoId: string;
  productId: string;
  reason: SkipReason | "held";
  holdId?: string;
}

export interface EmailSection {
  shiptoId: string;
  rep: Contact;
  lines: PriceLine[];
}

export type EmailStatus = "delivered" | "failed" | "noRecipient";
export const EMAIL_STATUS_LABEL: Record<EmailStatus, string> = { delivered: "Delivered", failed: "Failed", noRecipient: "No recipient" };

/** One email exactly as it went out — the template is copied in, so a later
 *  template edit never changes what the customer was sent. */
export interface NoticeEmail {
  id: string;
  sendId: string;
  ruleId: string;
  at: number;
  customerId: string;
  to: string[];
  subject: string;
  sections: EmailSection[];
  template: NoticeTemplate;
  status: EmailStatus;
}

export interface Send {
  id: string;
  ruleId: string;
  at: number;
  trigger: Trigger;
  by?: string;
  /** Built once at send time and kept. Empty while scheduled. */
  emails: NoticeEmail[];
  leftOut: LeftOut[];
  shiptos: number;
  /** Built — even when it came out empty (a tenant with none of the rule's
   *  customers), so it is never built again. */
  built?: boolean;
}

// ------------------------------------------------------------------ helpers --

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}
const dayKey = (t: number) => new Date(t).toDateString();
export const atTime = (day: number, hhmm: string) => {
  const d = new Date(day);
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
export const fmtTime = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const fmtClock = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const fmtDay = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** The times the rule sends on the day of `t`. */
export const timesOn = (rule: NoticeRule, t: number): string[] => rule.schedule.find((s) => s.days.includes(new Date(t).getDay()))?.times ?? [];
export const sendsOn = (rule: NoticeRule, t: number) => timesOn(rule, t).length > 0;

export const slotTimes = (s: SendSlot) => [...s.times].sort().map(fmtTime).join(" · ");
/** The whole schedule in a line: "Weekdays 6:00 AM · 2:00 PM; Saturday 8:00 AM". */
export const scheduleText = (r: NoticeRule) => r.schedule.map((s) => `${daysLabel(s.days)} ${slotTimes(s)}`).join("; ");

/** The next time the rule sends, from now. */
export function nextSend(rule: NoticeRule, from = NOW): number | null {
  if (!rule.active) return null;
  for (let d = 0; d < 8; d++) {
    const day = from + d * DAY;
    if (!sendsOn(rule, day)) continue;
    const ts = timesOn(rule, day).map((t) => atTime(day, t)).filter((t) => t > from).sort((a, b) => a - b);
    if (ts.length) return ts[0];
  }
  return null;
}

// -------------------------------------------------------------- the scope --

export const scopeShiptos = (s: ScopeRow) => (s.shiptoIds === null ? shiptosOfCustomer(s.customerId).map((x) => x.id) : s.shiptoIds);
export const scopeProducts = (s: ScopeRow) =>
  s.productIds ?? PRODUCTS.filter((p) => !s.categoryIds.length || s.categoryIds.includes(p.categoryId)).map((p) => p.id);

/** The configuration rows a rule covers. */
export function rowsOf(rule: Pick<NoticeRule, "scope">, rows: ConfigRow[]): ConfigRow[] {
  const out: ConfigRow[] = [];
  for (const s of rule.scope) {
    const st = new Set(scopeShiptos(s));
    const pr = new Set(scopeProducts(s));
    const tpl = s.source === "3pl";
    for (const r of rows) if ((r.channel === "3pl") === tpl && r.customerId === s.customerId && st.has(r.shiptoId) && pr.has(r.productId)) out.push(r);
  }
  return out;
}

// ------------------------------------------------------------- the engine --

export const holdMatches = (h: Hold, r: ConfigRow) =>
  h.status === "active" &&
  (!h.rateTypes.length || h.rateTypes.includes(r.rateType)) &&
  (!h.markets.length || h.markets.includes(r.market)) &&
  (!h.products.length || h.products.includes(r.productId));

/** Why a configured row has no price to send today, if it has none. */
function missingBase(r: ConfigRow, t: number): SkipReason | null {
  const h = hash(`np${r.id}${dayKey(t)}`);
  if (h < 0.012) return "noBase";
  if (h < 0.02) return "stale";
  return null;
}

/** The line as the Pricing engine prices it at `t`. Today is the
 *  configuration's own base; an earlier day carries that day's move. */
export function priceLine(r: ConfigRow, ents: EntityMap, t: number, basis: Basis): PriceLine {
  const today = dayKey(t) === dayKey(NOW);
  const base = today ? r.base : r.base + Math.round((hash(`bm${r.id}${dayKey(t)}`) - 0.5) * 600) / 10000;
  const margin = readSetting(r, "margin", ents).value - r.discount;
  const onOrder = { fee: passes(r, "fee"), tax: passes(r, "tax"), freight: passes(r, "freight") };
  const load = loadCosts(r, ents, basis, t);
  /* ONE CHARGE PER FEE — a fee already in the configured price is not billed
     again for the load. */
  const own = r.fees.map((id) => ({ name: ents.get(id)?.name ?? id, value: ents.get(id)?.value ?? 0 }));
  const named = new Set(own.map((f) => f.name.toLowerCase()));
  const fees = onOrder.fee ? [] : [...own, ...load.fees.filter((f) => !named.has(f.name.toLowerCase()))];
  const taxes = (onOrder.tax ? [] : r.taxes).map((id) => ({ name: ents.get(id)?.name ?? id, value: ents.get(id)?.value ?? 0 }));
  const adders = readSetting(r, "adder", ents).value;
  const freight = onOrder.freight ? 0 : load.freight;
  const total = base + margin + fees.reduce((n, f) => n + f.value, 0) + taxes.reduce((n, x) => n + x.value, 0) + adders + freight;
  return { rowId: r.id, shiptoId: r.shiptoId, productId: r.productId, base, margin, fees, taxes, onOrder: onOrder.fee || onOrder.tax || onOrder.freight ? onOrder : undefined, freight, freightQuoted: (!onOrder.freight && load.quoted) || undefined, adders, total, basis };
}

type Quantity = Pick<NoticeRule, "quantityTemplateId" | "quantity">;
/** The load a rule prices a product at. */
export const basisOf = (rule: Quantity, productId: string): Basis => {
  const tpl = rule.quantityTemplateId ? quantityTemplateOf(rule.quantityTemplateId) : undefined;
  return tpl ? basisFrom(tpl, productId, rule.quantity) : { gallons: rule.quantity.gallons || ASSUMED_GALLONS, terminal: rule.quantity.terminal };
};
/** The products a rule prices — the configured ones in its scope. */
export const pricedProducts = (rule: Pick<NoticeRule, "scope">, rows: ConfigRow[]) => [...new Set(rowsOf(rule, rows).filter((r) => r.configured).map((r) => r.productId))];

export interface RunResult {
  lines: PriceLine[];
  leftOut: LeftOut[];
}

export function runRule(rule: Pick<NoticeRule, "scope"> & Quantity, rows: ConfigRow[], ents: EntityMap, holds: Hold[], t: number): RunResult {
  const lines: PriceLine[] = [];
  const leftOut: LeftOut[] = [];
  for (const r of rowsOf(rule, rows)) {
    const base = { rowId: r.id, shiptoId: r.shiptoId, productId: r.productId };
    if (!r.configured) {
      leftOut.push({ ...base, reason: "noPricing" });
      continue;
    }
    const hold = holds.find((h) => holdMatches(h, r));
    if (hold) {
      leftOut.push({ ...base, reason: "held", holdId: hold.id });
      continue;
    }
    if (r.rateType === VENDOR_RATE_ID) {
      leftOut.push({ ...base, reason: "vendor" });
      continue;
    }
    const miss = missingBase(r, t);
    if (miss) {
      leftOut.push({ ...base, reason: miss });
      continue;
    }
    lines.push(priceLine(r, ents, t, basisOf(rule, r.productId)));
  }
  return { lines, leftOut };
}

/** The sales rep on a ship-to's section: its override, else the customer's. */
export const repOf = (shiptoId: string, overrides: Record<string, Contact>) => overrides[shiptoId] ?? customerOf(shiptoOf(shiptoId).customerId).salesperson;

export function subjectOf(tpl: NoticeTemplate, customerId: string, t: number, shiptoId?: string) {
  return tpl.subject
    .replaceAll("{Customer}", customerOf(customerId).name)
    .replaceAll("{Date}", new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }))
    .replaceAll("{Ship-to}", shiptoId ? shiptoOf(shiptoId).name : customerOf(customerId).name);
}

/** The emails a run makes — one per recipient address — and the ship-tos
 *  with priced lines but nobody to send them to. */
export function emailsOf(
  rule: NoticeRule,
  run: RunResult,
  ctx: { recipients: Recipient[]; template: NoticeTemplate; overrides: Record<string, Contact>; sendId: string; t: number }
): NoticeEmail[] {
  const byShipto = new Map<string, PriceLine[]>();
  for (const l of run.lines) byShipto.set(l.shiptoId, [...(byShipto.get(l.shiptoId) ?? []), l]);
  const section = (id: string): EmailSection => ({ shiptoId: id, rep: repOf(id, ctx.overrides), lines: byShipto.get(id)! });
  const out: NoticeEmail[] = [];
  const make = (customerId: string, to: string[], shiptoIds: string[], key: string, status: EmailStatus): NoticeEmail => ({
    id: `${ctx.sendId}:${key}`,
    sendId: ctx.sendId,
    ruleId: rule.id,
    at: ctx.t,
    customerId,
    to,
    subject: subjectOf(ctx.template, customerId, ctx.t, shiptoIds.length === 1 ? shiptoIds[0] : undefined),
    sections: shiptoIds.map(section),
    template: ctx.template,
    status,
  });
  for (const s of rule.scope) {
    const ids = scopeShiptos(s).filter((id) => byShipto.has(id));
    if (!ids.length) continue;
    const recips = ctx.recipients.filter((r) => r.customerId === s.customerId);
    const covered = new Set<string>();
    /* ONE EMAIL TO THE CUSTOMER'S CONTACTS, every ship-to in it. */
    const top = recips.filter((r) => r.shiptoId === null);
    if (top.length) {
      ids.forEach((id) => covered.add(id));
      const to = top.map((r) => r.email);
      out.push(make(s.customerId, to, ids, `c-${s.customerId}`, hash(`b${ctx.sendId}${to[0]}`) < 0.015 ? "failed" : "delivered"));
    }
    /* ONE EMAIL PER SHIP-TO CONTACT, with the ship-tos they are on. */
    const byEmail = new Map<string, string[]>();
    for (const r of recips) if (r.shiptoId && ids.includes(r.shiptoId)) byEmail.set(r.email, [...(byEmail.get(r.email) ?? []), r.shiptoId]);
    for (const [email, sts] of byEmail) {
      sts.forEach((id) => covered.add(id));
      out.push(make(s.customerId, [email], sts, `s-${email}`, hash(`b${ctx.sendId}${email}`) < 0.015 ? "failed" : "delivered"));
    }
    /* A PRICED SHIP-TO NOBODY GETS — said in the delivery log, never dropped. */
    for (const id of ids) if (!covered.has(id)) out.push(make(s.customerId, [], [id], `n-${id}`, "noRecipient"));
  }
  return out;
}

/** Ship-tos a rule covers that no recipient reaches. */
export function missingRecipients(rule: NoticeRule, recipients: Recipient[]): string[] {
  const out: string[] = [];
  for (const s of rule.scope) {
    const recips = recipients.filter((r) => r.customerId === s.customerId);
    if (recips.some((r) => r.shiptoId === null)) continue;
    const reached = new Set(recips.map((r) => r.shiptoId));
    for (const id of scopeShiptos(s)) if (!reached.has(id)) out.push(id);
  }
  return out;
}

// ------------------------------------------------------------------- seed --

const T = (hh: number, mm = 0) => `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
const cat = (name: string) => CATEGORIES.find((c) => c.name === name)!.id;
const all = (customerId: string, categoryIds: string[] = []): ScopeRow => ({ customerId, shiptoIds: null, categoryIds, productIds: null });

const TEMPLATES: NoticeTemplate[] = [
  {
    id: "tpl-standard",
    name: "Standard",
    isDefault: true,
    parts: { margin: "separate", fee: "separate", tax: "separate", freight: "separate", adders: "separate" },
    feeColumns: "one",
    taxColumns: "one",
    decimals: null,
    subject: "Today's pricing for {Customer}",
    logo: "fleetpanda-fuels-logo.png",
    disclaimers:
      "This email and any attachments may contain privileged and confidential information. If you received it in error, please tell the sender and delete it.\nFreight is an estimate based on source point and delivery location, and may change with terminal outages and operations.\nDue to market volatility, prices are subject to change at any time.",
    editedAt: NOW - 36 * DAY,
    editedBy: "Yash J",
  },
  {
    id: "tpl-all-in",
    name: "All-in price",
    parts: { margin: "include", fee: "include", tax: "include", freight: "include", adders: "include" },
    feeColumns: "one",
    taxColumns: "one",
    decimals: null,
    subject: "Your price today — {Customer}",
    logo: "fleetpanda-fuels-logo.png",
    disclaimers: "Due to market volatility, prices are subject to change at any time.",
    editedAt: NOW - 42 * DAY,
    editedBy: "Anna L",
  },
  {
    id: "tpl-freight",
    name: "Freight separate",
    parts: { margin: "include", fee: "include", tax: "separate", freight: "separate", adders: "include" },
    feeColumns: "one",
    taxColumns: "each",
    decimals: 5,
    subject: "Today's pricing for {Customer}",
    logo: "fleetpanda-fuels-logo.png",
    disclaimers: "Freight is an estimate based on source point and delivery location, and may change with terminal outages and operations.",
    editedAt: NOW - 42 * DAY,
    editedBy: "Anna L",
  },
  {
    id: "tpl-before-tax",
    name: "Price before tax",
    parts: { margin: "include", fee: "include", tax: "hide", freight: "hide", adders: "include" },
    feeColumns: "one",
    taxColumns: "one",
    decimals: null,
    subject: "Today's pricing for {Customer}",
    logo: "fleetpanda-fuels-logo.png",
    disclaimers: "Due to market volatility, prices are subject to change at any time.",
    editedAt: NOW - 64 * DAY,
    editedBy: "Abby M",
  },
];

/* QUANTITY TEMPLATES — the load each product is priced for. */
const qrow = (category: string, gallons: number, terminal: string, productIds: string[] | null = null): QuantityRow => ({ categoryId: cat(category), productIds, gallons, terminal });
const QUANTITY_TEMPLATES: QuantityTemplate[] = [
  {
    id: "qt-tank-wagon",
    name: "Tank wagon loads",
    rows: [qrow("Diesel", 1000, "Pasadena terminal"), qrow("Gasoline", 5000, "Pasadena terminal")],
    editedAt: NOW - 12 * DAY,
    editedBy: "Yash J",
  },
  {
    id: "qt-mixed",
    name: "Mixed loads",
    rows: [qrow("Diesel", 2500, "Port Fourchon terminal"), qrow("Gasoline", 5000, "", ["u87", "u87e"]), qrow("Gasoline", 2500, "Houma terminal", ["p91", "p93"])],
    editedAt: NOW - 20 * DAY,
    editedBy: "Anna L",
  },
  {
    id: "qt-transport",
    name: "Transport loads",
    rows: [qrow("Diesel", 7500, "Odessa terminal")],
    editedAt: NOW - 31 * DAY,
    editedBy: "Abby M",
  },
];
/** Each seeded rule's quantity: a template, or its own. */
const QUANTITY_OF: Record<string, Pick<NoticeRule, "quantityTemplateId"> & Partial<Pick<NoticeRule, "quantity">>> = {
  "pn-1001": { quantityTemplateId: "qt-mixed" },
  "pn-1002": { quantityTemplateId: "qt-transport" },
  "pn-1004": { quantityTemplateId: "qt-tank-wagon" },
  "pn-1005": { quantityTemplateId: "qt-tank-wagon" },
  "pn-1006": { quantityTemplateId: null, quantity: { gallons: 2500, terminal: "Natchez terminal" } },
  "pn-1008": { quantityTemplateId: "qt-mixed", quantity: { gallons: 1000, terminal: "Houma terminal" } },
  "pn-1009": { quantityTemplateId: null, quantity: { gallons: 5000, terminal: "" } },
  "pn-1010": { quantityTemplateId: null, quantity: { gallons: 1000, terminal: "Morgan City terminal" } },
};

const audit0 = (at: number, by: string): Audit[] => [{ at, by, changes: ["Created"] }];

/** A rule's own quantity before anyone sets it. */
export const BLANK_QUANTITY: Basis = { gallons: ASSUMED_GALLONS, terminal: "" };

const RULES: NoticeRule[] = ([
  { id: "pn-1001", code: "PN-1001", name: "OnSite daily diesel", scope: [all("onsite", [cat("Diesel")])], schedule: [{ days: WEEKDAYS, times: [T(18)] }], templateId: "tpl-standard" },
  { id: "pn-1002", code: "PN-1002", name: "Frac sites — midnight", scope: [all("adamas", [cat("Diesel")]), all("permian", [cat("Diesel")])], schedule: [{ days: ALL_DAYS, times: [T(0)] }], templateId: "tpl-standard" },
  { id: "pn-1004", code: "PN-1004", name: "Gulf Coast fleet — twice daily", scope: [all("gulf")], schedule: [{ days: WEEKDAYS, times: [T(8), T(20)] }], templateId: "tpl-standard" },
  { id: "pn-1005", code: "PN-1005", name: "Gulf Coast gasoline — morning", scope: [all("gulf", [cat("Gasoline")])], schedule: [{ days: WEEKDAYS, times: [T(7)] }], templateId: "tpl-all-in" },
  { id: "pn-1006", code: "PN-1006", name: "Regional dyed diesel", scope: ["redriver", "delta-ag", "natchez"].map((c) => ({ customerId: c, shiptoIds: null, categoryIds: [cat("Diesel")], productIds: ["ddt", "ddb", "dob"] })), schedule: [{ days: ALL_DAYS, times: [T(20, 30)] }], templateId: "tpl-freight" },
  { id: "pn-1008", code: "PN-1008", name: "Bayou all products", scope: [all("bayou")], schedule: [{ days: WEEKDAYS, times: [T(8, 30)] }], templateId: "tpl-standard" },
  { id: "pn-1009", code: "PN-1009", name: "Lone Star gasoline", scope: [all("lonestar", [cat("Gasoline")])], schedule: [{ days: WEEKDAYS, times: [T(6, 30), T(14)] }, { days: [6], times: [T(8)] }], templateId: "tpl-before-tax" },
  { id: "pn-1010", code: "PN-1010", name: "Marine & coastal", scope: [all("pelican"), all("coastal")], schedule: [{ days: WEEKDAYS, times: [T(9, 45)] }], templateId: "tpl-standard" },
] as (Pick<NoticeRule, "id" | "code" | "name" | "scope" | "schedule" | "templateId">)[]).map((r, i): NoticeRule => ({ ...r, quantity: BLANK_QUANTITY, ...QUANTITY_OF[r.id], active: true, holidays: ["Christmas Day", "Thanksgiving Day"], createdAt: NOW - (90 - i * 6) * DAY, audit: audit0(NOW - (90 - i * 6) * DAY, i % 2 ? "Anna L" : "Yash J") }));

const FIRST = ["Nora", "Marcus", "Kim", "Monica", "Tasha", "Trent", "Hank", "Luis", "Avery", "Glen", "Rosa", "Rhett", "Dana", "Leon", "Carla", "Wade", "Jesse", "Abby"];
const LAST = ["Nunez", "Tran", "Landry", "Pruitt", "Garza", "Castillo", "Guidry", "Keller", "Fontenot", "Ortiz", "Moss", "Broussard", "Holloway", "Boudreaux"];
const domainOf = (customerId: string) => `${customerOf(customerId).name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14)}.com`;
const person = (seed: string, customerId: string) => {
  const f = FIRST[Math.floor(hash(`f${seed}`) * FIRST.length)];
  const l = LAST[Math.floor(hash(`l${seed}`) * LAST.length)];
  const area = ["337", "409", "432", "936", "225", "512"][Math.floor(hash(`a${seed}`) * 6)];
  return { name: `${f} ${l}`, email: `${f[0].toLowerCase()}${l.toLowerCase()}@${domainOf(customerId)}`, phone: `(${area}) 555-0${String(Math.floor(hash(`p${seed}`) * 999)).padStart(3, "0")}` };
};

/* RECIPIENTS — two customer contacts for most customers, one or two per
   ship-to; Lone Star, Marine & coastal and Regional dyed diesel each have a
   few ship-tos with nobody (the mock's "missing"). */
function seedRecipients(): Recipient[] {
  const out: Recipient[] = [];
  const customers = [...new Set(RULES.flatMap((r) => r.scope.map((s) => s.customerId)))];
  for (const c of customers) {
    const topLevel = !["lonestar", "pelican", "coastal", "redriver", "natchez"].includes(c);
    if (topLevel) for (let i = 0; i < 2; i++) out.push({ id: `rc-${c}-${i}`, customerId: c, shiptoId: null, ...person(`${c}${i}`, c) });
    const sts = shiptosOfCustomer(c);
    sts.forEach((s, i) => {
      const n = (c === "lonestar" && i % 7 === 3) || (c === "pelican" && i >= sts.length - 2) || (c === "redriver" && i === 4) || (c === "natchez" && i === 2) ? 0 : hash(`n${s.id}`) > 0.65 ? 2 : 1;
      for (let k = 0; k < n; k++) out.push({ id: `rs-${s.id}-${k}`, customerId: c, shiptoId: s.id, ...person(`${s.id}${k}`, c) });
    });
  }
  return out;
}

const HOLDS: Hold[] = [
  {
    id: "hold-1",
    rateTypes: ["r-opis-rack-low"],
    markets: ["k-baton-rouge"],
    products: [],
    lasts: "nextUpdate",
    reason: "Baton Rouge rack low jumped 14¢ overnight — checking the supplier file",
    addedAt: NOW - 4.5 * 3_600_000,
    addedBy: "Anna L",
    status: "active",
  },
  {
    id: "hold-2",
    rateTypes: [],
    markets: ["k-lake-charles"],
    products: ["dob"],
    lasts: "removed",
    reason: "ULSD #2 dyed contract under renegotiation",
    addedAt: NOW - 33 * DAY,
    addedBy: "Abby M",
    status: "active",
  },
];

/** Scheduled sends from a week back to the end of tomorrow. */
function seedSends(rules: NoticeRule[]): Send[] {
  const out: Send[] = [];
  for (let d = -6; d <= 1; d++) {
    const day = NOW + d * DAY;
    for (const r of rules) {
      if (!sendsOn(r, day)) continue;
      for (const time of timesOn(r, day)) out.push({ id: `${r.id}@${dayKey(day)}@${time}`, ruleId: r.id, at: atTime(day, time), trigger: "scheduled", emails: [], leftOut: [], shiptos: 0 });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// ------------------------------------------------------------------ store --

interface State {
  rules: NoticeRule[];
  templates: NoticeTemplate[];
  quantityTemplates: QuantityTemplate[];
  recipients: Recipient[];
  holds: Hold[];
  sends: Send[];
  /** Per-ship-to sales rep overrides. */
  reps: Record<string, Contact>;
  tick: number;
}

let state: State = {
  rules: RULES,
  templates: TEMPLATES,
  quantityTemplates: QUANTITY_TEMPLATES,
  recipients: seedRecipients(),
  holds: HOLDS,
  sends: seedSends(RULES),
  reps: (() => {
    const onsite = shiptosOfCustomer("onsite");
    const marcus = { name: "Marcus Boudreaux", email: "marcus.boudreaux@gulfstatesfuel.com", phone: "(337) 555-0151" };
    return { [onsite[0].id]: marcus, [onsite[1].id]: marcus };
  })(),
  tick: 0,
};
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next, tick: state.tick + 1 };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/* THE TENANT'S NOTICES (2026-12-17) — a tenant sees the rules, sends and
   recipients of its own customers; All sees every one. (Seeded rules are
   for the All tenant's customers, so Rolfson showed "OnSite · 0 ship-tos".) */
/** The customers a notice can pick in this tenant. */
export function useTenantCustomers() {
  const tenant = useTenant();
  return React.useMemo(() => CUSTOMERS.filter((c) => customerIn(c.id, tenant)), [tenant]);
}
export function useNotices(): State {
  const all = React.useSyncExternalStore(subscribe, () => state);
  const tenant = useTenant();
  return React.useMemo(() => {
    if (tenant === "all") return all;
    const rules = all.rules.filter((r) => r.scope.some((x) => customerIn(x.customerId, tenant)));
    const ids = new Set(rules.map((r) => r.id));
    return { ...all, rules, sends: all.sends.filter((x) => ids.has(x.ruleId)), recipients: all.recipients.filter((r) => customerIn(r.customerId, tenant)) };
  }, [all, tenant]);
}
export const noticesNow = () => state;

export const templateOf = (id: string) => state.templates.find((t) => t.id === id) ?? state.templates[0];
export const quantityTemplateOf = (id: string) => state.quantityTemplates.find((t) => t.id === id);
export const ruleOf = (id: string) => state.rules.find((r) => r.id === id);

let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function createRule(r: Omit<NoticeRule, "id" | "code" | "createdAt" | "audit">, by: string): NoticeRule {
  const n = Math.max(1000, ...state.rules.map((x) => Number(x.code.slice(3)))) + 1;
  const rule: NoticeRule = { ...r, id: uid("pn"), code: `PN-${n}`, createdAt: NOW, audit: audit0(Date.now(), by) };
  set({ rules: [...state.rules, rule], sends: [...state.sends, ...seedSends([rule]).filter((s) => s.at > NOW)] });
  return rule;
}

/** Autosave — the rule as the sheet holds it; `changes` go to its history
 *  under one entry per sheet session. */
export function updateRule(rule: NoticeRule, changes: string[], session: string, by: string) {
  const prev = state.rules.find((x) => x.id === rule.id);
  if (!prev) return;
  const last = prev.audit[prev.audit.length - 1] as Audit & { session?: string };
  const sameSession = !!last?.session && last.session === session;
  const audit = changes.length
    ? sameSession
      ? [...prev.audit.slice(0, -1), { ...last, at: Date.now(), changes }]
      : [...prev.audit, { at: Date.now(), by, changes, session } as Audit]
    : /* Everything put back — the session's entry goes with it. */
      sameSession
      ? prev.audit.slice(0, -1)
      : prev.audit;
  /* Future sends follow the rule's times and days. */
  const sends = [...state.sends.filter((s) => s.ruleId !== rule.id || s.at <= NOW || s.trigger !== "scheduled"), ...seedSends([rule]).filter((s) => s.at > NOW)].sort((a, b) => a.at - b.at);
  set({ rules: state.rules.map((x) => (x.id === rule.id ? { ...rule, audit } : x)), sends });
}

export function setRuleActive(id: string, active: boolean, by: string) {
  const r = ruleOf(id);
  if (!r) return;
  updateRule({ ...r, active }, [active ? "Activated" : "Deactivated"], uid("s"), by);
}

/** A template name no other template of its kind has — a clash gets (2), (3)… */
export function freeTemplateName(name: string, exceptId?: string, among: { id: string; name: string }[] = state.templates): string {
  const taken = new Set(among.filter((t) => t.id !== exceptId).map((t) => t.name.toLowerCase()));
  const stem = name.trim();
  let out = stem;
  for (let k = 2; taken.has(out.toLowerCase()); k++) out = `${stem} (${k})`;
  return out;
}
/** "Standard · Dec 15, 2026" — a copy of a copy keeps the first name. */
export function datedTemplateName(base: string): string {
  const stem = base.replace(/ · [A-Z][a-z]{2} \d{1,2}, \d{4}( \(\d+\))?$/, "");
  return freeTemplateName(`${stem} · ${new Date(NOW).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`);
}

export function createTemplate(t: Omit<NoticeTemplate, "id" | "editedAt" | "editedBy">, by: string): NoticeTemplate {
  const tpl = { ...t, id: uid("tpl"), editedAt: Date.now(), editedBy: by };
  set({ templates: [...state.templates, tpl] });
  return tpl;
}
export function updateTemplate(t: NoticeTemplate, by: string) {
  set({ templates: state.templates.map((x) => (x.id === t.id ? { ...t, editedAt: Date.now(), editedBy: by } : x)) });
}

export function createQuantityTemplate(t: Pick<QuantityTemplate, "name" | "rows">, by: string): QuantityTemplate {
  const tpl = { ...t, name: freeTemplateName(t.name, undefined, state.quantityTemplates), id: uid("qt"), editedAt: Date.now(), editedBy: by };
  set({ quantityTemplates: [...state.quantityTemplates, tpl] });
  return tpl;
}
export function updateQuantityTemplate(id: string, t: Pick<QuantityTemplate, "name" | "rows">, by: string) {
  set({ quantityTemplates: state.quantityTemplates.map((x) => (x.id === id ? { ...x, ...t, name: freeTemplateName(t.name, id, state.quantityTemplates), editedAt: Date.now(), editedBy: by } : x)) });
}

export function saveRecipient(r: Omit<Recipient, "id"> & { id?: string }): Recipient {
  if (r.id) {
    const next = r as Recipient;
    set({ recipients: state.recipients.map((x) => (x.id === r.id ? next : x)) });
    return next;
  }
  const next = { ...r, id: uid("rcp") };
  set({ recipients: [...state.recipients, next] });
  return next;
}
export const removeRecipient = (id: string) => set({ recipients: state.recipients.filter((x) => x.id !== id) });

export function setRep(shiptoId: string, rep: Contact | null) {
  const reps = { ...state.reps };
  if (rep) reps[shiptoId] = rep;
  else delete reps[shiptoId];
  set({ reps });
}

export function addHold(h: Omit<Hold, "id" | "addedAt" | "status">): Hold {
  const hold: Hold = { ...h, id: uid("hold"), addedAt: Date.now(), status: "active" };
  set({ holds: [hold, ...state.holds] });
  return hold;
}
export const removeHold = (id: string) => set({ holds: state.holds.map((h) => (h.id === id ? { ...h, status: "removed" } : h)) });

// ------------------------------------------------------------ sending --

interface EngineCtx {
  rows: ConfigRow[];
  ents: EntityMap;
}

/** Build a send's emails as they go out — at its time, from the engine, kept. */
function build(send: Send, ctx: EngineCtx, holds: Hold[], only?: (r: ConfigRow) => boolean): Send {
  const rule = ruleOf(send.ruleId);
  if (!rule) return send;
  const rows = only ? ctx.rows.filter(only) : ctx.rows;
  const run = runRule(rule, rows, ctx.ents, holds, send.at);
  const emails = emailsOf(rule, run, { recipients: state.recipients, template: templateOf(rule.templateId), overrides: state.reps, sendId: send.id, t: send.at });
  return { ...send, emails, leftOut: run.leftOut, shiptos: new Set(run.lines.map((l) => l.shiptoId)).size, built: true };
}

/** The sends that have gone out, built once and kept (the seed's past
 *  sends are built the first time anything reads them). */
export function useSentSends(ctx: EngineCtx): Send[] {
  const s = useNotices();
  React.useEffect(() => {
    /* AN EMPTY BUILD IS STILL BUILT (2026-12-17) — it was rebuilt on every
       render and the page went blank in a tenant without the rule's customers. */
    const todo = s.sends.filter((x) => x.at <= NOW && !x.built && !x.emails.length && !x.leftOut.length && x.trigger === "scheduled");
    if (!todo.length) return;
    const built = new Map(todo.map((x) => [x.id, build(x, ctx, s.holds.filter((h) => h.addedAt <= x.at || h.status === "active"))]));
    set({ sends: state.sends.map((x) => built.get(x.id) ?? x) });
  }, [s.sends, ctx.rows, ctx.ents]); // eslint-disable-line react-hooks/exhaustive-deps
  return React.useMemo(() => s.sends.filter((x) => x.at <= NOW || x.trigger !== "scheduled").filter((x) => x.emails.length || x.leftOut.length).sort((a, b) => b.at - a.at), [s.sends]);
}

/** Send a failed email again, as it was — same prices, same template. */
export function retryEmail(emailId: string) {
  set({ sends: state.sends.map((x) => (x.emails.some((e) => e.id === emailId) ? { ...x, emails: x.emails.map((e) => (e.id === emailId ? { ...e, status: "delivered" as const } : e)) } : x)) });
}

/** What a send would do right now — for the Send now and Approve dialogs. */
export interface Impact {
  emails: number;
  shiptos: number;
  prices: number;
  held: number;
  skipped: number;
  noRecipient: number;
  /** Lines whose price moved since the rule's last send. */
  changed: number;
  lastAt: number | null;
}

export function impactOf(rule: NoticeRule, ctx: EngineCtx, holds: Hold[], only?: (r: ConfigRow) => boolean): Impact {
  const send = build({ id: "preview", ruleId: rule.id, at: Date.now(), trigger: "sendNow", emails: [], leftOut: [], shiptos: 0 }, ctx, holds, only);
  const sent = send.emails.filter((e) => e.status !== "noRecipient");
  const lines = send.emails.flatMap((e) => e.sections.flatMap((x) => x.lines));
  const prev = state.sends.filter((x) => x.ruleId === rule.id && x.emails.length).sort((a, b) => b.at - a.at)[0];
  const before = new Map((prev?.emails ?? []).flatMap((e) => e.sections.flatMap((x) => x.lines.map((l) => [l.rowId, l.total] as const))));
  const uniqueLines = new Map(lines.map((l) => [l.rowId, l]));
  return {
    emails: sent.length,
    shiptos: send.shiptos,
    prices: uniqueLines.size,
    held: send.leftOut.filter((l) => l.reason === "held").length,
    skipped: send.leftOut.filter((l) => l.reason !== "held").length,
    noRecipient: send.emails.filter((e) => e.status === "noRecipient").length,
    changed: prev ? [...uniqueLines.values()].filter((l) => before.has(l.rowId) && Math.abs(before.get(l.rowId)! - l.total) > 1e-6).length : 0,
    lastAt: prev?.at ?? null,
  };
}

export function sendNow(ruleId: string, ctx: EngineCtx, by: string): Send {
  const send = build({ id: uid("send"), ruleId, at: Date.now(), trigger: "sendNow", by, emails: [], leftOut: [], shiptos: 0 }, ctx, state.holds);
  set({ sends: [...state.sends, send] });
  return send;
}

/** Approve a hold: its held lines go out now, at the engine's price, in
 *  every active rule that covers them; the hold ends. */
export function approveHold(holdId: string, ctx: EngineCtx, by: string): Send[] {
  const hold = state.holds.find((h) => h.id === holdId);
  if (!hold) return [];
  const others = state.holds.filter((h) => h.id !== holdId);
  const only = (r: ConfigRow) => holdMatches(hold, r);
  const sends = state.rules
    .filter((r) => r.active)
    .map((r) => build({ id: uid("send"), ruleId: r.id, at: Date.now(), trigger: "approved" as Trigger, by, emails: [], leftOut: [], shiptos: 0 }, ctx, others, only))
    .filter((s) => s.emails.length);
  set({ sends: [...state.sends, ...sends], holds: state.holds.map((h) => (h.id === holdId ? { ...h, status: "approved" } : h)) });
  return sends;
}

/** Held lines of today's sends, per hold. */
export function heldToday(sends: Send[], holdId: string) {
  return sends.filter((s) => dayKey(s.at) === dayKey(NOW)).reduce((n, s) => n + s.leftOut.filter((l) => l.holdId === holdId).length, 0);
}
export const isToday = (t: number) => dayKey(t) === dayKey(NOW);

export const productName = (id: string) => productOf(id).name;
export const SHIPTO_COUNT = SHIPTOS.length;
export { CUSTOMERS };

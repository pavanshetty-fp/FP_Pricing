import * as React from "react";
import { CURRENT_USER, DAY, NOW } from "./changeLog";
import { CUSTOMERS, SHIPTOS, type ShipTo } from "./seed";
import { countyOfShipto } from "./pricingConfig";
import { customerTenant, inTenant } from "./tenant";
import { ALL_STATES, TAX_SEED_LIST, type Tax } from "./taxes";

/*
  TAX EXEMPTIONS (Yash, 2026-12-11; ClickUp 86ey1de6y) — a tax matter about
  the customer, not a pricing decision: "this customer doesn't pay this tax,
  here's their certificate".

  · One record per customer + tax: reason (required), certificate no.
    (optional, added any time), added by / when. Removing one keeps it,
    inactive, in history — no reason asked.
  · It sits outside pricing: a customer can carry exemptions while its
    pricing stays unconfigured (as nearest market does). Pricing and
    inheritance are untouched.
  · It follows the customer to every ship-to, wherever the tax applies.
  · Location-based taxes are exempted, excise and sales alike (Yash,
    2026-12-11) — active taxes whose jurisdiction reaches one of the
    customer's ship-tos, or added to the customer ahead of them.
  · Two places edit the same records: Pricing setup › Tax exemptions (the
    main flow, for ship-to-priced tenants) and the customer's pricing.
  · On an order the exempt tax stays on its line at $0. It can be removed on
    one order (charged at its rate, a reason asked) and re-applied; both are
    logged on the order.
  · Out of scope: per-ship-to exemptions, tax holidays, bulk / CSV.
*/

export type ExemptReason = "government" | "dyed" | "agriculture" | "resale" | "other";
export const REASON_LABEL: Record<ExemptReason, string> = {
  government: "Government entity",
  dyed: "Dyed diesel licence",
  agriculture: "Agriculture",
  resale: "Resale",
  other: "Other",
};
export const REASONS = Object.keys(REASON_LABEL) as ExemptReason[];

export interface Exemption {
  id: string;
  customerId: string;
  taxId: string;
  /** "" until picked — a row added from the picker waits for its reason. */
  reason: ExemptReason | "";
  /** The reason in words when it is Other. */
  other: string;
  cert: string;
  active: boolean;
  by: string;
  at: number;
  updatedBy: string;
  updatedAt: number;
}
export interface ExemptAudit {
  at: number;
  by: string;
  change: string;
}
/** Charged on one order after all — the reason it was asked for. */
export interface OrderOff {
  reason: string;
  by: string;
  at: number;
}
interface State {
  list: Exemption[];
  /** By customer id. */
  audit: Record<string, ExemptAudit[]>;
  /** orderId → taxId → charged on that order. */
  orderOff: Record<string, Record<string, OrderOff>>;
  /** By order id. */
  orderAudit: Record<string, ExemptAudit[]>;
  /** By customer: taxes added ahead of any ship-to they reach. */
  added: Record<string, string[]>;
  tick: number;
}

const seed = (customerId: string, taxId: string, reason: ExemptReason, cert: string, daysAgo: number, by: string, active = true): Exemption => ({
  id: `ex-${customerId}-${taxId}`,
  customerId,
  taxId,
  reason,
  other: "",
  cert,
  active,
  by,
  at: NOW - daysAgo * DAY,
  updatedBy: by,
  updatedAt: NOW - daysAgo * DAY,
});
const SEED: Exemption[] = [
  seed("adamas", "t-tx-state-excise", "dyed", "DD-1234567", 21, "Priya Nair"),
  seed("adamas", "t-tx-state-sales-tax", "resale", "TX-RS-30218", 21, "Priya Nair"),
  seed("onsite", "t-la-parish-sales-tax", "government", "GOV-LA-4410", 12, "Marcus Hale"),
  seed("lonestar", "t-federal-excise", "government", "", 14, "Marcus Hale"),
  seed("lonestar", "t-tx-state-excise", "government", "GOV-TX-8841", 14, "Marcus Hale"),
  seed("bayou", "t-la-inspection-fee", "resale", "LA-R-20931", 9, "Cody McLelland"),
  seed("delta-ag", "t-ms-state-excise", "agriculture", "AG-55120", 6, "Priya Nair"),
  seed("permian", "t-tx-state-excise", "dyed", "DD-7781002", 30, "Cody McLelland", false),
  ...generated(),
];
/* AT SCALE (Yash, 2026-12-11) — most Agriland and Rolfson customers carry one
   to five exemptions, the state excise first, so lists, taxes and orders read
   as they will with a real book. Deterministic: same rows on every load. */
function generated(): Exemption[] {
  const REASONS_AT: ExemptReason[] = ["government", "dyed", "agriculture", "resale", "dyed", "government", "other"];
  const PREFIX: Record<ExemptReason, string> = { government: "GOV", dyed: "DD", agriculture: "AG", resale: "R", other: "EX" };
  const BY = ["Priya Nair", "Marcus Hale", "Cody McLelland", "Dana Ortiz"];
  const OTHER = ["Tribal land delivery", "Federal contractor", "Non-highway use", "Export shipment"];
  const hand = new Set(["adamas", "lonestar", "bayou", "delta-ag", "permian"]);
  const out: Exemption[] = [];
  CUSTOMERS.forEach((c, i) => {
    if (hand.has(c.id) || customerTenant(c.id) === "all" || i % 5 === 4) return;
    const offered = exemptableTaxes(c.id, TAX_SEED_LIST);
    if (!offered.length) return;
    const states = statesOf(c.id);
    const first = offered.find((t) => /state-excise$/.test(t.id) && t.jurisdiction.some((j) => states.includes(j.state))) ?? offered[0];
    const rest = offered.filter((t) => t.id !== first.id);
    const n = i % 5;
    const picks = [first, ...rest.filter((_, k) => (k * 7 + i) % Math.max(1, Math.ceil(rest.length / Math.max(1, n))) === 0).slice(0, n)];
    const reason = REASONS_AT[i % REASONS_AT.length];
    picks.forEach((t, k) => {
      const cert = (i + k) % 6 === 5 ? "" : `${PREFIX[reason]}-${String(10000 + ((i * 7919 + k * 104729) % 89999)).padStart(5, "0")}`;
      const e = seed(c.id, t.id, reason, cert, 2 + ((i * 11 + k * 3) % 80), BY[(i + k) % BY.length]);
      out.push(reason === "other" ? { ...e, other: OTHER[i % OTHER.length] } : e);
    });
  });
  return out;
}
const describe = (e: Exemption, taxName: (id: string) => string) =>
  `${taxName(e.taxId)} · ${reasonText(e)}${e.cert ? ` · ${e.cert}` : ""}`;

let state: State = {
  list: SEED,
  audit: SEED.reduce<Record<string, ExemptAudit[]>>((acc, e) => {
    const rows: ExemptAudit[] = [{ at: e.at, by: e.by, change: `Exempted from ${seedTaxName(e.taxId)} · ${reasonText(e)}${e.cert ? ` · ${e.cert}` : ""}` }];
    if (!e.active) rows.unshift({ at: e.at + 10 * DAY, by: "Marcus Hale", change: `Exemption removed: ${seedTaxName(e.taxId)}` });
    acc[e.customerId] = [...rows, ...(acc[e.customerId] ?? [])].sort((a, b) => b.at - a.at);
    return acc;
  }, {}),
  orderOff: {},
  orderAudit: {},
  added: {},
  tick: 0,
};
function seedTaxName(id: string) {
  return TAX_SEED_LIST.find((t) => t.id === id)?.name ?? id;
}

const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next, tick: state.tick + 1 };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useExemptions = () => React.useSyncExternalStore(subscribe, () => state);
const stamp = () => NOW + (state.tick + 1) * 60_000;

export function reasonText(e: Pick<Exemption, "reason" | "other">): string {
  if (!e.reason) return "";
  return e.reason === "other" ? e.other.trim() || REASON_LABEL.other : REASON_LABEL[e.reason];
}

// ----------------------------------------------------------------- reads --

/** A customer's live exemptions. */
export const exemptionsOf = (s: State, customerId: string) => s.list.filter((e) => e.active && e.customerId === customerId);
/** The live exemption of a customer from a tax, if any. */
export const exemptionFor = (s: State, customerId: string, taxId: string) =>
  s.list.find((e) => e.active && e.customerId === customerId && e.taxId === taxId);
/** The customers exempt from a tax. */
export const exemptCustomersOf = (s: State, taxId: string) => s.list.filter((e) => e.active && e.taxId === taxId);

function stateOf(address: string) {
  return address.split(", ").slice(-1)[0] ?? "";
}
/** The states a customer delivers to — its ship-tos' states. */
export function statesOf(customerId: string) {
  return [...new Set(SHIPTOS.filter((s) => s.customerId === customerId).map((s) => stateOf(s.address)))];
}

/** WHERE A TAX REACHES — a ship-to in one of its states, and in one of its
 *  counties when it names any. */
export function reaches(t: Pick<Tax, "jurisdiction">, s: ShipTo): boolean {
  const st = stateOf(s.address);
  return t.jurisdiction.some(
    (j) => j.state === ALL_STATES || (j.state === st && (!j.counties.length || j.counties.includes(countyOfShipto(s)))),
  );
}
export function shiptosOfCustomer(customerId: string) {
  return SHIPTOS.filter((s) => s.customerId === customerId);
}
export function reachedShiptos(t: Pick<Tax, "jurisdiction">, customerId: string) {
  return shiptosOfCustomer(customerId).filter((s) => reaches(t, s));
}

/** EXEMPTABLE — active taxes (excise or sales) of the customer's tenant that reach one
 *  of its ship-tos, and those added to the customer ahead of any ship-to. */
export function exemptableTaxes(customerId: string, taxes: Tax[], added: string[] = []): Tax[] {
  const tenant = customerTenant(customerId);
  return taxes.filter(
    (t) => t.active && inTenant(t.tenant, tenant) && (added.includes(t.id) || reachedShiptos(t, customerId).length > 0),
  );
}

export const customerName = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? id;

// ---------------------------------------------------------------- writes --

/** A row as the sheet edits it — saved once its reason is picked. */
export interface ExemptionDraft {
  taxId: string;
  reason: ExemptReason | "";
  other: string;
  cert: string;
}
const ready = (d: ExemptionDraft) => !!d.reason && (d.reason !== "other" || !!d.other.trim());

/** SAVE A CUSTOMER'S EXEMPTIONS — the sheet's rows as they stand: new ones
 *  added, changed ones updated, missing ones removed (kept, inactive). A row
 *  without its reason is not saved yet. */
export function saveExemptions(customerId: string, rows: ExemptionDraft[], taxName: (id: string) => string) {
  const live = exemptionsOf(state, customerId);
  const keep = rows.filter((r) => r.taxId && ready(r));
  const lines: string[] = [];
  let list = [...state.list];
  for (const r of keep) {
    const cur = live.find((e) => e.taxId === r.taxId);
    if (!cur) {
      const e: Exemption = {
        id: `ex-${customerId}-${r.taxId}-${state.tick}`,
        customerId,
        taxId: r.taxId,
        reason: r.reason,
        other: r.other,
        cert: r.cert.trim(),
        active: true,
        by: CURRENT_USER,
        at: stamp(),
        updatedBy: CURRENT_USER,
        updatedAt: stamp(),
      };
      list.push(e);
      lines.push(`Exempted from ${describe(e, taxName)}`);
    } else if (cur.reason !== r.reason || cur.other !== r.other || cur.cert !== r.cert.trim()) {
      const next = { ...cur, reason: r.reason, other: r.other, cert: r.cert.trim(), updatedBy: CURRENT_USER, updatedAt: stamp() };
      list = list.map((e) => (e.id === cur.id ? next : e));
      if (cur.cert !== next.cert && cur.reason === next.reason && cur.other === next.other)
        lines.push(`${taxName(cur.taxId)}: certificate ${cur.cert || "not set"} → ${next.cert || "not set"}`);
      else lines.push(`${taxName(cur.taxId)}: ${describe(cur, taxName).split(" · ").slice(1).join(" · ")} → ${describe(next, taxName).split(" · ").slice(1).join(" · ")}`);
    }
  }
  /* A row that is gone from the sheet is removed. A row still waiting for its
     reason is not — it is still there. */
  const onSheet = new Set(rows.map((r) => r.taxId));
  for (const cur of live) {
    if (onSheet.has(cur.taxId)) continue;
    list = list.map((e) => (e.id === cur.id ? { ...e, active: false, updatedBy: CURRENT_USER, updatedAt: stamp() } : e));
    lines.push(`Exemption removed: ${taxName(cur.taxId)}`);
  }
  if (!lines.length) return;
  let audit = state.audit;
  for (const l of lines) {
    audit = { ...audit, [customerId]: [{ at: stamp(), by: CURRENT_USER, change: l }, ...(audit[customerId] ?? [])] };
  }
  set({ list, audit });
}

/** One tax, on or off — the customer pricing toggle. */
export function setExempt(customerId: string, taxId: string, row: ExemptionDraft | null, taxName: (id: string) => string) {
  const rows: ExemptionDraft[] = exemptionsOf(state, customerId)
    .filter((e) => e.taxId !== taxId)
    .map((e) => ({ taxId: e.taxId, reason: e.reason, other: e.other, cert: e.cert }));
  saveExemptions(customerId, row ? [...rows, row] : rows, taxName);
}

/** The certificate alone — added or changed wherever an exemption shows. */
export function setCert(customerId: string, taxId: string, cert: string, taxName: (id: string) => string) {
  const cur = exemptionsOf(state, customerId).find((e) => e.taxId === taxId);
  if (!cur || cur.cert === cert.trim()) return;
  setExempt(customerId, taxId, { taxId, reason: cur.reason, other: cur.other, cert }, taxName);
}

/** ADD A TAX AHEAD OF ITS SHIP-TOS — so it can be exempted before any
 *  ship-to of the customer is in its jurisdiction. */
export function addTaxes(customerId: string, taxIds: string[], taxName: (id: string) => string) {
  const cur = state.added[customerId] ?? [];
  const next = taxIds.filter((id) => !cur.includes(id));
  if (!next.length) return;
  set({
    added: { ...state.added, [customerId]: [...cur, ...next] },
    audit: { ...state.audit, [customerId]: [...next.map((id) => ({ at: stamp(), by: CURRENT_USER, change: `Tax added: ${taxName(id)}` })), ...(state.audit[customerId] ?? [])] },
  });
}
export function removeAddedTax(customerId: string, taxId: string, taxName: (id: string) => string) {
  if (exemptionsOf(state, customerId).some((e) => e.taxId === taxId)) setExempt(customerId, taxId, null, taxName);
  set({
    added: { ...state.added, [customerId]: (state.added[customerId] ?? []).filter((id) => id !== taxId) },
    audit: { ...state.audit, [customerId]: [{ at: stamp(), by: CURRENT_USER, change: `Tax removed: ${taxName(taxId)}` }, ...(state.audit[customerId] ?? [])] },
  });
}

// ------------------------------------------------------------- on an order --

/** Charge an exempt tax on one order (with a reason), or exempt it again. */
export function setOrderExemption(orderId: string, taxId: string, charged: { reason: string } | null, taxName: (id: string) => string) {
  const cur = { ...(state.orderOff[orderId] ?? {}) };
  if (charged) cur[taxId] = { reason: charged.reason, by: CURRENT_USER, at: stamp() };
  else delete cur[taxId];
  const change = charged ? `Exemption removed: ${taxName(taxId)} · ${charged.reason}` : `Exemption re-applied: ${taxName(taxId)}`;
  set({
    orderOff: { ...state.orderOff, [orderId]: cur },
    orderAudit: { ...state.orderAudit, [orderId]: [{ at: stamp(), by: CURRENT_USER, change }, ...(state.orderAudit[orderId] ?? [])] },
  });
}
export const orderCharged = (s: State, orderId: string, taxId: string) => s.orderOff[orderId]?.[taxId];

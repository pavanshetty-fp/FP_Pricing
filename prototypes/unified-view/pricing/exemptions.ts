import * as React from "react";
import { CURRENT_USER, DAY, NOW } from "./changeLog";
import { CUSTOMERS, SHIPTOS } from "./seed";
import { customerTenant, inTenant } from "./tenant";
import { ALL_STATES, type Tax } from "./taxes";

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
  · Only location-based excise taxes are exempted — active excise taxes
    whose jurisdiction reaches one of the customer's ship-tos. Sales tax is
    Vertex's.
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
  seed("lonestar", "t-federal-excise", "government", "", 14, "Marcus Hale"),
  seed("lonestar", "t-tx-state-excise", "government", "GOV-TX-8841", 14, "Marcus Hale"),
  seed("bayou", "t-la-inspection-fee", "resale", "LA-R-20931", 9, "Cody McLelland"),
  seed("delta-ag", "t-ms-state-excise", "agriculture", "AG-55120", 6, "Priya Nair"),
  seed("permian", "t-tx-state-excise", "dyed", "DD-7781002", 30, "Cody McLelland", false),
];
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
  tick: 0,
};
function seedTaxName(id: string) {
  return id
    .replace(/^t-/, "")
    .split("-")
    .map((w) => (w.length === 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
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

const stateOf = (address: string) => address.split(", ").slice(-1)[0] ?? "";
/** The states a customer delivers to — its ship-tos' states. */
export const statesOf = (customerId: string) => [...new Set(SHIPTOS.filter((s) => s.customerId === customerId).map((s) => stateOf(s.address)))];

/** EXEMPTABLE — active excise taxes of the customer's tenant whose
 *  jurisdiction reaches one of its ship-tos (the location-based excise). */
export function exemptableTaxes(customerId: string, taxes: Tax[]): Tax[] {
  const states = statesOf(customerId);
  const tenant = customerTenant(customerId);
  return taxes.filter(
    (t) =>
      t.active &&
      t.type === "excise" &&
      inTenant(t.tenant, tenant) &&
      t.jurisdiction.some((j) => j.state === ALL_STATES || states.includes(j.state)),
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

import * as React from "react";
import { CURRENT_USER, DAY, NOW, ordersFor, type ChangeRecord, type ConfigRow, type ImpactLine } from "./changeLog";
import { logSnapshot, setTaxLog } from "./changeLogStore";
import { countyOfShipto } from "./pricingConfig";
import { SHIPTOS, type ShipTo } from "./seed";
import { ALL_STATES, STATE_NAME, TAX_SEED_LIST, type JurisdictionRow, type Tax } from "./taxes";

/* TAX HOLIDAYS (PRD: Tax Holidays, Phase 1 — Yash, 2026-12-15)
   · A holiday suspends one location-based tax for deliveries in part or all
     of the tax's jurisdiction, from a start to an end (start inclusive, end
     exclusive). No end date = until ended (Yash, 2026-12-21).
   · RELIEF (Yash, 2026-12-21): not charged, a % off the tax, or a new
     (lower) rate in the tax's own unit. Times are the tenant's time zone.
   · Status is derived: Scheduled before the start, Active until the end,
     Ended after.
   · Two holidays on one tax may not share a state and county in overlapping
     periods; All counties overlaps every county, All states everything.
   · Every add, edit, end and delete is in the tax's History and in the
     Activity feed with its reach; the start and end of each are logged by
     System. Deleted holidays leave the list, not the logs. */

export interface HolidayRow {
  /** ALL_STATES = nationwide. */
  state: string;
  /** [] = all of that state's counties the tax has. */
  counties: string[];
}
export type ReliefMode = "suspend" | "percent" | "rate";
/** suspend: not charged. percent: value % off. rate: the tax at value (its unit). */
export interface Relief {
  mode: ReliefMode;
  value: number;
}
export const NOT_CHARGED: Relief = { mode: "suspend", value: 0 };
/** NO END DATE — the holiday runs until it is ended. */
export const OPEN_END = Infinity;
export const isOpenEnd = (end: number) => !Number.isFinite(end);

export interface TaxHoliday {
  id: string;
  taxId: string;
  name: string;
  reason: string;
  relief: Relief;
  rows: HolidayRow[];
  start: number;
  end: number;
  createdBy: string;
  createdAt: number;
  updatedBy: string;
  updatedAt: number;
}
export type HolidayStatus = "scheduled" | "active" | "ended";
export const STATUS_LABEL: Record<HolidayStatus, string> = { scheduled: "Scheduled", active: "Active", ended: "Ended" };

interface HolidayAudit {
  at: number;
  by: string;
  change: string;
}
interface HolidayEvent {
  id: string;
  taxId: string;
  at: number;
  by: string;
  note: string;
  /** The jurisdiction it reaches — its impact. None for System events. */
  rows: HolidayRow[];
  /** The period its orders fall in — the open orders it reprices. */
  period?: { start: number; end: number };
}
interface State {
  list: TaxHoliday[];
  audit: Record<string, HolidayAudit[]>;
  events: HolidayEvent[];
  tick: number;
}

/* ------------------------------------------------------------- wording -- */

const DT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const DT_SHORT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const D_ONLY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const T_ONLY = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
export const fmtWhen = (t: number) => DT.format(t);
export const fmtShortWhen = (t: number) => DT_SHORT.format(t);
/** An end, or "No end date". */
export const fmtEnd = (t: number) => (isOpenEnd(t) ? "No end date" : fmtWhen(t));
export const fmtShortEnd = (t: number) => (isOpenEnd(t) ? "No end date" : fmtShortWhen(t));
/** The header badge: "until Dec 31, 11:59 PM", or "no end date". */
export const fmtUntil = (t: number) => (isOpenEnd(t) ? "no end date" : `until ${D_ONLY.format(t)}, ${T_ONLY.format(t)}`);
export const periodText = (h: Pick<TaxHoliday, "start" | "end">) => `${fmtWhen(h.start)} → ${fmtEnd(h.end)}`;
const shortPeriod = (h: Pick<TaxHoliday, "start" | "end">) => `${fmtShortWhen(h.start)} → ${fmtShortEnd(h.end)}`;

/* RELIEF — what is charged in the holiday. */
/** The tax's rate unit, as its Rate field reads: "%", "$/gal" or "$". */
export const rateUnit = (t: Pick<Tax, "unit" | "basis">) => (t.unit === "%" ? "%" : t.basis === "quantity" ? "$/gal" : "$");
const rateWith = (v: number, unit: string) => (unit === "%" ? `${v}%` : unit === "$/gal" ? `$${v}/gal` : `$${v}`);
/** "Not charged", "50% off", "Rate $0.10/gal". */
export function reliefText(r: Relief, tax?: Pick<Tax, "unit" | "basis">) {
  if (r.mode === "suspend") return "Not charged";
  if (r.mode === "percent") return `${r.value}% off`;
  return `Rate ${rateWith(r.value, tax ? rateUnit(tax) : "$")}`;
}
/** The share of the tax still charged: 0 not charged, 0.5 at 50% off. */
export function reliefFactor(r: Relief, tax?: Pick<Tax, "rate">) {
  if (r.mode === "suspend") return 0;
  if (r.mode === "percent") return Math.max(0, 1 - r.value / 100);
  return tax && tax.rate > 0 ? Math.min(1, r.value / tax.rate) : 0;
}

const stateName = (c: string) => (c === ALL_STATES ? "All states" : (STATE_NAME[c] ?? c));
/** One line per state: "Georgia · All counties", "Ohio · Franklin, Delaware". */
export const rowText = (r: HolidayRow) => `${stateName(r.state)} · ${r.counties.length ? r.counties.join(", ") : "All counties"}`;
/** For logs: "Georgia (All counties), Ohio (Franklin, Delaware)". */
export const rowsText = (rows: HolidayRow[]) =>
  rows.map((r) => `${stateName(r.state)} (${r.counties.length ? r.counties.join(", ") : "All counties"})`).join(", ");

/** THE PROTOTYPE'S CLOCK — NOW, moved a minute by each act, so an act's
 *  time and the status it sets agree (End now ends it). */
export const clock = () => NOW + state.tick * 60_000;
export function statusOf(h: Pick<TaxHoliday, "start" | "end">, now = clock()): HolidayStatus {
  return now < h.start ? "scheduled" : now < h.end ? "active" : "ended";
}

/* ----------------------------------------------------------------- reach -- */

const stateOf = (s: ShipTo) => s.address.split(", ").slice(-1)[0] ?? "";
/** Does a holiday row take in this ship-to? */
function rowHits(r: HolidayRow, s: ShipTo) {
  if (r.state === ALL_STATES) return true;
  return r.state === stateOf(s) && (!r.counties.length || r.counties.includes(countyOfShipto(s)));
}
export const coversShipto = (rows: HolidayRow[], s: ShipTo) => rows.some((r) => rowHits(r, s));

/** THE HOLIDAY ON A DELIVERY — the tax's, covering the ship-to, the time inside. */
export function holidayOn(s: State, taxId: string, shipto: ShipTo, at: number): TaxHoliday | undefined {
  return s.list.find((h) => h.taxId === taxId && at >= h.start && at < h.end && coversShipto(h.rows, shipto));
}

/** Two rows share ground — a state in common, and a county (All counties
 *  meets every county; All states meets everything). */
function rowsMeet(a: HolidayRow, b: HolidayRow) {
  if (a.state === ALL_STATES || b.state === ALL_STATES) return true;
  if (a.state !== b.state) return false;
  if (!a.counties.length || !b.counties.length) return true;
  return a.counties.some((c) => b.counties.includes(c));
}
/** NO OVERLAP — the first row of a draft that meets another holiday of the
 *  tax in an overlapping period, and which holiday. */
export function conflictOf(list: TaxHoliday[], draft: Pick<TaxHoliday, "id" | "taxId" | "rows" | "start" | "end">): { row: number; other: TaxHoliday } | null {
  for (const h of list) {
    if (h.id === draft.id || h.taxId !== draft.taxId) continue;
    if (!(draft.start < h.end && h.start < draft.end)) continue;
    const row = draft.rows.findIndex((r) => r.state && h.rows.some((x) => rowsMeet(r, x)));
    if (row >= 0) return { row, other: h };
  }
  return null;
}

/* ------------------------------------------------------------------ seed -- */

const at = (days: number, h: number, m: number) => {
  const d = new Date(NOW + days * DAY);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
const seedOf = (id: string, taxId: string, name: string, reason: string, rows: HolidayRow[], start: number, end: number, by: string, made: number, relief: Relief = NOT_CHARGED): TaxHoliday => ({
  id,
  taxId,
  name,
  reason,
  relief,
  rows,
  start,
  end,
  createdBy: by,
  createdAt: made,
  updatedBy: by,
  updatedAt: made,
});
const SEED: TaxHoliday[] = [
  seedOf("TH-1", "t-tx-state-excise", "Texas fuel tax relief", "TX Governor proclamation 2026-41", [{ state: "TX", counties: [] }], at(-5, 0, 0), at(16, 23, 59), "Priya Nair", at(-9, 14, 20)),
  seedOf("TH-2", "t-tx-state-excise", "Texas summer relief", "TX Governor proclamation 2026-17", [{ state: "TX", counties: ["Harris", "Dallas"] }], at(-40, 0, 0), at(-25, 23, 59), "Marcus Hale", at(-45, 9, 5)),
  seedOf("TH-3", "t-la-state-excise", "Louisiana storm relief", "LA Executive Order JML 26-118", [{ state: "LA", counties: ["Calcasieu", "Cameron"] }], at(20, 0, 0), at(35, 23, 59), "Yash J", at(-2, 11, 15), { mode: "percent", value: 50 }),
  seedOf("TH-4", "t-federal-excise", "Federal excise suspension", "Public Law 119-204", [{ state: ALL_STATES, counties: [] }], at(-38, 0, 0), at(-32, 23, 59), "Cody McLelland", at(-44, 16, 40)),
  seedOf("TH-5", "t-federal-excise", "Gulf Coast disaster relief", "FEMA DR-4810", [{ state: "LA", counties: [] }, { state: "MS", counties: [] }], at(40, 0, 0), OPEN_END, "Priya Nair", NOW),
];
const taxNameOf = (id: string, taxes: Tax[] = TAX_SEED_LIST) => taxes.find((t) => t.id === id)?.name ?? id;

const taxOf = (id: string) => TAX_SEED_LIST.find((t) => t.id === id);
const addText = (h: TaxHoliday) => `Tax holiday added · ${h.name} · ${reliefText(h.relief, taxOf(h.taxId))} · ${rowsText(h.rows)} · ${shortPeriod(h)}`;
const addFeed = (h: TaxHoliday, tax: string) => `Tax holiday "${h.name}" added to ${tax} · ${reliefText(h.relief, taxOf(h.taxId))} · ${rowsText(h.rows)} · ${shortPeriod(h)}`;

let state: State = {
  list: SEED,
  audit: SEED.reduce<Record<string, HolidayAudit[]>>((acc, h) => {
    acc[h.taxId] = [{ at: h.createdAt, by: h.createdBy, change: addText(h) }, ...(acc[h.taxId] ?? [])];
    return acc;
  }, {}),
  events: SEED.map((h) => ({ id: `${h.id}-add`, taxId: h.taxId, at: h.createdAt, by: h.createdBy, note: addFeed(h, taxNameOf(h.taxId)), rows: h.rows, period: { start: h.start, end: h.end } })),
  tick: 0,
};

const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  syncFeed();
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useHolidays = () => React.useSyncExternalStore(subscribe, () => state);
export const holidaysOf = (s: State, taxId: string) => s.list.filter((h) => h.taxId === taxId);
export const holidayAuditOf = (s: State, taxId: string) => s.audit[taxId] ?? [];

/** The time of an act — the prototype's clock moving a minute per act. */
const stamp = () => NOW + (state.tick + 1) * 60_000;
function logged(taxId: string, change: string, feed: string, rows: HolidayRow[], patch: Partial<State>, period?: { start: number; end: number }) {
  const t = stamp();
  set({
    ...patch,
    audit: { ...state.audit, [taxId]: [{ at: t, by: CURRENT_USER, change }, ...(state.audit[taxId] ?? [])] },
    events: [...state.events, { id: `HE-${state.tick + 1}`, taxId, at: t, by: CURRENT_USER, note: feed, rows, period }],
    tick: state.tick + 1,
  });
  return t;
}

/* ------------------------------------------------------------------ acts -- */

/* A TAX BEING CREATED (Yash, 2026-12-15) — its holidays wait under a draft
   id, unlogged; created, they move to the tax and are logged as added.
   Closed without creating, they go. */
export const DRAFT_TAX = "draft-tax";
let drafts = 0;
const isDraft = (taxId: string) => taxId.startsWith(DRAFT_TAX);
export const newDraftTaxId = () => `${DRAFT_TAX}-${++drafts}`;

export function addHoliday(h: Omit<TaxHoliday, "id" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt">, tax: string) {
  const t = stamp();
  const full: TaxHoliday = { ...h, id: `TH-${100 + state.tick}-${state.list.length}`, createdBy: CURRENT_USER, createdAt: t, updatedBy: CURRENT_USER, updatedAt: t };
  if (isDraft(h.taxId)) set({ list: [...state.list, full] });
  else logged(h.taxId, addText(full), addFeed(full, tax), full.rows, { list: [...state.list, full] }, { start: full.start, end: full.end });
  return full;
}
/** The tax is created — its draft holidays become its own, each logged as added. */
export function adoptDrafts(draftId: string, taxId: string, tax: string) {
  for (const h of state.list.filter((x) => x.taxId === draftId)) {
    const full = { ...h, taxId };
    logged(taxId, addText(full), addFeed(full, tax), full.rows, { list: state.list.map((x) => (x.id === h.id ? full : x)) }, { start: full.start, end: full.end });
  }
}
/** The sheet closed without creating — the draft holidays go. */
export function dropDrafts(draftId: string) {
  if (state.list.some((h) => h.taxId === draftId)) set({ list: state.list.filter((h) => h.taxId !== draftId) });
}

/** EDITED — one diff per field that moved, from → to. Nothing logged when
 *  nothing changed (ClickUp 86exut2am). */
export function updateHoliday(next: TaxHoliday, tax: string) {
  const was = state.list.find((h) => h.id === next.id);
  if (!was) return;
  const diffs: string[] = [];
  if (was.name !== next.name) diffs.push(`Name: ${was.name} → ${next.name}`);
  if (was.reason !== next.reason) diffs.push(`Reason: ${was.reason || "Not set"} → ${next.reason || "Not set"}`);
  const rt = (h: TaxHoliday) => reliefText(h.relief, taxOf(h.taxId));
  if (rt(was) !== rt(next)) diffs.push(`Relief: ${rt(was)} → ${rt(next)}`);
  if (rowsText(was.rows) !== rowsText(next.rows)) diffs.push(`Jurisdiction: ${rowsText(was.rows)} → ${rowsText(next.rows)}`);
  if (was.start !== next.start) diffs.push(`Start: ${fmtShortWhen(was.start)} → ${fmtShortWhen(next.start)}`);
  if (was.end !== next.end) diffs.push(`End: ${fmtShortEnd(was.end)} → ${fmtShortEnd(next.end)}`);
  if (!diffs.length) return;
  if (isDraft(next.taxId)) return set({ list: state.list.map((h) => (h.id === next.id ? next : h)) });
  const t = stamp();
  logged(
    next.taxId,
    `Tax holiday edited · ${next.name} · ${diffs.join(" · ")}`,
    `Tax holiday "${next.name}" edited on ${tax} · ${diffs.join(" · ")}`,
    next.rows,
    { list: state.list.map((h) => (h.id === next.id ? { ...next, updatedBy: CURRENT_USER, updatedAt: t } : h)) },
    { start: Math.min(was.start, next.start), end: Math.max(was.end, next.end) },
  );
}

/** END NOW — an active holiday's end becomes now. */
export function endHoliday(id: string, tax: string) {
  const h = state.list.find((x) => x.id === id);
  if (!h) return;
  const t = stamp();
  logged(
    h.taxId,
    `Tax holiday ended early · ${h.name} · End: ${fmtShortEnd(h.end)} → ${fmtShortWhen(t)}`,
    `Tax holiday "${h.name}" on ${tax} ended early · End: ${fmtShortEnd(h.end)} → ${fmtShortWhen(t)}`,
    h.rows,
    { list: state.list.map((x) => (x.id === id ? { ...x, end: t, updatedBy: CURRENT_USER, updatedAt: t } : x)) },
    { start: t, end: h.end },
  );
}

/** DELETE — a scheduled holiday only. */
export function deleteHoliday(id: string, tax: string) {
  const h = state.list.find((x) => x.id === id);
  if (!h) return;
  if (isDraft(h.taxId)) return set({ list: state.list.filter((x) => x.id !== id) });
  logged(h.taxId, `Tax holiday deleted · ${h.name}`, `Tax holiday "${h.name}" deleted from ${tax}`, h.rows, { list: state.list.filter((x) => x.id !== id) }, { start: h.start, end: h.end });
}

/* --------------------------------------- the tax's jurisdiction narrows -- */

/** A holiday row kept inside the tax's jurisdiction — null when nothing of it is left. */
function fit(r: HolidayRow, jur: JurisdictionRow[]): HolidayRow | null {
  if (jur.some((j) => j.state === ALL_STATES)) return r;
  if (r.state === ALL_STATES) return null;
  const j = jur.find((x) => x.state === r.state);
  if (!j) return null;
  if (!j.counties.length || !r.counties.length) return j.counties.length && !r.counties.length ? { ...r, counties: [] } : r;
  const kept = r.counties.filter((c) => j.counties.includes(c));
  return kept.length ? { ...r, counties: kept } : null;
}
/** Scheduled and active holidays the new jurisdiction cuts into. Ended ones
 *  keep their jurisdiction for audit. */
export function cutBy(taxId: string, jur: JurisdictionRow[]) {
  return state.list
    .filter((h) => h.taxId === taxId && statusOf(h) !== "ended")
    .map((h) => {
      const rows = h.rows.map((r) => fit(r, jur)).filter(Boolean) as HolidayRow[];
      return { h, rows, changed: rowsText(rows) !== rowsText(h.rows) };
    })
    .filter((x) => x.changed);
}
/** Confirmed — rows come off; a holiday with none left is deleted. Logged. */
export function applyCut(taxId: string, jur: JurisdictionRow[], tax: string) {
  for (const { h, rows } of cutBy(taxId, jur)) {
    if (!rows.length) deleteHoliday(h.id, tax);
    else updateHoliday({ ...h, rows }, tax);
  }
}

/* ------------------------------------------------------- activity feed -- */

/* IMPACT — every configured price whose ship-to the holiday covers, and the
   open orders it reprices (the feed's own order model). */
function impactOf(e: HolidayEvent, rows: ConfigRow[]): { lines: ImpactLine[]; orders: ReturnType<typeof ordersFor> } {
  if (!e.rows.length) return { lines: [], orders: [] };
  const byId = new Map(SHIPTOS.map((s) => [s.id, s]));
  const tax = TAX_SEED_LIST.find((t) => t.id === e.taxId);
  const h = state.list.find((x) => x.taxId === e.taxId && e.note.includes(`"${x.name}"`));
  const delta = tax && tax.unit === "$" ? -tax.rate * (1 - (h ? reliefFactor(h.relief, tax) : 0)) : 0;
  const lines: ImpactLine[] = rows
    .filter((r) => r.configured && byId.get(r.shiptoId) && coversShipto(e.rows, byId.get(r.shiptoId)!))
    .map((r) => ({
      rowId: r.id,
      customerId: r.customerId,
      shiptoId: r.shiptoId,
      productId: r.productId,
      setting: "tax" as const,
      before: "",
      after: "",
      beforeIds: [e.taxId],
      afterIds: [e.taxId],
      delta,
      outcome: "changed" as const,
    }));
  /* THE OPEN ORDERS IT REPRICES — those delivered (or planned) inside the
     period, from the act on: a few per hundred prices, as a book reads. */
  const from = e.period ? Math.max(e.period.start, e.at) : e.at;
  /* NO END DATE — the next month's orders stand for it. */
  const span = e.period ? Math.max(0, Math.min(e.period.end, from + 30 * DAY) - from) : 0;
  const orders = span
    ? ordersFor(lines, new Map(rows.map((r) => [r.id, r])), e.at, e.id)
        .filter((o, i) => ((i * 2654435761 + o.rowId.length * 97) >>> 0) % 1000 < 8)
        .map((o, i) => ({ ...o, delivery: from + ((i * 7919) % 97) / 97 * span }))
    : [];
  return { lines, orders };
}
const recCache = new Map<string, ChangeRecord>();
function record(e: HolidayEvent, rows: ConfigRow[], system = false): ChangeRecord {
  const hit = recCache.get(e.id);
  if (hit) return hit;
  const { lines, orders } = impactOf(e, rows);
  const rec: ChangeRecord = {
    id: `CH-T-${e.id}`,
    title: e.note,
    edits: [{ setting: "tax", operation: "edit", entityIds: [e.taxId], rowIds: [...new Set(lines.map((l) => l.rowId))] }],
    source: system ? "system" : "setup",
    by: e.by,
    madeAt: e.at,
    effectiveAt: e.at,
    status: "applied",
    noChange: 0,
    lines,
    orders,
    note: e.note,
    external: "tax",
  };
  recCache.set(e.id, rec);
  return rec;
}
/* SYSTEM — each holiday's start and end, once they have passed. */
function systemEvents(): HolidayEvent[] {
  const out: HolidayEvent[] = [];
  for (const h of state.list) {
    const tax = taxNameOf(h.taxId);
    if (h.start <= NOW) out.push({ id: `${h.id}-start-${h.start}`, taxId: h.taxId, at: h.start, by: "System", note: `Tax holiday "${h.name}" on ${tax} started`, rows: [] });
    if (h.end <= NOW) out.push({ id: `${h.id}-end-${h.end}`, taxId: h.taxId, at: h.end, by: "System", note: `Tax holiday "${h.name}" on ${tax} ended`, rows: [] });
  }
  return out;
}
function syncFeed() {
  const { rows } = logSnapshot();
  setTaxLog([...state.events.map((e) => record(e, rows)), ...systemEvents().map((e) => record(e, rows, true))]);
}
syncFeed();

/** Counts for the Reach card and the list. */
export function countsOf(s: State, taxId: string) {
  const mine = holidaysOf(s, taxId);
  return {
    active: mine.filter((h) => statusOf(h) === "active").length,
    scheduled: mine.filter((h) => statusOf(h) === "scheduled").length,
    current: mine.find((h) => statusOf(h) === "active"),
  };
}

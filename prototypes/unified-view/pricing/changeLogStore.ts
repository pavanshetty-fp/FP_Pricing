import type { MultiFee } from "./multiFee";
import * as React from "react";
import { toast } from "sonner";
import {
  CURRENT_USER,
  NOW,
  buildSeed,
  ordersFor,
  plural,
  project,
  recordTitle,
  undoProjection,
  IS_LIST,
  revertRows,
  rollbackEligible,
  stateProjection,
  type Source,
  type Setting,
  type SetupField,
  type ChangeRecord,
  type ConfigRow,
  type Edit,
  type Entity,
  type EntityMap,
  FIXED_MARGIN,
  marginOf,
  marginSaid,
  setLiveEntities,
  templateRate,
  type MarginShape,
  hubMap,
} from "./changeLog";
import { customerOf, registerVolume, shiptoOf, type ShipTo } from "./seed";
import { currentTenant, customerIn, useTenant, type TenantId } from "./tenant";
import { VENDOR_RATE, ownKeyOf, seedTplRows, type Channel } from "./vendorPricing";
import { MARKET_POINT, cityOfMarket, rankMarkets, townPoint, type Candidate, type Point } from "./nearestMarket";

/*
  THE CHANGE LOG, ONE STORE FOR EVERY PRICING PAGE (Yash, 2026-11-16).
  Activity feed reads it today; Customer & Ship-to and Order price trace will
  read the same records, and the bulk edit will write to it. Module state, so
  leaving a page and coming back keeps what was done (the prototype has no
  server). The prototype's clock moves a minute per write, so new changes sort
  first.
*/

export type MarginFrom = "customer" | "shipto" | "hub";
export interface MarginSource {
  from: MarginFrom;
  /** By hub: typed or a template; a hub with no entry has none. */
  hubs: Record<string, string>;
}
export const MARGIN_FROM_LABEL: Record<MarginFrom, string> = { customer: "Customer pricing", shipto: "Ship-to pricing", hub: "Hub pricing" };

interface State {
  rows: ConfigRow[];
  /** VENDOR PRICING (Yash, 2026-12-16) — the 3PL records, one per first-party
   *  record. Kept apart so every first-party reader (nearest market, notices,
   *  fees, bulk rules) reads first party only. The change log holds both. */
  tplRows: ConfigRow[];
  entities: Entity[];
  changes: ChangeRecord[];
  /** Customers' own pricing records, set up on Customer pricing before any
   *  ship-to inherits them. */
  customerOwn: Record<string, ConfigRow>;
  /** Where a customer's margins come from, and its margin per hub, by the
   *  customer's own-record key (Yash, 2026-12-22). */
  marginSource: Record<string, MarginSource>;
  /** Pricing setup's own fields, by entity id (status, address, hubs, rate shape). */
  meta: Record<string, SetupMeta>;
  /** A setup record's own activity — what changed besides its price (the
   *  price is in the change log). One entry per open sheet, by session. */
  audit: Record<string, SetupAudit[]>;
  /** FEES IN THE LOG (Yash, 2026-11-27) — the fee rule engine keeps its own
   *  store; its changes and names are mirrored here so the Activity feed and
   *  histories read one log. Rebuilt whenever the fee store changes. */
  feeChanges: ChangeRecord[];
  feeEnts: Entity[];
  /** Tax holiday events (holidays.ts), shown read-only. */
  taxChanges: ChangeRecord[];
  /** NEAREST MARKET (Yash, 2026-12-02) — how each customer's ship-tos are
   *  priced (default Customer pricing), where each row's market came from,
   *  and the places of ship-tos added here. */
  shiptoMode: Record<string, ShiptoMode>;
  /** Tenant setting: nearest market selection for ship-tos (Settings › Pricing). */
  nearestOn: boolean;
  /** Tenant setting: location-based taxes (Settings › Pricing) — taxes carry
   *  an applicable jurisdiction (Yash, 2026-12-05). One per tenant: Rolfson's
   *  taxes are location based on dev and UAT (2026-12-07). */
  locationTaxOn: Record<TenantId, boolean>;
  marketVia: Record<string, MarketVia>;
  points: Record<string, Point>;
  /** MARKETS BEING UPDATED, by customer (Yash, 2026-12-03) — a switch to or
   *  from Nearest market rewrites a record per ship-to and product, so it
   *  runs like a bulk run: a count that plays out, the customer held. */
  jobs: Record<string, MarketJob>;
  tick: number;
}

export interface MarketJob {
  customerId: string;
  total: number;
  progress: number;
}

/** A customer's ship-to pricing — one of three (PM, 2026-12-02). */
/* THE CUSTOMER'S MARKET: one market, or each ship-to's nearest (Yash,
   2026-12-02 — the choice lives in the Market field). Hub pricing stays the
   margin source's. */
/** Where a customer's ship-tos take their market from (PM, 2026-12-02). */
export type ShiptoMode = "customer" | "nearest";
export const MODE_LABEL: Record<ShiptoMode, string> = { customer: "Customer pricing", nearest: "Nearest market" };
/** Where a row's market came from: the system's lookup, or a person. */
export type MarketVia = { by: "system"; miles: number; next?: Candidate } | { by: "manual"; who: string };

export interface SetupAudit {
  session: string;
  at: number;
  by: string;
  changes: string[];
  /** The record as the sheet found it — what a roll back puts back. */
  before?: SetupSnapshot;
  /** "Created", "Edited", "Activated", "Deactivated", "Rolled back". */
  action: string;
}
export interface SetupSnapshot {
  name: string;
  desc: string;
  value?: number;
  meta: SetupMeta;
}

/* PRICING SETUP (Yash, 2026-11-17) — what the setup pages keep about a rate
   type, market or margin beyond its name. The dev site's forms. A margin's
   shape is kept on its entity, so prices read it. */
export interface SetupMeta extends Partial<MarginShape> {
  active: boolean;
  /** Rate type: listed on Today's pricing. */
  showInTodays?: boolean;
  /** Market. */
  address?: string;
  /** Market: its location — the nearest-market lookup skips a market without one. */
  point?: Point | null;
  hubs?: string[];
}

const SEED = buildSeed();
/* The sample setup edits leave their records as they say: Lake Charles has
   a second hub, OPIS Rack High is switched off. */
const SEED_META = (): Record<string, SetupMeta> => {
  const out: Record<string, SetupMeta> = {};
  for (const e of SEED.entities) {
    if (e.id === "k-lake-charles") out[e.id] = { ...metaOf(e, {}), hubs: ["Lake Charles hub", "Sulphur hub"] };
    if (e.id === "r-opis-rack-high") out[e.id] = { ...metaOf(e, {}), active: false };
    if (e.id === "t-harris-county-sales-tax") out[e.id] = { ...metaOf(e, {}), active: false };
  }
  return out;
};
let state: State = { rows: SEED.rows, tplRows: seedTplRows(SEED.rows), entities: [...SEED.entities, VENDOR_RATE], changes: SEED.changes, customerOwn: {}, marginSource: {}, meta: {}, audit: seedAudit(SEED.entities, SEED.changes), feeChanges: [], feeEnts: [], taxChanges: [], shiptoMode: {}, nearestOn: true, locationTaxOn: { all: true, agriland: true, rolfson: true }, marketVia: {}, points: {}, jobs: {}, tick: 0 };
setLiveEntities(state.entities);
/** PRICES USE THE HUB MARGINS (Yash, 2026-12-29) — while a customer's margin
 *  source is Hub pricing, a ship-to that inherits its pricing takes its own
 *  hub's margin; a hub with none leaves it Not set. */
function hubPriced(rows: ConfigRow[], s: State): ConfigRow[] {
  if (!Object.values(s.marginSource).some((m) => m.from === "hub")) return rows;
  const hubs = hubMap(rows, entityMapOf(s));
  return rows.map((r) => {
    const src = r.configured && r.applied === "customer" ? s.marginSource[ownKeyOf(r.customerId, r.channel === "3pl" ? "3pl" : "first")] : undefined;
    if (src?.from !== "hub") return r;
    const margin = marginOf(src.hubs[hubs.get(r.shiptoId) ?? "Houston hub"]);
    return r.margin === margin && !r.vendorMargins ? r : { ...r, margin, vendorMargins: undefined };
  });
}

const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  if (next.entities) setLiveEntities(next.entities);
  state = { ...state, ...next };
  if (next.rows || next.tplRows || next.marginSource) state = { ...state, ...splitOf(hubPriced(allOf(state), state)) };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const nowOf = (s: State) => NOW + s.tick * 60_000;
const nextId = (s: State) => `CH-${Math.max(...s.changes.map((c) => Number(c.id.slice(3))).filter(Number.isFinite)) + 1}`;
const entityMapOf = (s: State): EntityMap => new Map([...s.feeEnts, ...s.entities].map((e) => [e.id, e]));
const rowMapOf = (s: State) => new Map(allOf(s).map((r) => [r.id, r]));
/** Both channels' records — what a change on either is projected over. */
const allOf = (s: Pick<State, "rows" | "tplRows">) => [...s.rows, ...s.tplRows];
/** Records split back into their channels. */
const splitOf = (rows: ConfigRow[]) => ({ rows: rows.filter((r) => r.channel !== "3pl"), tplRows: rows.filter((r) => r.channel === "3pl") });

/** The one change Undo is offered on: the most recent that took effect,
 *  unless that is itself an undo. */
export function latestIdOf(changes: ChangeRecord[]): string | null {
  const done = changes
    .filter((c) => c.status === "applied" || c.status === "partlyFailed" || c.status === "undone")
    .sort((a, b) => b.effectiveAt - a.effectiveAt)[0];
  return done && !done.undoOf && done.status !== "undone" ? done.id : null;
}

/** Undo the latest change: a new change that puts every row it moved back.
 *  Returns the new change's id. */
export function undoChange(id: string): string | null {
  const s = state;
  const rec = s.changes.find((c) => c.id === id);
  if (!rec || id !== latestIdOf(s.changes)) return null;
  const ents = entityMapOf(s);
  const proj = undoProjection(allOf(s), rec, ents);
  const uid = nextId(s);
  const t = nowOf(s) + 60_000;
  const u: ChangeRecord = {
    id: uid,
    title: `Undo of ${rec.id}`,
    edits: rec.edits,
    source: rec.source,
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: proj.lines,
    orders: ordersFor(proj.lines, rowMapOf(s), t, uid),
    undoOf: rec.id,
    channel: rec.channel,
  };
  set({
    ...splitOf(allOf(s).map((r) => proj.next.get(r.id) ?? r)),
    changes: [u, ...s.changes.map((c) => (c.id === id ? { ...c, status: "undone" as const, undoneBy: uid } : c))],
    tick: s.tick + 1,
  });
  toast.success(`${rec.id} undone · ${proj.lines.length.toLocaleString()} rows back to their earlier values`);
  return uid;
}

/** Re-run only the failed rows. In the prototype they all go through. */
export function retryChange(id: string) {
  const s = state;
  const rec = s.changes.find((c) => c.id === id);
  if (!rec) return;
  const failedRows = new Set(rec.lines.filter((l) => l.outcome === "failed").map((l) => l.rowId));
  const edits = rec.edits.map((e) => ({ ...e, rowIds: e.rowIds.filter((r) => failedRows.has(r)) }));
  const proj = project(allOf(s), edits, entityMapOf(s));
  const now = nowOf(s);
  set({
    ...splitOf(allOf(s).map((r) => proj.next.get(r.id) ?? r)),
    changes: s.changes.map((c) =>
      c.id === id
        ? {
            ...c,
            status: "applied" as const,
            retriedAt: now + 60_000,
            lines: c.lines.map((l) => (l.outcome === "failed" ? { ...l, outcome: "changed" as const, error: undefined } : l)),
            orders: [...c.orders, ...ordersFor(proj.lines, rowMapOf(s), now, `${id}r`)],
          }
        : c
    ),
    tick: s.tick + 1,
  });
  toast.success(`${failedRows.size} failed ${failedRows.size === 1 ? "price" : "prices"} applied`);
}

/** Move a scheduled change to another time; it keeps its id and history. */
export function rescheduleChange(id: string, when: number) {
  const s = state;
  set({
    changes: s.changes.map((c) =>
      c.id === id ? { ...c, effectiveAt: when, editedAt: nowOf(s) + 60_000, orders: ordersFor(c.lines, rowMapOf(s), when, id) } : c
    ),
    tick: s.tick + 1,
  });
  toast.success(`${id} rescheduled`);
}

export function cancelChange(id: string) {
  set({ changes: state.changes.map((c) => (c.id === id ? { ...c, status: "canceled" as const } : c)) });
  toast.success(`${id} canceled`);
}

/**
 * SAVE A PRICING SHEET (Yash, 2026-11-17). A sheet autosaves; every save of
 * one open sheet is ONE change in the log, rewritten as the sheet changes —
 * a pick per autosave would bury the log. `baseline` holds the rows as the
 * sheet found them; each save puts those back and applies the edits again.
 * A save that ends where the sheet started removes its change. Returns the
 * change's id (null when there is none).
 *
 * `configure` sets pricing up on rows (or a customer) that had none — that
 * one is the footer's act, not an autosave.
 */
export function savePricing(opts: {
  changeId: string | null;
  baseline: ConfigRow[];
  edits: Edit[];
  source: "shiptoInline" | "customer";
  configure?: boolean;
  /** A customer's own record — written when no ship-to inherits it. */
  customer?: { id: string; before: ConfigRow | null; after: ConfigRow };
  /** First party (default) or 3PL. */
  channel?: Channel;
  /** VENDOR PRICING — the vendor-specific margin rows these records now hold,
   *  and how the change says it when nothing else moved. */
  vendorMargins?: { rows: ConfigRow["vendorMargins"]; passThrough?: ConfigRow["passThrough"]; note: string | null };
}): string | null {
  const s = state;
  const ents = entityMapOf(s);
  const tpl = opts.channel === "3pl";
  const base = new Map(opts.baseline.map((r) => [r.id, r]));
  const vm = opts.vendorMargins;
  const vmIds = new Set(opts.baseline.map((r) => r.id));
  /* Vendor-specific rows ride on the records, outside the projected settings. */
  const rows0 = allOf(s).map((r) => {
    /* Multiple fees on one order saves on its own — what it is now stays. */
    const b = { ...(base.get(r.id) ?? r), multiFee: r.multiFee };
    return vm && vmIds.has(r.id) ? { ...b, vendorMargins: vm.rows, passThrough: vm.passThrough } : b;
  });
  const proj = project(rows0, opts.edits, ents);
  const own = { ...s.customerOwn };
  const ownKey = opts.customer ? ownKeyOf(opts.customer.id, tpl ? "3pl" : "first") : "";
  if (opts.customer) {
    if (opts.customer.before) own[ownKey] = { ...opts.customer.after, multiFee: own[ownKey]?.multiFee };
    else if (opts.configure) own[ownKey] = opts.customer.after;
  }
  const ownMoved = !!opts.customer && JSON.stringify(opts.customer.before) !== JSON.stringify(opts.customer.after);
  const vmMoved = !!vm?.note;
  const without = s.changes.filter((c) => c.id !== opts.changeId);
  if (proj.lines.length === 0 && !ownMoved && !vmMoved) {
    /* Picked back to where it started: a nearest market is the lookup's again. */
    const via = { ...s.marketVia };
    if (opts.source === "shiptoInline")
      for (const r of opts.baseline) {
        const row = rows0.find((x) => x.id === r.id);
        const near = row && modeOf(row.customerId, s) === "nearest" ? nearestFrom(shiptoPoint(row.shiptoId, s), s) : [];
        if (via[r.id]?.by === "manual" && near[0]?.id === row!.market) via[r.id] = { by: "system", miles: near[0].miles, next: near[1] };
      }
    set({ ...splitOf(rows0), changes: without, customerOwn: own, marketVia: via });
    return null;
  }
  const id = opts.changeId ?? nextId(s);
  const prev = s.changes.find((c) => c.id === opts.changeId);
  const t = prev?.madeAt ?? nowOf(s) + 60_000;
  const rows = rows0.map((r) => {
    /* A record whose vendor rows moved is edited too, though no setting moved. */
    const n = proj.next.get(r.id) ?? (vmMoved && vmIds.has(r.id) ? r : undefined);
    if (!n) return r;
    return {
      ...n,
      ...(opts.configure ? { configured: true } : {}),
      /* Set up on its own, it starts from its customer's multiple-fees setting. */
      ...(opts.configure && opts.source === "shiptoInline" && !tpl ? { multiFee: r.multiFee ?? customerRecordFor(s.rows, s.customerOwn, r)?.multiFee } : {}),
      /* A ship-to edited on its own stops inheriting its customer's pricing. */
      ...(opts.source === "shiptoInline" && r.applied === "customer" ? { applied: "shipto" as const } : {}),
    };
  });
  const rec: ChangeRecord = {
    id,
    title: opts.edits.length || !vm?.note ? recordTitle(opts.edits, ents) : vm.note,
    edits: opts.edits,
    source: opts.source,
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: proj.noChange,
    lines: proj.lines,
    orders: ordersFor(proj.lines, new Map(rows.map((r) => [r.id, r])), t, id),
    configures: opts.configure || undefined,
    /* A customer change that moves only its vendor rows or pass-through has no
       line naming the customer — the record does, so its History lists it. */
    customerId: opts.customer?.id ?? (opts.source === "customer" && vmMoved ? opts.baseline[0]?.customerId : undefined),
    note: vm?.note ?? undefined,
    channel: tpl ? "3pl" : undefined,
  };
  /* A MARKET PICKED BY HAND WINS (Yash, 2026-12-02) — the lookup never
     overwrites it; only Reset to default hands it back. */
  const marketVia = { ...s.marketVia };
  if (opts.source === "shiptoInline")
    /* Every row this sheet edits — a pick back to where it started leaves no line. */
    for (const l of [...proj.lines.filter((x) => x.setting === "market"), ...opts.baseline.map((r) => ({ rowId: r.id, setting: "baseline" as const }))]) {
      if (l.setting === "baseline" && !(marketVia[l.rowId]?.by === "manual" && !proj.lines.some((x) => x.rowId === l.rowId && x.setting === "market"))) continue;
      /* PICKING THE NEAREST MARKET BACK (Yash, 2026-12-03) — the lookup's
         again, not a hand pick: the dropdown is the reset. */
      const row = rows.find((r) => r.id === l.rowId);
      const near = row && modeOf(row.customerId, s) === "nearest" ? nearestFrom(shiptoPoint(row.shiptoId, s), s) : [];
      if (near[0] && near[0].id === row!.market) marketVia[l.rowId] = { by: "system", miles: near[0].miles, next: near[1] };
      else if (l.setting !== "baseline") marketVia[l.rowId] = { by: "manual", who: CURRENT_USER };
    }
  set({ ...splitOf(rows), changes: [rec, ...without], customerOwn: own, marketVia, tick: prev ? s.tick : s.tick + 1 });
  return id;
}

/** Rows put to given states, logged as one change (a reset or a rollback). */
function writeStates(
  targets: Map<string, ConfigRow>,
  meta: { source: Source; resets?: boolean; rollbackOf?: string; customerId?: string; by?: string; note?: string; configures?: boolean; marketVia?: Record<string, MarketVia> }
): string | null {
  const s = state;
  const ents = entityMapOf(s);
  /* Under Hub pricing the margin they take is their hub's. */
  const landed = hubPriced(allOf(s).map((r) => targets.get(r.id) ?? r), s).filter((r) => targets.has(r.id));
  const proj = stateProjection(allOf(s), new Map(landed.map((r) => [r.id, r])), ents);
  if (!proj.next.size) return null;
  const id = nextId(s);
  const t = nowOf(s) + 60_000;
  const settings = [...new Set(proj.lines.map((l) => l.setting))];
  const edits: Edit[] = settings.map((st) => {
    const ls = proj.lines.filter((l) => l.setting === st);
    return {
      setting: st,
      operation: IS_LIST[st] ? "replace" : "set",
      entityIds: [...new Set(ls.flatMap((l) => l.afterIds))],
      rowIds: [...new Set(ls.map((l) => l.rowId))],
      reset: meta.resets || undefined,
    };
  });
  /* A reset that moves no price still names its rows, so their history shows it. */
  if (!edits.length) edits.push({ setting: "margin", operation: "set", entityIds: [], rowIds: [...proj.next.keys()], reset: meta.resets || undefined });
  const rows = allOf(s).map((r) => proj.next.get(r.id) ?? r);
  const rec: ChangeRecord = {
    id,
    title: meta.note ?? (meta.resets ? "Reset to customer pricing" : `Rollback of ${meta.rollbackOf}`),
    edits,
    source: meta.source,
    by: meta.by ?? CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: proj.lines,
    orders: ordersFor(proj.lines, new Map(rows.map((r) => [r.id, r])), t, id),
    resets: meta.resets,
    rollbackOf: meta.rollbackOf,
    customerId: meta.customerId,
    note: meta.note,
    configures: meta.configures,
    channel: [...targets.values()].some((r) => r.channel === "3pl") ? "3pl" : undefined,
  };
  set({ ...splitOf(rows), changes: [rec, ...s.changes], marketVia: meta.marketVia ?? s.marketVia, tick: s.tick + 1 });
  return id;
}

/** The customer pricing a ship-to row would take back. */
export function customerRecordFor(rows: ConfigRow[], own: Record<string, ConfigRow>, row: ConfigRow): ConfigRow | null {
  const ch = row.channel === "3pl" ? "3pl" : "first";
  return (
    own[ownKeyOf(row.customerId, ch)] ??
    rows.find((r) => r.customerId === row.customerId && r.applied === "customer" && r.id !== row.id && (r.channel === "3pl") === (ch === "3pl")) ??
    null
  );
}

/** A MARGIN SET FROM THE LIST (PRI-265) — one change, on a ship-to's price or
 *  on a customer's pricing and every ship-to that inherits it. */
export function saveMargin(at: { row: ConfigRow } | { customerId: string; channel: Channel; rowIds: string[] }, value: string): string | null {
  const s = state;
  const inRow = "row" in at;
  const baseline = inRow ? [at.row] : allOf(s).filter((r) => at.rowIds.includes(r.id));
  const own = inRow ? undefined : s.customerOwn[ownKeyOf(at.customerId, at.channel)];
  const margin = marginOf(value);
  return savePricing({
    changeId: null,
    baseline,
    edits: [{ setting: "margin", operation: "set", entityIds: margin ? [margin] : [], rowIds: baseline.map((r) => r.id), via: inRow ? undefined : "customer" }],
    source: inRow ? "shiptoInline" : "customer",
    customer: !inRow && own ? { id: at.customerId, before: own, after: { ...own, margin } } : undefined,
    channel: inRow ? at.row.channel : at.channel === "3pl" ? "3pl" : undefined,
  });
}

/** Put a ship-to row back on its customer's pricing. */
export function resetToCustomer(rowId: string): string | null {
  const s = state;
  const row = allOf(s).find((r) => r.id === rowId);
  const rec = row && customerRecordFor(allOf(s), s.customerOwn, row);
  if (!row || !rec) return null;
  const target: ConfigRow = { ...row, rateType: rec.rateType, market: rec.market, margin: rec.margin, fees: rec.fees, taxes: rec.taxes, adders: rec.adders, multiFee: rec.multiFee, vendorMargins: rec.vendorMargins, passThrough: rec.passThrough, applied: "customer", configured: true };
  const marketVia = { ...s.marketVia };
  delete marketVia[row.id];
  return writeStates(new Map([[row.id, target]]), { source: "shiptoInline", resets: true, marketVia });
}

/** A CUSTOMER'S 3PL PRICING REACHES ITS UNPRICED 3PL SHIP-TOS (Vendor
 *  pricing, 2026-12-16) — at once, logged as one change; no market job (the
 *  nearest-market update is first party's). */
export function configureTplShiptos(customerId: string): string | null {
  const s = state;
  const rec = s.customerOwn[ownKeyOf(customerId, "3pl")];
  if (!rec) return null;
  const targets = new Map(
    s.tplRows
      .filter((r) => r.customerId === customerId && !r.configured)
      .map((r): [string, ConfigRow] => [r.id, { ...r, rateType: rec.rateType, market: rec.market, margin: rec.margin, fees: rec.fees, taxes: rec.taxes, adders: rec.adders, multiFee: rec.multiFee, vendorMargins: rec.vendorMargins, passThrough: rec.passThrough, applied: "customer", configured: true }])
  );
  if (!targets.size) return null;
  return writeStates(targets, { source: "customer", configures: true, customerId, note: "3PL customer pricing reached its ship-tos" });
}

/** The changes on these rows that can be rolled back, newest first. */
export function rollbackCandidates(rowIds: string[], changes: ChangeRecord[]) {
  return changes.filter((c) => !c.external && rollbackEligible(changes, c, rowIds)).sort((a, b) => b.effectiveAt - a.effectiveAt);
}

/** What rolling this change back on these rows would move. */
export function rollbackPlan(rowIds: string[], changeId: string) {
  const s = state;
  const rec = s.changes.find((c) => c.id === changeId);
  if (!rec) return null;
  return stateProjection(allOf(s), revertRows(allOf(s), rec, rowIds), entityMapOf(s));
}

export function rollbackChange(rowIds: string[], changeId: string, source: Source, customerId?: string): string | null {
  const plan = rollbackPlan(rowIds, changeId);
  if (!plan) return null;
  return writeStates(plan.next, { source, rollbackOf: changeId, customerId });
}

/** A new fee, tax or adder — made from a pricing sheet's + New, and
 *  logged as Pricing setup. */
export function addEntity(setting: Setting, name: string, value: number, desc?: string): string {
  const s = state;
  const prefix = { margin: "m", fee: "f", tax: "t", adder: "a", rateType: "r", market: "k" }[setting];
  const base = `${prefix}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  let id = base;
  for (let i = 2; s.entities.some((e) => e.id === id); i++) id = `${base}-${i}`;
  const cid = nextId(s);
  const t = nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id: cid,
    title: name,
    edits: [{ setting, operation: "create", entityIds: [id], amount: value, rowIds: [] }],
    source: "setup",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
  };
  set({ entities: [...s.entities, { id, setting, name, value, desc }], changes: [rec, ...s.changes], tick: s.tick + 1 });
  return id;
}

/* A SETUP RECORD'S HISTORY BEFORE THE PROTOTYPE OPENS (Yash, 2026-11-17) —
   every rate type and market was created by someone, some time ago,
   and most were touched since. Deterministic, so a reload tells the same story.
   A record the change log already creates is not created twice. */
function seedAudit(entities: Entity[], changes: ChangeRecord[]): Record<string, SetupAudit[]> {
  /* Inside, not module constants: the store's state is built from this
     before the module's later lines run. */
  const SETUP_KINDS = new Set(["rateType", "market", "margin"]);
  const TEAM = ["Yash J", "Priya Nair", "Cody McLelland", "Valarie Rogers", "Marcus Hale"];
  const out: Record<string, SetupAudit[]> = {};
  const DAYMS = 86_400_000;
  for (const e of entities) {
    if (!SETUP_KINDS.has(e.setting)) continue;
    const hs = (k: string) => h01(`${k}${e.id}`);
    const who = (k: string) => TEAM[Math.floor(hs(k) * TEAM.length)];
    const created = changes.some((c) => c.edits.some((x) => x.operation === "create" && x.entityIds.includes(e.id)));
    const born = NOW - Math.floor(120 + hs("born") * 160) * DAYMS - Math.floor(hs("bh") * 9) * 3_600_000;
    const list: SetupAudit[] = [];
    if (!created) list.push({ session: `seed-born-${e.id}`, at: born, by: who("bw"), changes: ["Created"], action: "Added" });
    const edit = (k: string, daysAgo: number, change: string, action = "Updated") =>
      list.push({ session: `seed-${k}-${e.id}`, at: NOW - daysAgo * DAYMS - Math.floor(hs(k) * 8) * 3_600_000, by: who(`${k}w`), changes: [change], action });
    if (e.setting === "rateType") {
      edit("td", 60 + Math.floor(hs("td") * 40), `Today's pricing: ${hs("tdv") > 0.3 ? "shown" : "hidden"}`);
      if (hs("ds") > 0.4) edit("ds", 20 + Math.floor(hs("ds") * 30), "Description changed");
    } else if (e.setting === "market") {
      edit("hb", 70 + Math.floor(hs("hb") * 30), `Hubs: ${e.name} hub`);
      if (hs("ad") > 0.5) edit("ad", 15 + Math.floor(hs("ad") * 30), "Market address changed");
    } else if (hs("ds") > 0.3) edit("ds", 40 + Math.floor(hs("ds") * 50), "Description changed");
    out[e.id] = list.sort((a, b) => b.at - a.at);
  }
  return out;
}

/** The newest sheet edit on a record that can be rolled back, or null. */
export function rollbackableSetup(audit: SetupAudit[] | undefined): SetupAudit | null {
  const latest = (audit ?? [])[0];
  return latest && latest.before && latest.action !== "Rolled back" ? latest : null;
}

/** Put a record back as it was before its newest edit; logged as a roll back. */
export function rollbackSetup(id: string): boolean {
  const s = state;
  const entry = rollbackableSetup(s.audit[id]);
  const e = s.entities.find((x) => x.id === id);
  if (!entry || !entry.before || !e) return false;
  const b = entry.before;
  updateSetup(id, { name: b.name, desc: b.desc, meta: b.meta });
  if (b.value !== undefined && (e.value !== b.value || e.setting === "margin")) saveSetupChange({ changeId: null, id, fields: [], value: { base: e.value ?? 0, amount: b.value, shape: e.margin } });
  logSetup(id, `rollback-${nowOf(state)}`, [`Rolled back: ${entry.changes.join(", ")}`], { action: "Rolled back" });
  return true;
}

const MARKET_STATE: Record<string, string> = { Houston: "TX", Austin: "TX", Midland: "TX", Beaumont: "TX", "Lake Charles": "LA", "Baton Rouge": "LA", Shreveport: "LA", Greenville: "MS", Mobile: "AL", "San Antonio": "TX", "El Paso": "TX", Lubbock: "TX", "Corpus Christi": "TX" };
function h01(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
/** An entity's setup fields — what was saved, else the sample's defaults. */
export function metaOf(e: Entity, meta: Record<string, SetupMeta>): SetupMeta {
  if (e.setting === "margin") return { ...FIXED_MARGIN, ...e.margin, active: meta[e.id]?.active ?? true };
  if (meta[e.id]) {
    const m = meta[e.id];
    /* No location saved: the city its name says. */
    if (e.setting === "market" && !m.point) {
      const c = cityOfMarket(e.name);
      if (c) return { ...m, point: c.point, address: m.address || c.address };
    }
    return m;
  }
  /* Every sample record is in use on prices, so it starts active. */
  const active = true;
  if (e.setting === "rateType") return { active, showInTodays: h01(`td${e.id}`) > 0.3 };
  if (e.setting === "market") {
    const point = MARKET_POINT[e.name] ?? cityOfMarket(e.name)?.point ?? null;
    return { active, address: point ? `${e.name}, ${MARKET_STATE[e.name] ?? "TX"}, USA` : "", point, hubs: [`${e.name} hub`] };
  }
  return { active };
}

/** A margin template's shape, as its entity keeps it. */
export const metaShape = (m: SetupMeta): MarginShape => ({
  appliesTo: m.appliesTo ?? "all",
  rateKind: m.rateKind ?? "fixed",
  unit: m.unit ?? "$/gal",
  basis: m.basis ?? "line",
  tiers: m.tiers ?? [],
  productRows: m.productRows ?? [],
});
/** Make a rate type, market or margin; logged as Pricing setup. */
export function createSetup(setting: Setting, name: string, desc: string | undefined, value: number | undefined, meta: SetupMeta): string {
  const id = addEntity(setting, name, value ?? 0, desc);
  const s = state;
  const entities = s.entities.map((e) => (e.id === id ? { ...e, value, ...(setting === "margin" ? { margin: metaShape(meta) } : {}) } : e));
  /* A NEW ARTIFACT IS A CHANGE IN THE ACTIVITY FEED (Yash, 2026-11-25) —
     Added, reaching no customer or ship-to until it is assigned. */
  const t = nowOf(s) + 60_000;
  const edits: Edit[] = [{ setting, operation: "create", entityIds: [id], rowIds: [] }];
  const rec: ChangeRecord = {
    id: nextId(s),
    title: recordTitle(edits, new Map(entities.map((e) => [e.id, e]))),
    edits,
    source: "setup",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
  };
  set({ entities, meta: { ...s.meta, [id]: meta }, changes: [rec, ...s.changes], tick: s.tick + 1 });
  return id;
}

/** Name, description and setup fields — not logged (the log holds prices). */
export function updateSetup(id: string, patch: { name?: string; desc?: string; meta?: SetupMeta }) {
  const s = state;
  set({
    entities: s.entities.map((e) => (e.id === id ? { ...e, ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.desc !== undefined ? { desc: patch.desc } : {}), ...(patch.meta && e.setting === "margin" ? { margin: metaShape(patch.meta) } : {}) } : e)),
    meta: patch.meta ? { ...s.meta, [id]: patch.meta } : s.meta,
    tick: s.tick + 1,
  });
}

/** A SETUP SHEET'S EDITS, AS ONE CHANGE (Yash, 2026-11-18) — its rate (a
 *  tax's) and its own fields (name, description, hubs,
 *  address, Today's pricing, status), rewritten as the sheet settles, as
 *  savePricing. Returns the change id, or null when nothing differs. */
export function saveSetupChange(opts: {
  changeId: string | null;
  id: string;
  fields: { field: SetupField; from: string; to: string }[];
  /** `shape` — a margin template's as it was. */
  value?: { base: number; amount: number; shape?: MarginShape };
}): string | null {
  const s = state;
  const ent = s.entities.find((e) => e.id === opts.id)!;
  const was = opts.value && { ...ent, value: opts.value.base, margin: opts.value.shape ?? ent.margin };
  const moved = !!was && (was.value !== opts.value!.amount || JSON.stringify(was.margin) !== JSON.stringify(ent.margin));
  const v = moved ? opts.value! : null;
  const before = new Map(s.entities.map((e) => [e.id, e.id === opts.id && v ? was! : e]));
  const after = new Map(s.entities.map((e) => [e.id, e.id === opts.id && v ? { ...e, value: v.amount } : e]));
  const entities = v ? s.entities.map((e) => (e.id === opts.id ? { ...e, value: v.amount } : e)) : s.entities;
  const without = s.changes.filter((c) => c.id !== opts.changeId);
  const edits: Edit[] = [
    ...(v ? [{ setting: ent.setting, operation: "edit" as const, entityIds: [opts.id], amount: v.amount, rate: ent.setting === "margin" ? templateRate(after.get(opts.id)) : undefined, rowIds: [] }] : []),
    ...opts.fields.map((f) => ({ setting: ent.setting, operation: "edit" as const, entityIds: [opts.id], rowIds: [], ...f })),
  ];
  if (!edits.length) {
    set({ entities, changes: without });
    return null;
  }
  const proj = project(allOf(s), edits, after, before);
  const id = opts.changeId ?? nextId(s);
  const prev = s.changes.find((c) => c.id === opts.changeId);
  const t = prev?.madeAt ?? nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id,
    title: recordTitle(edits, after),
    edits,
    source: "setup",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: proj.noChange,
    lines: proj.lines,
    orders: ordersFor(proj.lines, rowMapOf(s), t, id),
  };
  set({ entities, changes: [rec, ...without], tick: prev ? s.tick : s.tick + 1 });
  return id;
}

export function setSetupActive(id: string, active: boolean) {
  const s = state;
  const e = s.entities.find((x) => x.id === id)!;
  const before: SetupSnapshot = { name: e.name, desc: e.desc ?? "", value: e.value, meta: metaOf(e, s.meta) };
  set({ meta: { ...s.meta, [id]: { ...metaOf(e, s.meta), active } }, tick: s.tick + 1 });
  logSetup(id, `status-${nowOf(state)}`, [active ? "Activated" : "Deactivated"], { before, action: active ? "Activated" : "Deactivated" });
  /* …and in the Activity feed, with the ship-tos that use it. */
  saveSetupChange({ changeId: null, id, fields: [{ field: "active", from: active ? "Inactive" : "Active", to: active ? "Active" : "Inactive" }] });
}

/** Write (or rewrite) one sheet session's entry in a record's activity. An
 *  empty list removes it — the sheet is back where it opened. */
export function logSetup(id: string, session: string, changes: string[], opts: { before?: SetupSnapshot; action?: string } = {}) {
  const s = state;
  const list = s.audit[id] ?? [];
  const prev = list.find((a) => a.session === session);
  const rest = list.filter((a) => a.session !== session);
  const entry: SetupAudit = { session, at: prev?.at ?? nowOf(s) + 60_000, by: CURRENT_USER, changes, before: opts.before ?? prev?.before, action: opts.action ?? prev?.action ?? "Edited" };
  const next = changes.length ? [entry, ...rest] : rest;
  set({ audit: { ...s.audit, [id]: next }, tick: prev ? s.tick : s.tick + 1 });
}

// ------------------------------------------------------- nearest market --

/** The active markets with a location, nearest first, from a place. */
export function nearestFrom(at: Point | null, s: Pick<State, "entities" | "meta"> = state): Candidate[] {
  if (!at) return [];
  const markets = s.entities
    .filter((e) => e.setting === "market")
    .map((e) => ({ e, m: metaOf(e, s.meta) }))
    .filter((x) => x.m.active)
    .map((x) => ({ id: x.e.id, point: x.m.point }));
  return rankMarkets(at, markets);
}
/** Where a market is: the address on its Pricing setup page. */
export function marketPoint(id: string): Point | null {
  const e = state.entities.find((x) => x.id === id);
  return (e && metaOf(e, state.meta).point) ?? null;
}
/** Where a ship-to is: the place set when it was added, else its town. */
export const shiptoPoint = (shiptoId: string, s: Pick<State, "points"> = state): Point | null => s.points[shiptoId] ?? townPoint(shiptoOf(shiptoId).address);
/** BULK RULES READ WHICH MARKETS NEAREST MARKET PICKED (Yash, 2026-12-10). */
export const marketViaOf = (rowId: string): MarketVia | undefined => state.marketVia[rowId];
/** The market nearest a ship-to, if it has a place and a market has one. */
export const nearestMarketFor = (shiptoId: string): string | null => nearestFrom(shiptoPoint(shiptoId, state), state)[0]?.id ?? null;
/* Off for the tenant, every customer is on its own market. */
export const modeOf = (customerId: string, s: Pick<State, "shiptoMode"> = state): ShiptoMode => (state.nearestOn ? s.shiptoMode[customerId] ?? "customer" : "customer");

/**
 * MARGIN SOURCE AND MARGINS BY HUB (Yash, 2026-12-22) — saved as they are
 * typed. One open sheet is one change, rewritten as it is edited and dropped
 * when it ends where it started. `log` is off while the customer has no
 * pricing yet. Returns the change's id.
 */
export function saveMarginSource(customerId: string, channel: Channel, before: MarginSource, after: MarginSource, changeId: string | null, log: boolean): string | null {
  const s = state;
  const marginSource = { ...s.marginSource, [ownKeyOf(customerId, channel)]: after };
  const moved = [...new Set([...Object.keys(before.hubs), ...Object.keys(after.hubs)])].filter((h) => marginOf(before.hubs[h]) !== marginOf(after.hubs[h]));
  const note = [
    before.from !== after.from ? `Margin source: ${MARGIN_FROM_LABEL[before.from]} → ${MARGIN_FROM_LABEL[after.from]}` : null,
    moved.length ? `Margins by hub · ${moved.map((h) => `${h}: ${marginSaid(marginOf(before.hubs[h]))} → ${marginSaid(marginOf(after.hubs[h]))}`).join(" · ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const prev = s.changes.find((c) => c.id === changeId);
  /* THE PRICES MOVE WITH IT — each ship-to that inherits goes to its hub's
     margin, or back to the customer's own, which is kept on its record. */
  const key = ownKeyOf(customerId, channel);
  const mine = (r: ConfigRow) => r.customerId === customerId && (r.channel === "3pl") === (channel === "3pl") && r.applied === "customer" && r.configured;
  const was = new Map(prev?.lines.map((l) => [l.rowId, l.beforeIds[0] ?? ""]));
  const own = s.customerOwn[key] ?? (after.from === "hub" ? allOf(s).find(mine) : undefined);
  const customerOwn = own ? { ...s.customerOwn, [key]: own } : s.customerOwn;
  const base = allOf(s).map((r) => (was.has(r.id) ? { ...r, margin: was.get(r.id)! } : r));
  const back = own && s.marginSource[key]?.from === "hub" ? base.map((r) => (mine(r) ? { ...r, margin: own.margin, vendorMargins: own.vendorMargins } : r)) : allOf(s);
  const landed = hubPriced(back, { ...s, marginSource });
  const ents = entityMapOf(s);
  const lines = stateProjection(base, new Map(landed.filter(mine).map((r) => [r.id, r])), ents).lines;
  const without = s.changes.filter((c) => c.id !== changeId);
  if (!log || !note) {
    set({ ...splitOf(landed), marginSource, customerOwn, changes: without });
    return null;
  }
  const id = prev?.id ?? nextId(s);
  const t = prev?.madeAt ?? nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id,
    title: note,
    edits: [],
    source: "customer",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines,
    orders: ordersFor(lines, new Map(landed.map((r) => [r.id, r])), t, id),
    customerId,
    note,
    channel: channel === "3pl" ? "3pl" : undefined,
  };
  set({ ...splitOf(landed), marginSource, customerOwn, changes: [rec, ...without], tick: prev ? s.tick : s.tick + 1 });
  return id;
}

/** What a multiple-fees change is made on. */
export type MultiFeeTarget = { kind: "customer"; customerId: string } | { kind: "shipto"; customerId: string; shiptoId: string };
/** The records a multiple-fees change writes: the prices that inherit the
 *  customer, or every price set up at the ship-to. First party only. */
export const multiFeeRows = (t: MultiFeeTarget): ConfigRow[] =>
  state.rows.filter((r) => r.configured && (t.kind === "customer" ? r.customerId === t.customerId && r.applied === "customer" : r.shiptoId === t.shiptoId));

/**
 * MULTIPLE FEES ON ONE ORDER (Yash, 2026-12-24) — saved as it is edited; one
 * open sheet is one change, dropped when it ends where it started. On a
 * ship-to it covers all its products, and they move to Ship-to pricing as any
 * other ship-to change moves one. `baseline` is the records as the sheet
 * found them; `moved` are the ones the sheet has moved for another reason.
 */
export function saveMultiFee(opts: { target: MultiFeeTarget; baseline: ConfigRow[]; after: MultiFee; note: string | null; changeId: string | null; moved?: string[] }): string | null {
  const s = state;
  const { target, after, note } = opts;
  const base = new Map(opts.baseline.map((r) => [r.id, r]));
  const shipto = target.kind === "shipto";
  const rows = s.rows.map((r) => {
    const b = base.get(r.id);
    if (!b) return r;
    if (!note) return { ...r, multiFee: b.multiFee, applied: opts.moved?.includes(r.id) ? r.applied : b.applied };
    return { ...r, multiFee: after, applied: shipto ? ("shipto" as const) : r.applied };
  });
  const customerOwn = { ...s.customerOwn };
  const own = customerOwn[target.customerId];
  if (!shipto && own) customerOwn[target.customerId] = { ...own, multiFee: after };
  /* THE CUSTOMER KEEPS ITS PRICING when its last inheriting ship-to leaves. */
  if (shipto && !own && !rows.some((r) => r.customerId === target.customerId && r.applied === "customer" && r.configured)) {
    const was = opts.baseline.find((r) => r.applied === "customer");
    if (was) customerOwn[target.customerId] = was;
  }
  const without = s.changes.filter((c) => c.id !== opts.changeId);
  if (!note) {
    set({ rows, customerOwn, changes: without });
    return null;
  }
  const prev = s.changes.find((c) => c.id === opts.changeId);
  const id = prev?.id ?? nextId(s);
  const t = prev?.madeAt ?? nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id,
    title: note,
    /* No price moves; the edit names the ship-to's prices so their history lists it. */
    edits: shipto ? [{ setting: "fee", operation: "set", entityIds: [], rowIds: opts.baseline.map((r) => r.id) }] : [],
    source: shipto ? "shiptoInline" : "customer",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
    customerId: target.customerId,
    note,
  };
  set({ rows, customerOwn, changes: [rec, ...without], tick: prev ? s.tick : s.tick + 1 });
  return id;
}

/** THE TENANT SETTING (Yash, 2026-12-03) — logged like every other change. */
export function setNearestOn(on: boolean): void {
  const s = state;
  if (s.nearestOn === on) return;
  const t = nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id: nextId(s),
    title: "Settings",
    edits: [],
    source: "customer",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
    note: `Nearest market for ship-tos: ${on ? "Off → On" : "On → Off"}`,
  };
  set({ nearestOn: on, changes: [rec, ...s.changes], tick: s.tick + 1 });
}

/** LOCATION-BASED TAXES (Yash, 2026-12-05) — the tenant setting, logged
 *  like nearest market. */
export function setLocationTaxOn(on: boolean): void {
  const s = state;
  const tenant = currentTenant();
  if (s.locationTaxOn[tenant] === on) return;
  const t = nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id: nextId(s),
    title: "Settings",
    edits: [],
    source: "customer",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
    note: `Location-based taxes: ${on ? "Off → On" : "On → Off"}`,
  };
  set({ locationTaxOn: { ...s.locationTaxOn, [tenant]: on }, changes: [rec, ...s.changes], tick: s.tick + 1 });
}

/** The pricing a customer's new or reset ship-to starts from. */
function customerDefault(s: State, customerId: string): ConfigRow | null {
  return (
    s.customerOwn[customerId] ??
    s.rows.find((r) => r.customerId === customerId && r.applied === "customer" && r.configured) ??
    s.rows.find((r) => r.customerId === customerId && r.configured) ??
    null
  );
}

const marketName = (s: State, id: string) => s.entities.find((e) => e.id === id)?.name ?? "";
/** "Pecos · nearest, 24 mi (next: Midland, 98 mi)" — why the system picked it. */
const whyText = (s: State, id: string, via: { miles: number; next?: Candidate }) =>
  `${marketName(s, id)} · nearest, ${via.miles} mi${via.next ? ` (next: ${marketName(s, via.next.id)}, ${via.next.miles} mi)` : ""}`;

/**
 * THE LOOKUP — each row takes the nearest market to its ship-to; a ship-to
 * with no place, or no market with a location, keeps its market (the default).
 * Logged as one change, Made via: System. Rows a person set are left alone
 * unless `force` (a reset, or moving every ship-to over).
 */
function assignNearest(rowIds: string[], opts: { force?: boolean; base?: (r: ConfigRow) => ConfigRow; note?: (n: number, first: string) => string; marketOnly?: boolean } = {}): string | null {
  const s = state;
  const ids = new Set(rowIds);
  const targets = new Map<string, ConfigRow>();
  const marketVia = { ...s.marketVia };
  let first = "";
  for (const row of s.rows) {
    if (!ids.has(row.id)) continue;
    if (!opts.force && s.marketVia[row.id]?.by === "manual") continue;
    const ranked = nearestFrom(shiptoPoint(row.shiptoId, s), s);
    const from = opts.base ? opts.base(row) : row;
    if (!ranked.length) {
      if (opts.base) targets.set(row.id, from);
      delete marketVia[row.id];
      continue;
    }
    const via = { by: "system" as const, miles: ranked[0].miles, next: ranked[1] };
    marketVia[row.id] = via;
    first ||= whyText(s, ranked[0].id, via);
    /* A DRAFT'S MARKET ONLY — the ship-to stays unconfigured. */
    targets.set(row.id, opts.marketOnly ? { ...from, market: ranked[0].id } : { ...from, market: ranked[0].id, applied: "shipto", configured: from.configured || !!from.rateType });
  }
  const n = new Set([...targets.keys()].map((id) => s.rows.find((r) => r.id === id)!.shiptoId)).size;
  const id = writeStates(targets, {
    source: "system",
    by: "System",
    note: opts.note ? opts.note(n, first) : n === 1 ? `Market assigned: ${first}` : `Nearest market assigned · ${n} ship-tos`,
    marketVia,
  });
  if (!id) set({ marketVia });
  return id;
}

/* THE UPDATE PLAYS OUT (Yash, 2026-12-03) — every switch shows its count
   going up, however small; about 150 records a second, 2–20 s. The records
   change when it finishes. A second update for the same customer joins the
   one running. */
const jobQueue = new Map<string, { applies: (() => string | null)[]; timer: number }>();
function runJob(customerId: string, records: number, apply: () => string | null): void {
  const s = state;
  const was = s.jobs[customerId];
  const q = jobQueue.get(customerId);
  if (!was && !records) return void apply();
  if (was && q) {
    q.applies.push(apply);
    set({ jobs: { ...s.jobs, [customerId]: { ...was, total: was.total + records } } });
    return;
  }
  const queue = { applies: [apply], timer: 0 };
  jobQueue.set(customerId, queue);
  set({ jobs: { ...s.jobs, [customerId]: { customerId, total: records, progress: 0 } } });
  const beat = 200;
  const tick = () => {
    const job = state.jobs[customerId];
    if (!job) return void jobQueue.delete(customerId);
    const beats = Math.min(100, Math.max(10, Math.ceil(job.total / 30)));
    const progress = Math.min(job.total, job.progress + Math.max(1, Math.ceil(job.total / beats)));
    if (progress < job.total) {
      set({ jobs: { ...state.jobs, [customerId]: { ...job, progress } } });
      queue.timer = window.setTimeout(tick, beat);
      return;
    }
    jobQueue.delete(customerId);
    const { [customerId]: _done, ...rest } = state.jobs;
    set({ jobs: rest });
    queue.applies.forEach((a) => a());
    toast.success(`Markets updated · ${customerOf(customerId).name} · ${plural(job.total, "record")}`);
  };
  queue.timer = window.setTimeout(tick, beat);
}
/** The customer whose markets are being updated now, if any. */
export const jobFor = (customerId: string | null | undefined, s: Pick<State, "jobs"> = state): MarketJob | null => (customerId ? s.jobs[customerId] ?? null : null);
export const jobMessage = (customerId: string) =>
  `Markets for ${customerOf(customerId).name} are being updated. Please wait for it to finish before making another change.`;

/**
 * RESET TO DEFAULT (Yash, 2026-12-02) — everything goes back to the default
 * configuration: for a customer on Nearest market, its pricing with the
 * nearest market, looked up again and logged as System.
 */
export function resetToDefault(rowId: string): string | null {
  const s = state;
  const row = s.rows.find((r) => r.id === rowId);
  const rec = row && customerDefault(s, row.customerId);
  if (!row || !rec) return null;
  return assignNearest([rowId], {
    force: true,
    base: (r) => ({ ...r, rateType: rec.rateType, market: rec.market, margin: rec.margin, fees: rec.fees, taxes: rec.taxes, adders: rec.adders, multiFee: rec.multiFee, configured: true }),
    note: (_n, first) => `Reset to default · Market: ${first || marketName(s, rec.market)}`,
  });
}

/**
 * A CUSTOMER'S MARKET SOURCE (PM, 2026-12-02) — Customer pricing (one
 * market), Nearest market, or Hub pricing (each hub's own). New ship-tos
 * follow it from the moment it is picked; logged on the customer. On Nearest
 * market, ship-tos with no market yet get theirs at once (System).
 */
export function setShiptoMode(customerId: string, mode: ShiptoMode, market?: string, opts: { existing?: boolean } = {}): void {
  const moved = logMode(customerId, mode);
  /* ONE MARKET TO ANOTHER is not a mode change, but still an update. */
  if (!moved && !(mode === "customer" && market && market !== customerDefault(state, customerId)?.market)) return;
  /* THE RECORDS IT REWRITES — unconfigured ship-tos, and the existing ones
     when asked — counted now, written when the update finishes. */
  const open = mode === "nearest"
    ? state.rows.filter((r) => r.customerId === customerId && (!r.configured || !r.market))
    : market ? state.rows.filter((r) => r.customerId === customerId && !r.configured && r.market !== market) : [];
  const existing = opts.existing ? existingOff(customerId, mode, market).length : 0;
  runJob(customerId, open.length + existing, () => {
    /* NEW & UNCONFIGURED ONLY (Yash, 2026-12-03) — the ship-tos inheriting
       the customer's pricing keep their market, on Ship-to pricing now. */
    keepOwn(customerId);
    if (!opts.existing) detachInheriting(customerId);
    /* The customer's own market is the one picked. */
    if (mode === "customer" && market) setOwnMarket(customerId, market);
    if (mode !== "nearest") {
      /* ONE MARKET AGAIN — unconfigured ship-tos take it. */
      const now = market ? state.rows.filter((r) => r.customerId === customerId && !r.configured && r.market !== market) : [];
      if (!now.length) return null;
      const marketVia = { ...state.marketVia };
      now.forEach((r) => delete marketVia[r.id]);
      return writeStates(new Map(now.map((r) => [r.id, { ...r, market: market! }])), {
        source: "customer",
        customerId,
        note: `Market: ${marketName(state, market!)} · ${plural(new Set(now.map((r) => r.shiptoId)).size, "unconfigured ship-to")}`,
        marketVia,
      });
    }
    /* NEW AND UNCONFIGURED SHIP-TOS take the customer's pricing with their
       nearest market; a priced one with no market gets its market. */
    const d = customerDefault(state, customerId);
    const empty = state.rows.filter((r) => r.customerId === customerId && (!r.configured || !r.market));
    if (!empty.length) return null;
    const n = new Set(empty.map((r) => r.shiptoId)).size;
    return assignNearest(
      empty.map((r) => r.id),
      {
        base: d ? (r) => (r.configured ? r : { ...r, rateType: d.rateType, margin: d.margin, fees: d.fees, taxes: d.taxes, adders: d.adders, multiFee: d.multiFee, configured: true }) : undefined,
        note: (k, first) => (k === 1 ? `Market assigned: ${first}` : `Nearest market assigned · ${plural(n, "ship-to")}`),
      }
    );
  });
  if (opts.existing) runJob(customerId, 0, () => moveExisting(customerId));
}

/** The customer's market source changes — logged on the customer. */
function logMode(customerId: string, mode: ShiptoMode): boolean {
  const s = state;
  const was = modeOf(customerId, s);
  if (was === mode) return false;
  const t = nowOf(s) + 60_000;
  const rec: ChangeRecord = {
    id: nextId(s),
    title: "Market",
    edits: [],
    source: "customer",
    by: CURRENT_USER,
    madeAt: t,
    effectiveAt: t,
    status: "applied",
    noChange: 0,
    lines: [],
    orders: [],
    customerId,
    note: `Market: ${was === "nearest" ? "Nearest market" : "One market"} → ${mode === "nearest" ? "Nearest market" : "One market"}`,
  };
  set({ shiptoMode: { ...s.shiptoMode, [customerId]: mode }, changes: [rec, ...s.changes], tick: s.tick + 1 });
  return true;
}

/**
 * CONFIGURING A CUSTOMER UPDATES ITS SHIP-TOS (Yash, 2026-12-03) — on
 * Configure pricing, not before: the market source is logged, and every
 * unconfigured ship-to takes the customer's pricing (on Nearest market, with
 * its nearest market) as an update that plays out.
 */
export function configureShiptos(customerId: string, nearest: boolean): void {
  logMode(customerId, nearest ? "nearest" : "customer");
  const open = state.rows.filter((r) => r.customerId === customerId && !r.configured);
  runJob(customerId, open.length, () => {
    if (!nearest) return inheritUnpriced(customerId);
    const d = customerDefault(state, customerId);
    const now = state.rows.filter((r) => r.customerId === customerId && !r.configured);
    if (!d || !now.length) return null;
    const n = new Set(now.map((r) => r.shiptoId)).size;
    return assignNearest(
      now.map((r) => r.id),
      {
        base: (r) => ({ ...r, rateType: d.rateType, margin: d.margin, fees: d.fees, taxes: d.taxes, adders: d.adders, multiFee: d.multiFee, configured: true }),
        note: () => `Customer pricing inherited · nearest market · ${plural(n, "ship-to")}`,
      }
    );
  });
}

/**
 * SAVE AS DRAFT WRITES THE MARKET (Yash, 2026-12-03) — an unconfigured
 * customer's market setting reaches its unconfigured ship-tos as an update
 * that plays out: Nearest market gives each its nearest, one market gives
 * them that one. Only the market — they stay unconfigured until Configure
 * pricing.
 */
export function saveDraftMarket(customerId: string, nearest: boolean, market?: string): void {
  logMode(customerId, nearest ? "nearest" : "customer");
  const open = () => state.rows.filter((r) => r.customerId === customerId && !r.configured && (nearest || (!!market && r.market !== market)));
  if (!nearest && !market) return;
  runJob(customerId, open().length, () => {
    const now = open();
    if (!now.length) return null;
    const n = new Set(now.map((r) => r.shiptoId)).size;
    if (nearest) return assignNearest(now.map((r) => r.id), { marketOnly: true, note: () => `Market saved as draft · nearest market · ${plural(n, "ship-to")}` });
    const marketVia = { ...state.marketVia };
    now.forEach((r) => delete marketVia[r.id]);
    return writeStates(new Map(now.map((r) => [r.id, { ...r, market: market! }])), {
      source: "customer",
      customerId,
      note: `Market saved as draft · ${marketName(state, market!)} · ${plural(n, "ship-to")}`,
      marketVia,
    });
  });
}

/** A configured ship-to that takes its market from the customer: it
 *  inherits the customer's pricing, or Nearest market looked it up. */
const inherits = (r: ConfigRow, s: Pick<State, "marketVia">) => r.configured && (r.applied === "customer" || s.marketVia[r.id]?.by === "system");

/**
 * THE EXISTING SHIP-TOS A SWITCH WOULD MOVE (Yash, 2026-12-03) — only the
 * ones inheriting from the customer; a ship-to with its own pricing is never
 * touched.
 */
export function existingOff(customerId: string, mode: ShiptoMode, market?: string, s: Pick<State, "rows" | "shiptoMode" | "marketVia"> = state): ConfigRow[] {
  return s.rows.filter(
    (r) =>
      r.customerId === customerId &&
      inherits(r, s) &&
      (mode === "nearest" ? !s.marketVia[r.id] : r.applied !== "customer" || (!!market && r.market !== market))
  );
}

/** Ship-tos inheriting the customer's pricing move to their own, as they are. */
function detachInheriting(customerId: string): void {
  const s = state;
  const mine = s.rows.filter((r) => r.customerId === customerId && inherits(r, s));
  if (!mine.length) return;
  const ids = new Set(mine.map((r) => r.id));
  /* A market Nearest market looked up is the ship-to's own from now. */
  const marketVia = { ...s.marketVia };
  mine.forEach((r) => {
    if (marketVia[r.id]?.by === "system") delete marketVia[r.id];
  });
  set({ marketVia, rows: s.rows.map((r) => (ids.has(r.id) ? { ...r, applied: "shipto" as const } : r)), tick: s.tick + 1 });
}

/** The customer keeps its pricing as its own record when ship-tos stop inheriting it. */
function keepOwn(customerId: string): void {
  const s = state;
  const d = customerDefault(s, customerId);
  if (d && !s.customerOwn[customerId]) set({ customerOwn: { ...s.customerOwn, [customerId]: { ...d, applied: "customer", configured: true } } });
}

function setOwnMarket(customerId: string, market: string): void {
  const s = state;
  const d = customerDefault(s, customerId);
  if (!d) return;
  set({ customerOwn: { ...s.customerOwn, [customerId]: { ...d, market, applied: "customer", configured: true } } });
}

/** The customer's priced rows not on its ship-to pricing yet. */
export function rowsOffMode(customerId: string, s: Pick<State, "rows" | "shiptoMode" | "marketVia"> = state): ConfigRow[] {
  const mode = modeOf(customerId, s);
  return s.rows.filter(
    (r) =>
      r.customerId === customerId &&
      r.configured &&
      /* A market set by hand stays — a manual change is never overwritten. */
      (mode === "nearest" ? !s.marketVia[r.id] : r.applied !== "customer")
  );
}

/** MOVE THE EXISTING SHIP-TOS onto the customer's ship-to pricing — asked
 *  after the setting changes; they stay as they are unless moved. */
export function moveExisting(customerId: string): string | null {
  const mode = modeOf(customerId);
  const mine = existingOff(customerId, mode, mode === "customer" ? customerDefault(state, customerId)?.market : undefined);
  if (!mine.length) return null;
  const n = new Set(mine.map((r) => r.shiptoId)).size;
  if (mode === "nearest") return assignNearest(mine.map((r) => r.id), { note: () => `Nearest market assigned · ${plural(n, "ship-to")}` });
  const d = customerDefault(state, customerId);
  if (!d) return null;
  const targets = new Map(
    mine.map((r) => [r.id, { ...r, rateType: d.rateType, market: d.market, margin: d.margin, fees: d.fees, taxes: d.taxes, adders: d.adders, multiFee: d.multiFee, applied: "customer" as const }])
  );
  const marketVia = { ...state.marketVia };
  mine.forEach((r) => delete marketVia[r.id]);
  return writeStates(targets, { source: "customer", customerId, note: `Moved to ${MODE_LABEL[mode].toLowerCase()} · ${plural(n, "ship-to")}`, marketVia });
}

/** RESET TO NEAREST MARKET — a market changed by hand goes back to the lookup's. */
export function resetToNearest(rowId: string): string | null {
  const row = state.rows.find((r) => r.id === rowId);
  if (!row) return null;
  assignNearest([rowId], { force: true, note: (_n, first) => `Reset to nearest market · ${first}` });
  return state.rows.find((r) => r.id === rowId)?.market ?? null;
}

/**
 * A CUSTOMER'S PRICING REACHES ITS UNPRICED SHIP-TOS (Yash, 2026-12-02) —
 * when a customer is configured, every ship-to not priced yet inherits it.
 * A market the nearest-market lookup gave stays (the ship-to keeps its own).
 */
export function inheritUnpriced(customerId: string): string | null {
  const s = state;
  const d = customerDefault(s, customerId);
  if (!d) return null;
  const mine = s.rows.filter((r) => r.customerId === customerId && !r.configured);
  if (!mine.length) return null;
  const targets = new Map(
    mine.map((r) => {
      const keep = !!s.marketVia[r.id] && !!r.market;
      return [r.id, { ...r, rateType: d.rateType, market: keep ? r.market : d.market, margin: d.margin, fees: d.fees, taxes: d.taxes, adders: d.adders, multiFee: d.multiFee, applied: keep ? ("shipto" as const) : ("customer" as const), configured: true }];
    })
  );
  const n = new Set(mine.map((r) => r.shiptoId)).size;
  return writeStates(targets, { source: "customer", customerId, configures: true, note: `Customer pricing inherited · ${plural(n, "ship-to")}` });
}

export interface NewShipto {
  customerId: string;
  name: string;
  address: string;
  point: Point | null;
  products: string[];
  /** Markets picked by hand in the form, by product. */
  markets: Record<string, string>;
}

/**
 * ADD A SHIP-TO (Yash, 2026-12-02) — the live form's Pricing Setup, on the
 * customer's market: one market inherits it, Nearest market looks the
 * market up (logged as
 * System). A market picked by hand in the form is the person's.
 */
export function addShipto(n: NewShipto): { shiptoId: string; changeIds: string[] } {
  const s0 = state;
  const mode = modeOf(n.customerId, s0);
  const k = s0.rows.filter((r) => r.customerId === n.customerId).map((r) => r.shiptoId).filter((id, i, a) => a.indexOf(id) === i).length + 1;
  let sid = `${n.customerId}-n${k}`;
  for (let i = 2; s0.rows.some((r) => r.shiptoId === sid); i++) sid = `${n.customerId}-n${k}-${i}`;
  const ship: ShipTo = { id: sid, customerId: n.customerId, name: n.name, account: "", address: n.address, tz: "CT", isNew: true };
  registerVolume([], [ship]);
  const d = customerDefault(s0, n.customerId);
  const blank = (pid: string): ConfigRow => ({
    id: `${sid}~${pid}`,
    customerId: n.customerId,
    shiptoId: sid,
    productId: pid,
    rateType: "",
    market: "",
    margin: "",
    fees: [],
    taxes: [],
    adders: [],
    discount: d?.discount ?? 0,
    applied: mode === "nearest" ? "shipto" : "customer",
    configured: false,
    base: 2.4 + Math.round(h01(`b${sid}${pid}`) * 1100) / 1000,
  });
  const blanks = n.products.map(blank);
  set({ rows: [...s0.rows, ...blanks], points: n.point ? { ...s0.points, [sid]: n.point } : s0.points });
  const ids: string[] = [];
  /* A CUSTOMER WITH NOTHING PRICED YET — on Nearest market the new ship-to
     still gets its market; the rest stays unconfigured. */
  if (!d) {
    const hand = Object.keys(n.markets).length;
    if (hand) {
      const marketVia = { ...state.marketVia };
      const t = new Map(blanks.filter((r) => n.markets[r.productId]).map((r) => {
        marketVia[r.id] = { by: "manual", who: CURRENT_USER };
        return [r.id, { ...r, market: n.markets[r.productId] }];
      }));
      const own = writeStates(t, { source: "shiptoInline", customerId: n.customerId, note: `Ship-to added: ${n.name} · ${MODE_LABEL[mode].toLowerCase()}`, marketVia });
      if (own) ids.push(own);
    }
    if (mode === "nearest") {
      const sys = assignNearest(blanks.filter((r) => !n.markets[r.productId]).map((r) => r.id));
      if (sys) ids.push(sys);
    }
    return { shiptoId: sid, changeIds: ids };
  }
  /* THE PERSON'S CHANGE: the ship-to set up on the customer's pricing. */
  const marketVia = { ...state.marketVia };
  const targets = new Map(
    blanks.map((r) => {
      const hand = n.markets[r.productId];
      if (hand) marketVia[r.id] = { by: "manual", who: CURRENT_USER };
      const market = hand ?? (mode === "customer" ? d.market : "");
      /* A market picked by hand on a customer-priced ship-to gives it its own pricing. */
      const applied = hand && mode !== "nearest" ? ("shipto" as const) : r.applied;
      return [r.id, { ...r, rateType: d.rateType, market, margin: d.margin, fees: d.fees, taxes: d.taxes, adders: d.adders, multiFee: d.multiFee, applied, configured: true }];
    })
  );
  const own = writeStates(targets, { source: "shiptoInline", configures: true, customerId: n.customerId, note: `Ship-to added: ${n.name} · ${MODE_LABEL[mode].toLowerCase()}`, marketVia });
  if (own) ids.push(own);
  /* THE SYSTEM'S CHANGE: the nearest market, for every product not picked by hand. */
  if (mode === "nearest") {
    const auto = blanks.filter((r) => !n.markets[r.productId]).map((r) => r.id);
    const sys = auto.length ? assignNearest(auto) : null;
    if (sys) ids.push(sys);
    /* NO MARKET FOUND — the row keeps the default: the customer's market. */
    const left = state.rows.filter((r) => auto.includes(r.id) && !r.market);
    if (left.length) writeStates(new Map(left.map((r) => [r.id, { ...r, market: d.market }])), { source: "system", by: "System", note: `No market with a location · ${marketName(state, d.market)} kept` });
  }
  return { shiptoId: sid, changeIds: ids };
}

/** The fee rule engine's changes and fee names, mirrored into the log. */
export function setTaxLog(taxChanges: ChangeRecord[]) {
  set({ taxChanges });
}
export function setFeeLog(feeEnts: Entity[], feeChanges: ChangeRecord[]) {
  set({ feeEnts, feeChanges });
}
/** The rows and names right now — for a store outside React (the fees). */
export const logSnapshot = () => ({ rows: state.rows, tplRows: state.tplRows, customerOwn: state.customerOwn, ents: entityMapOf(state) });

export function useChangeLog() {
  const s = React.useSyncExternalStore(subscribe, () => state);
  /* THE TENANT'S PRICES (2026-12-07) — All shows every price; a tenant its own customers'. */
  const tenant = useTenant();
  const rows = React.useMemo(() => (tenant === "all" ? s.rows : s.rows.filter((r) => customerIn(r.customerId, tenant))), [s.rows, tenant]);
  const tplRows = React.useMemo(() => (tenant === "all" ? s.tplRows : s.tplRows.filter((r) => customerIn(r.customerId, tenant))), [s.tplRows, tenant]);
  const entityMap = React.useMemo(() => entityMapOf(s), [s.entities, s.feeEnts]); // eslint-disable-line react-hooks/exhaustive-deps
  const latestId = React.useMemo(() => latestIdOf(s.changes), [s.changes]);
  const changes = React.useMemo(
    () => (s.feeChanges.length || s.taxChanges.length ? [...s.changes, ...s.feeChanges, ...s.taxChanges] : s.changes),
    [s.changes, s.feeChanges, s.taxChanges],
  );
  return {
    changes,
    rows,
    /** The 3PL records (Vendor pricing, 2026-12-16). */
    tplRows,
    tenant,
    customerOwn: s.customerOwn,
    marginSource: s.marginSource,
    entities: s.entities,
    meta: s.meta,
    audit: s.audit,
    entityMap,
    latestId,
    now: nowOf(s),
    shiptoMode: s.shiptoMode,
    nearestOn: s.nearestOn,
    locationTaxOn: s.locationTaxOn[tenant],
    marketVia: s.marketVia,
    points: s.points,
    jobs: s.jobs,
  };
}

/* Seeded after metaOf and its tables exist. */
state = { ...state, meta: SEED_META() };

/* HILL COUNTRY BUILDERS IS ON NEAREST MARKET (Yash, 2026-12-02) — jobsites
   across Austin, Kerrville, Fredericksburg and Boerne, each on the nearest of
   Austin or San Antonio, looked up when it was added. Its own pricing is the
   customer record every ship-to started from. One Fredericksburg site was put
   on Austin by hand. Tejas Waste Services (San Antonio, New Braunfels,
   Seguin) and South Plains Cotton (Lubbock) are on it too; a ship-to not
   priced yet still has its market. */
for (const cid of ["hill-country", "tejas", "south-plains"]) {
  const s = state;
  const start = s.rows.find((r) => r.customerId === cid && r.applied === "customer" && r.configured);
  const marketVia: Record<string, MarketVia> = { ...s.marketVia };
  let manualDone = false;
  const rows = s.rows.map((r) => {
    if (r.customerId !== cid) return r;
    const ranked = nearestFrom(shiptoPoint(r.shiptoId, s), s);
    if (!ranked.length) return r;
    const at = shiptoOf(r.shiptoId).address;
    if (cid === "hill-country" && !manualDone && at.endsWith("Fredericksburg, TX") && ranked[0].id !== "k-austin") {
      manualDone = true;
      const mine = s.rows.filter((x) => x.shiptoId === r.shiptoId).map((x) => x.id);
      mine.forEach((id) => (marketVia[id] = { by: "manual", who: "Priya Nair" }));
    }
    if (marketVia[r.id]?.by === "manual") return { ...r, market: "k-austin", applied: "shipto" as const };
    marketVia[r.id] = { by: "system", miles: ranked[0].miles, next: ranked[1] };
    return { ...r, market: ranked[0].id, applied: "shipto" as const };
  });
  state = {
    ...s,
    rows,
    marketVia,
    shiptoMode: { ...s.shiptoMode, [cid]: "nearest" },
    customerOwn: start ? { ...s.customerOwn, [cid]: start } : s.customerOwn,
  };
}

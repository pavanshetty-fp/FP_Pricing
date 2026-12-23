/*
  MULTIPLE FEES ON ONE ORDER (Yash, 2026-12-24) — what a customer pays when an
  order has more than one fee. Off by default. Kept on the pricing record, as
  pass-through is: a customer's reaches the prices that inherit it; changed on
  a ship-to, it covers all its products and they stop inheriting.

  On an order, of the fees picked here only:
  1. of the ones never charged together, the highest stays;
  2. highest to lowest, anything over the limit is dropped;
  3. the highest is charged in full, the rest at the percentage.
  Any other fee is charged in full and does not count toward the limit.
*/

export interface MultiFee {
  on: boolean;
  /** Fees that can be reduced or dropped — fee ids. */
  fees: string[];
  /** Of those, the ones never charged together. */
  never: string[];
  /** Most of these fees on one order; null is no limit. */
  max: number | null;
  /** Percent charged for each fee after the highest, as typed; blank is 100. */
  percent: string;
}

export const NO_MULTI: MultiFee = { on: false, fees: [], never: [], max: null, percent: "" };

export const percentOf = (m: Pick<MultiFee, "percent">) => (m.percent.trim() === "" ? 100 : Math.min(100, Math.max(0, Number(m.percent) || 0)));

/** Digits and one decimal point, 0 to 100. */
export const cleanShare = (v: string) => {
  const [whole, ...rest] = v.replace(/[^0-9.]/g, "").split(".");
  const t = rest.length ? `${whole}.${rest.join("")}` : whole;
  return Number(t) > 100 ? "100" : t;
};

export interface FeeCut {
  kind: "reduced" | "dropped";
  /** Dropped: the fee it is never charged with, or over the limit. */
  because: "together" | "limit" | "percent";
  /** The fee that stayed instead (never charged together). */
  kept?: string;
}
export interface Settled {
  id: string;
  /** What is charged. */
  amount: number;
  cut?: FeeCut;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** What each fee on an order comes to. `lines` carry final dollar amounts. */
export function settleFees(lines: { id: string; amount: number }[], m: MultiFee | undefined): Settled[] {
  if (!m?.on) return lines.map((l) => ({ ...l }));
  const cuts = new Map<string, { amount: number; cut?: FeeCut }>();
  /* HIGHEST FIRST; equal amounts keep their order. A $0 fee takes no place. */
  let left = lines.filter((l) => m.fees.includes(l.id) && l.amount > 0).sort((a, b) => b.amount - a.amount);
  const together = left.filter((l) => m.never.includes(l.id));
  together.slice(1).forEach((l) => cuts.set(l.id, { amount: 0, cut: { kind: "dropped", because: "together", kept: together[0].id } }));
  left = left.filter((l) => !cuts.has(l.id));
  const share = percentOf(m);
  left.forEach((l, i) => {
    if (m.max !== null && i >= m.max) cuts.set(l.id, { amount: 0, cut: { kind: "dropped", because: "limit" } });
    else if (i > 0 && share < 100) cuts.set(l.id, { amount: cents((l.amount * share) / 100), cut: { kind: "reduced", because: "percent" } });
  });
  return lines.map((l) => ({ id: l.id, amount: l.amount, ...cuts.get(l.id) }));
}

/** Why a fee is not charged in full, for its line on the order. */
export function cutText(cut: FeeCut, m: MultiFee, nameOf: (id: string) => string): string {
  if (cut.because === "together") return `Never charged with ${nameOf(cut.kept!)}`;
  if (cut.because === "limit") return `Over the limit of ${m.max}`;
  return `Charged at ${percentOf(m)}%`;
}

/** How a change states the setting, or null when it did not move. */
export function multiNote(was: MultiFee | undefined, now: MultiFee, nameOf: (id: string) => string): string | null {
  const a = was ?? NO_MULTI;
  const names = (ids: string[]) => ids.map(nameOf).join(", ") || "None";
  const same = (x: string[], y: string[]) => [...x].sort().join() === [...y].sort().join();
  const max = (m: MultiFee) => (m.max === null ? "No limit" : String(m.max));
  const parts = [
    a.on !== now.on && `${a.on ? "On" : "Off"} → ${now.on ? "On" : "Off"}`,
    !same(a.fees, now.fees) && `Can be reduced or dropped: ${names(a.fees)} → ${names(now.fees)}`,
    !same(a.never, now.never) && `Never charged together: ${names(a.never)} → ${names(now.never)}`,
    a.max !== now.max && `Most on one order: ${max(a)} → ${max(now)}`,
    percentOf(a) !== percentOf(now) && `Other fees at: ${percentOf(a)}% → ${percentOf(now)}%`,
  ].filter(Boolean);
  return parts.length ? `Multiple fees on one order · ${parts.join(" · ")}` : null;
}

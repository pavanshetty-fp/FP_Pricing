import { CUSTOMERS } from "./seed";
import type { ConfigRow, Entity, EntityMap, VendorMarginRow } from "./changeLog";
import { VENDORS } from "./vendors";

/*
  VENDOR PRICING + 3PL CONFIGURATION (Yash, 2026-12-16) — from the
  vendor-pricing mock (fp-mockups.vercel.app/vendor-pricing) and its summary.

  Every ship-to × product has two pricing records: first party (the tenant
  delivers) and 3PL (a vendor delivers, the tenant bills). The 3PL record is
  the same form as first party (dev, "3PL Pricing"), with one more rate type:
  **Vendor pricing** — the vendor supplies the base price on each order, so
  Pricing only sets what goes on top. Its margin is set per vendor: a default
  row for every vendor, and vendor-specific rows for the vendors named.

  Vendor = carrier: the roster is the fee and freight one (`VENDORS`).
  Pass-through (fees and taxes, with a markup) is Phase 2.
*/

export type Channel = "first" | "3pl";
export type ModeView = Channel | "both";
export const CHANNEL_LABEL: Record<Channel, string> = { first: "First party", "3pl": "3PL" };
export const MODE_OPTIONS: { value: ModeView; label: string }[] = [
  { value: "first", label: "First party" },
  { value: "3pl", label: "3PL" },
  { value: "both", label: "Both" },
];

/** The 3PL-only rate type: the vendor supplies the base price on the order. */
export const VENDOR_RATE_ID = "r-vendor-pricing";
export const VENDOR_RATE: Entity = {
  id: VENDOR_RATE_ID,
  setting: "rateType",
  name: "Vendor pricing",
  desc: "The vendor submits the base price on each 3PL order",
};
export const isVendorRate = (r: Pick<ConfigRow, "rateType">) => r.rateType === VENDOR_RATE_ID;
/** What the Base price cell says on a Vendor pricing record. */
export const VENDOR_BASE = "Vendor provided";

const TPL = "~3pl";
export const tplIdOf = (rowId: string) => `${rowId}${TPL}`;
/** The first-party record a 3PL record pairs with (fees read it by scope). */
export const fpIdOf = (rowId: string) => (rowId.endsWith(TPL) ? rowId.slice(0, -TPL.length) : rowId);
export const channelOf = (r: Pick<ConfigRow, "channel">): Channel => (r.channel === "3pl" ? "3pl" : "first");
/** A customer's own 3PL record is kept under this key. */
export const ownKeyOf = (customerId: string, channel: Channel) => (channel === "3pl" ? `${customerId}${TPL}` : customerId);
/** A channel's own records, keyed by customer id. */
export function ownFor(own: Record<string, ConfigRow>, channel: Channel): Record<string, ConfigRow> {
  const out: Record<string, ConfigRow> = {};
  for (const c of CUSTOMERS) {
    const r = own[ownKeyOf(c.id, channel)];
    if (r) out[c.id] = r;
  }
  return out;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/** Ship-tos served by a 3PL — the bulk rules' sample split (one in five). */
export const servedBy3pl = (shiptoId: string) => hash(`src${shiptoId}`) > 0.8;

/* Vendor-specific rows, rotated so the seed has a default only, a default
   plus one vendor, and a default plus a group. */
const VENDOR_ROWS: Omit<VendorMarginRow, "id">[][] = [
  [],
  [{ vendors: ["FCOIN"], margins: ["m-fleet-contract-margin"] }],
  [{ vendors: ["Atlas Petroleum", "Bayline Fuel Supply", "Cardinal Energy"], margins: ["m-oilfield-account-margin", "m-freight-recovery-margin"] }],
  [],
  [{ vendors: ["Star Transport"], margins: ["m-standard-rack-margin"] }],
];

/** The 3PL twin of every first-party record. Ship-tos a 3PL serves are
 *  configured — most on Vendor pricing, every fourth on the market rate it
 *  had; every other ship-to waits to be set up, as on dev. */
export function seedTplRows(fp: ConfigRow[]): ConfigRow[] {
  return fp.map((r) => {
    const id = tplIdOf(r.id);
    const blank: ConfigRow = { ...r, id, channel: "3pl", rateType: "", market: "", margins: [], fees: [], taxes: [], adders: [], discount: 0, applied: "shipto", configured: false };
    if (!r.configured || !servedBy3pl(r.shiptoId)) return blank;
    /* HUB PRICING ON 3PL, AS ON DEV (Yash, 2026-12-17) — one hub setup, no
       channel: a 3PL record inherits from its hub like a first-party one,
       with the hub's rate type and market (so not Vendor pricing). */
    const vendor = r.applied !== "hub" && hash(`vp${id}`) > 0.25;
    const rows = VENDOR_ROWS[Math.floor(hash(`vr${r.shiptoId}`) * VENDOR_ROWS.length)];
    return {
      ...r,
      id,
      channel: "3pl",
      rateType: vendor ? VENDOR_RATE_ID : r.rateType,
      applied: r.applied,
      vendorMargins: vendor ? rows.map((x, i) => ({ ...x, id: `${id}-v${i}` })) : undefined,
    };
  });
}

// ------------------------------------------------------------ per vendor --

const sum = (ids: string[], ents: EntityMap) => ids.reduce((t, id) => t + (ents.get(id)?.value ?? 0), 0);

/** The margins one vendor gets: its own row if one names it, else the default. */
export function marginsForVendor(r: Pick<ConfigRow, "margins" | "vendorMargins">, vendor: string): { ids: string[]; own: boolean } {
  const hit = (r.vendorMargins ?? []).find((x) => x.vendors.includes(vendor) && x.margins.length);
  return hit ? { ids: hit.margins, own: true } : { ids: r.margins, own: false };
}

/** Vendors the default row still covers. */
export function defaultVendors(rows: VendorMarginRow[] | undefined): string[] {
  const named = new Set((rows ?? []).flatMap((x) => x.vendors));
  return VENDORS.filter((v) => !named.has(v));
}

/** Every vendor's margin, $/gal — one line each, or one "All vendors" line
 *  when they all land on the same margins. */
export function vendorMarginLines(r: Pick<ConfigRow, "margins" | "vendorMargins">, ents: EntityMap): { who: string; names: string; value: number }[] {
  const named = (r.vendorMargins ?? []).some((x) => x.vendors.length && x.margins.length);
  const name = (ids: string[]) => (ids.length ? ids.map((id) => ents.get(id)?.name ?? id).join(", ") : "None");
  if (!named) return [{ who: "All vendors", names: name(r.margins), value: sum(r.margins, ents) }];
  return VENDORS.map((v) => {
    const m = marginsForVendor(r, v).ids;
    return { who: v, names: name(m), value: sum(m, ents) };
  });
}

/** Min and max margin across vendors, $/gal. */
export function marginRange(r: Pick<ConfigRow, "margins" | "vendorMargins">, ents: EntityMap): { min: number; max: number } {
  const vals = VENDORS.map((v) => sum(marginsForVendor(r, v).ids, ents));
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

/** How many margin rows apply — the default (while it covers a vendor) and
 *  each vendor-specific row with vendors and margins. */
export function marginRowCount(r: Pick<ConfigRow, "margins" | "vendorMargins">): number {
  const own = (r.vendorMargins ?? []).filter((x) => x.vendors.length && x.margins.length).length;
  return own + (r.margins.length && defaultVendors(r.vendorMargins).length ? 1 : 0);
}

export const money4 = (v: number) => `$${v.toFixed(4)}`;
/** "$0.1500" or "$0.1500 – $0.2200". */
export const rangeText = (min: number, max: number) => (Math.abs(max - min) < 1e-9 ? money4(min) : `${money4(min)} – ${money4(max)}`);

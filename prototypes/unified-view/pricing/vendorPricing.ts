import { CUSTOMERS } from "./seed";
import { NO_MARGIN, isPercentMargin, isTemplate, marginRate, marginText, marginValue, templateRateOf, type ConfigRow, type Entity, type VendorMarginRow } from "./changeLog";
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
export const CHANNEL_LABEL: Record<Channel, string> = { first: "First party", "3pl": "3PL" };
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
  [{ vendors: ["FCOIN"], margin: "0.18" }],
  [{ vendors: ["Atlas Petroleum", "Bayline Fuel Supply", "Cardinal Energy"], margin: "0.25" }],
  [],
  [{ vendors: ["Star Transport"], margin: "0.15" }],
];

/** The 3PL twin of every first-party record. Ship-tos a 3PL serves are
 *  configured — most on Vendor pricing, every fourth on the market rate it
 *  had; every other ship-to waits to be set up, as on dev. */
export function seedTplRows(fp: ConfigRow[]): ConfigRow[] {
  return fp.map((r) => {
    const id = tplIdOf(r.id);
    const blank: ConfigRow = { ...r, id, channel: "3pl", rateType: "", market: "", margin: "", fees: [], taxes: [], adders: [], discount: 0, applied: "shipto", configured: false };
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

type Margins = Pick<ConfigRow, "margin" | "vendorMargins"> & Partial<Pick<ConfigRow, "productId">>;

/** The margin one vendor gets: its own row's if one names it, else the default. */
export const marginForVendor = (r: Margins, vendor: string) => ((r.vendorMargins ?? []).find((x) => x.vendors.includes(vendor)) ?? r).margin;
/** In $/gal. A % is of the vendor's price, which Pricing does not hold. */
const rateFor = (r: Margins, v: string) => (percentOf(v) === null ? (marginRate(v, { base: 0, productId: r.productId }) ?? 0) : 0);
/** A margin's percent, typed or a template's; null when it is $/gal. */
export const percentOf = (v: string): number | null => {
  if (isPercentMargin(v)) return marginValue(v);
  const rate = isTemplate(v) ? templateRateOf(v) : "";
  return rate.endsWith("%") ? marginValue(rate) : null;
};

/** Vendors the default row still covers. */
export function defaultVendors(rows: VendorMarginRow[] | undefined): string[] {
  const named = new Set((rows ?? []).flatMap((x) => x.vendors));
  return VENDORS.filter((v) => !named.has(v));
}

/** Every vendor's margin, as it reads. */
export const vendorMarginLines = (r: Margins) => VENDORS.map((v) => ({ who: v, value: marginText(marginForVendor(r, v)) }));

/** Min and max margin across vendors, $/gal. */
export function marginRange(r: Margins): { min: number; max: number } {
  const vals = VENDORS.map((v) => rateFor(r, marginForVendor(r, v)));
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

/** What goes on the vendor's price: the margins across vendors, plus `rest`
 *  ($/gal of fees, taxes…). "$0.1500 – $0.2200", "5%", "5% + $0.2640". */
export function onVendorText(r: Margins, rest = 0): string {
  const all = [...new Set(VENDORS.map((v) => marginForVendor(r, v)))];
  const pct = all.map(percentOf);
  if (pct.every((p) => p === null)) {
    if (!rest && all.every((v) => !v)) return NO_MARGIN;
    const m = marginRange(r);
    return rangeText(m.min + rest, m.max + rest);
  }
  return all.length === 1 ? `${pct[0]}%${rest ? ` + ${money4(rest)}` : ""}` : "Varies by vendor";
}

/** The margins across a record's vendors, as the filter lists them. */
export const vendorMarginTexts = (r: Margins) => [...new Set(VENDORS.map((v) => marginText(marginForVendor(r, v))))];

/** How many margin rows apply — the default (while it covers a vendor) and
 *  each vendor-specific row that names a vendor. */
export const marginRowCount = (r: Margins) => (r.vendorMargins ?? []).filter((x) => x.vendors.length).length + (defaultVendors(r.vendorMargins).length ? 1 : 0);

export const money4 = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toFixed(4)}`;
/** "$0.1500" or "$0.1500 – $0.2200". */
export const rangeText = (min: number, max: number) => (Math.abs(max - min) < 1e-9 ? money4(min) : `${money4(min)} – ${money4(max)}`);

import * as React from "react";
import { CURRENT_USER, DAY, NOW } from "./changeLog";
import { addEntity, saveSetupChange, setSetupActive, updateSetup } from "./changeLogStore";
import { CATEGORIES, CUSTOMERS, PRODUCTS, SHIPTOS } from "./seed";
import { currentTenant, type TenantId } from "./tenant";

/*
  PRICING SETUP › TAX (Yash, 2026-12-05) — the tax artifact, as on dev
  (customer-pricing dev.fleetpanda) and the location-based tenant.

  · Two types. Excise / motor fuel: amount based (% of base price or of the
    total amount at product level) or quantity based ($ per gallon). Sales:
    amount based %, on all applicable fees and the other taxes picked.
  · Scope. Sales: ship-tos (include / exclude, customer → ship-tos) and
    products. Excise: none — unless the tenant has location-based taxes on
    (Settings › Pricing); then both types carry an applicable jurisdiction
    (state → counties), and excise carries products too (PR #337).
  · Exemption is later (ClickUp 86ey1de6y) — location-based excise only.
  · ROLFSON (Yash, 2026-12-07). Excise asks Charge per first: Per unit (as
    before) or Per delivery — a flat $ once per ticket when any product
    picked is on it (TX $5.45); products include only, no rate calculation,
    no components. Per unit, amount based, %: Fees too — order-level fees it
    is charged on, include only (an NM county tax on frack fuel service).
    Rate in $ or % for both bases, as dev (its amount-based $ bug is dev's
    to settle; the mock builds it as it is). Sales stays amount based, %.

  Ids match the change log's tax entities (t-federal-excise …), so the names
  read the same on the configuration's Tax column.
*/

export type TaxType = "excise" | "sales";
export type TaxBasis = "amount" | "quantity";
export type TaxComponent = "basePrice" | "productTotal" | "margin" | "fees" | "otherTaxes";

export const TYPE_LABEL: Record<TaxType, string> = { excise: "Excise/Motor-Fuel", sales: "Sales" };
export const BASIS_LABEL: Record<TaxBasis, string> = { amount: "Amount based", quantity: "Quantity based" };
export type TaxPer = "unit" | "delivery";
export const PER_LABEL: Record<TaxPer, string> = { unit: "Per unit", delivery: "Per delivery" };
export type TaxUnit = "$" | "%";
export const COMPONENT_LABEL: Record<TaxComponent, string> = {
  basePrice: "Base price",
  productTotal: "Total amount at product level",
  margin: "Margin",
  fees: "Fee",
  otherTaxes: "Other taxes",
};
/** Which components a type offers (dev). */
export const COMPONENTS_OF: Record<TaxType, TaxComponent[]> = {
  excise: ["basePrice", "productTotal"],
  sales: ["fees", "otherTaxes"],
};
/** BASE PRICE TAKES MORE (Yash, 2026-12-10) — excise on Base price can add
 *  Margin, Fee and Other taxes; Total amount at product level already holds them. */
export const AFTER_BASE: TaxComponent[] = ["margin", "fees", "otherTaxes"];

/** A jurisdiction row on every state. */
export const ALL_STATES = "*";
export interface JurisdictionRow {
  /** ALL_STATES = every state; "" = not chosen yet. */
  state: string;
  /** [] = all counties of the state. */
  counties: string[];
}
/** INCLUDE OR EXCLUDE, ONCE PER SECTION (Yash, 2026-12-05) — the rows are
 *  what is included, or what is left out. */
export type ScopeMode = "include" | "exclude";
export interface ShiptoScopeRow {
  /** "" = all customers. */
  customer: string;
  /** [] = all ship-tos. */
  shiptos: string[];
}
export interface ProductScopeRow {
  /** "" = all categories. */
  category: string;
  /** [] = all products (of the category). */
  products: string[];
}
export interface ComponentRow {
  component: TaxComponent | "";
  /** Other taxes: the taxes it is charged on. */
  taxes: string[];
}

export interface Tax {
  id: string;
  name: string;
  erpId: string;
  desc: string;
  type: TaxType;
  /** Excise: once per unit (item level) or once per delivery (ticket level). Sales: per unit. */
  per: TaxPer;
  /** Sales is always amount based. */
  basis: TaxBasis;
  /** Sales: %. Per delivery: $. Excise per unit: either, as dev. */
  unit: TaxUnit;
  rate: number;
  jurisdiction: JurisdictionRow[];
  shiptoMode: ScopeMode;
  shiptos: ShiptoScopeRow[];
  productMode: ScopeMode;
  products: ProductScopeRow[];
  components: ComponentRow[];
  active: boolean;
  /** A tenant's own tax; none = every tenant's. */
  tenant?: TenantId;
}

/* STATES AND COUNTIES — the states the sample ship-tos are in. */
export const STATE_NAME: Record<string, string> = {
  AL: "Alabama",
  LA: "Louisiana",
  MS: "Mississippi",
  NM: "New Mexico",
  TX: "Texas",
};
export const COUNTIES: Record<string, string[]> = {
  AL: ["Autauga", "Baldwin", "Choctaw", "Clarke", "Conecuh", "Escambia", "Jefferson", "Madison", "Mobile", "Monroe", "Montgomery", "Shelby", "Tuscaloosa", "Washington"],
  LA: ["Acadia", "Allen", "Ascension", "Beauregard", "Bossier", "Caddo", "Calcasieu", "Cameron", "Concordia", "East Baton Rouge", "Iberia", "Jefferson", "Jefferson Davis", "Lafayette", "Lafourche", "Livingston", "Orleans", "Ouachita", "Plaquemines", "Rapides", "St. Bernard", "St. Charles", "St. Landry", "St. Mary", "St. Tammany", "Terrebonne", "Vermilion", "Webster"],
  MS: ["Adams", "Bolivar", "Coahoma", "DeSoto", "Forrest", "Hancock", "Harrison", "Hinds", "Jackson", "Lamar", "Leflore", "Lowndes", "Madison", "Rankin", "Sunflower", "Washington"],
  NM: ["Bernalillo", "Chaves", "Curry", "Doña Ana", "Eddy", "Lea", "Lincoln", "Otero", "Roosevelt", "San Juan", "Sandoval", "Santa Fe"],
  TX: ["Andrews", "Angelina", "Bexar", "Brazos", "Cameron", "Collin", "Crane", "Dallas", "Denton", "Ector", "El Paso", "Fort Bend", "Galveston", "Gregg", "Harris", "Hidalgo", "Howard", "Jefferson", "Kerr", "Loving", "Lubbock", "Martin", "Midland", "Montgomery", "Nacogdoches", "Nueces", "Orange", "Pecos", "Reeves", "Robertson", "Smith", "Tarrant", "Travis", "Upton", "Ward", "Williamson", "Winkler"],
};
export const STATE_CODES = Object.keys(STATE_NAME);

// ------------------------------------------------------------------- seed --

const tax = (t: Partial<Tax> & Pick<Tax, "id" | "name" | "type" | "basis" | "rate">): Tax => ({
  erpId: "",
  desc: "",
  per: "unit",
  unit: t.basis === "quantity" ? "$" : "%",
  jurisdiction: [{ state: ALL_STATES, counties: [] }],
  shiptoMode: "include",
  shiptos: [{ customer: "", shiptos: [] }],
  productMode: "include",
  products: [{ category: "", products: [] }],
  components: [{ component: "", taxes: [] }],
  active: true,
  ...t,
});
const fuel = (cats: string[]): ProductScopeRow[] => cats.map((category) => ({ category, products: [] }));

const SEED: Tax[] = [
  tax({ id: "t-federal-excise", name: "Federal Excise", erpId: "TX-1001", desc: "Federal excise tax", type: "excise", basis: "quantity", rate: 0.244, products: fuel(["diesel", "bio"]) }),
  tax({ id: "t-la-state-excise", name: "LA State Excise", erpId: "TX-1101", desc: "Louisiana state excise", type: "excise", basis: "quantity", rate: 0.2, jurisdiction: [{ state: "LA", counties: [] }], products: fuel(["diesel", "gasoline", "bio"]) }),
  tax({ id: "t-tx-state-excise", name: "TX State Excise", erpId: "TX-1102", desc: "Texas state excise", type: "excise", basis: "quantity", rate: 0.2, jurisdiction: [{ state: "TX", counties: [] }], products: fuel(["diesel", "gasoline", "bio"]) }),
  tax({ id: "t-ms-state-excise", name: "MS State Excise", erpId: "TX-1103", desc: "Mississippi state excise", type: "excise", basis: "quantity", rate: 0.18, jurisdiction: [{ state: "MS", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-nm-state-excise", name: "NM State Excise", erpId: "TX-1104", desc: "New Mexico state excise", type: "excise", basis: "quantity", rate: 0.21, jurisdiction: [{ state: "NM", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-al-state-excise", name: "AL State Excise", erpId: "TX-1105", desc: "Alabama state excise", type: "excise", basis: "quantity", rate: 0.29, jurisdiction: [{ state: "AL", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-lust-fee", name: "LUST Fee", erpId: "TX-1201", desc: "Leaking underground storage tank fee", type: "excise", basis: "quantity", rate: 0.001 }),
  tax({ id: "t-la-inspection-fee", name: "LA Inspection Fee", erpId: "TX-1202", desc: "Louisiana petroleum inspection", type: "excise", basis: "amount", rate: 0.125, jurisdiction: [{ state: "LA", counties: [] }], components: [{ component: "basePrice", taxes: [] }] }),
  tax({
    id: "t-la-parish-sales-tax",
    name: "LA Parish Sales Tax",
    erpId: "TX-2101",
    desc: "Parish sales tax, Louisiana",
    type: "sales",
    basis: "amount",
    rate: 3.5,
    jurisdiction: [{ state: "LA", counties: ["Calcasieu", "Cameron", "Lafayette", "Vermilion"] }],
    shiptos: ["onsite", "bayou", "pelican", "delta-ag", "natchez"].map((customer) => ({ customer, shiptos: [] })),
    productMode: "exclude",
    products: [{ category: "def", products: ["def"] }],
    components: [{ component: "fees", taxes: [] }, { component: "otherTaxes", taxes: ["t-federal-excise", "t-la-state-excise"] }],
  }),
  tax({
    id: "t-harris-county-sales-tax",
    name: "Harris County Sales Tax",
    erpId: "TX-2102",
    desc: "County sales tax, Houston area",
    type: "sales",
    basis: "amount",
    rate: 2,
    jurisdiction: [{ state: "TX", counties: ["Harris", "Galveston"] }],
    components: [{ component: "fees", taxes: [] }],
    active: false,
  }),
  /* ROLFSON — once per ticket in Texas when diesel is on it, and an NM
     county tax on the frack fuel service fee. */
  tax({
    id: "t-tx-per-delivery-excise",
    name: "TX Per-Delivery Excise",
    erpId: "TX-1301",
    desc: "Texas, once per delivery ticket",
    type: "excise",
    per: "delivery",
    basis: "quantity",
    unit: "$",
    rate: 5.45,
    jurisdiction: [{ state: "TX", counties: [] }],
    products: fuel(["diesel"]),
    tenant: "rolfson",
  }),
  tax({
    id: "t-lea-county-excise",
    name: "Lea County Excise",
    erpId: "TX-1302",
    desc: "Lea County, New Mexico",
    type: "excise",
    basis: "amount",
    rate: 5,
    jurisdiction: [{ state: "NM", counties: ["Lea"] }],
    products: fuel(["diesel"]),
    components: [{ component: "basePrice", taxes: [] }],
    tenant: "rolfson",
  }),

  /* MORE LOCATION-BASED EXCISE (Yash, 2026-12-11) — so exemptions read at scale. */
  tax({ id: "t-tx-diesel-excise", name: "TX Diesel Excise", erpId: "TX-1400", desc: "TX Diesel Excise", type: "excise", basis: "quantity", rate: 0.2, jurisdiction: [{ state: "TX", counties: [] }], products: fuel(["diesel"]) }),
  tax({ id: "t-tx-gasoline-excise", name: "TX Gasoline Excise", erpId: "TX-1401", desc: "TX Gasoline Excise", type: "excise", basis: "quantity", rate: 0.2, jurisdiction: [{ state: "TX", counties: [] }], products: fuel(["gasoline"]) }),
  tax({ id: "t-tx-delivery-fee", name: "TX Petroleum Delivery Fee", erpId: "TX-1402", desc: "TX Petroleum Delivery Fee", type: "excise", basis: "quantity", rate: 0.0275, jurisdiction: [{ state: "TX", counties: [] }], products: fuel(["diesel", "gasoline", "bio"]) }),
  tax({ id: "t-tx-environmental-fee", name: "TX Environmental Fee", erpId: "TX-1403", desc: "TX Environmental Fee", type: "excise", basis: "quantity", rate: 0.0125, jurisdiction: [{ state: "TX", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-harris-county-excise", name: "Harris County Excise", erpId: "TX-1404", desc: "Harris County Excise", type: "excise", basis: "quantity", rate: 0.015, jurisdiction: [{ state: "TX", counties: ["Harris"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-midland-county-excise", name: "Midland County Excise", erpId: "TX-1405", desc: "Midland County Excise", type: "excise", basis: "quantity", rate: 0.012, jurisdiction: [{ state: "TX", counties: ["Midland"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-ector-county-excise", name: "Ector County Excise", erpId: "TX-1406", desc: "Ector County Excise", type: "excise", basis: "quantity", rate: 0.012, jurisdiction: [{ state: "TX", counties: ["Ector"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-reeves-county-excise", name: "Reeves County Excise", erpId: "TX-1407", desc: "Reeves County Excise", type: "excise", basis: "quantity", rate: 0.01, jurisdiction: [{ state: "TX", counties: ["Reeves"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-travis-county-excise", name: "Travis County Excise", erpId: "TX-1408", desc: "Travis County Excise", type: "excise", basis: "quantity", rate: 0.014, jurisdiction: [{ state: "TX", counties: ["Travis"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-bexar-county-excise", name: "Bexar County Excise", erpId: "TX-1409", desc: "Bexar County Excise", type: "excise", basis: "quantity", rate: 0.013, jurisdiction: [{ state: "TX", counties: ["Bexar"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-dallas-county-excise", name: "Dallas County Excise", erpId: "TX-1410", desc: "Dallas County Excise", type: "excise", basis: "quantity", rate: 0.014, jurisdiction: [{ state: "TX", counties: ["Dallas"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-la-diesel-excise", name: "LA Diesel Excise", erpId: "TX-1411", desc: "LA Diesel Excise", type: "excise", basis: "quantity", rate: 0.2, jurisdiction: [{ state: "LA", counties: [] }], products: fuel(["diesel"]) }),
  tax({ id: "t-la-environmental-fee", name: "LA Environmental Fee", erpId: "TX-1412", desc: "LA Environmental Fee", type: "excise", basis: "quantity", rate: 0.008, jurisdiction: [{ state: "LA", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-orleans-parish-excise", name: "Orleans Parish Excise", erpId: "TX-1413", desc: "Orleans Parish Excise", type: "excise", basis: "quantity", rate: 0.016, jurisdiction: [{ state: "LA", counties: ["Orleans"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-calcasieu-parish-excise", name: "Calcasieu Parish Excise", erpId: "TX-1414", desc: "Calcasieu Parish Excise", type: "excise", basis: "quantity", rate: 0.012, jurisdiction: [{ state: "LA", counties: ["Calcasieu"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-caddo-parish-excise", name: "Caddo Parish Excise", erpId: "TX-1415", desc: "Caddo Parish Excise", type: "excise", basis: "quantity", rate: 0.011, jurisdiction: [{ state: "LA", counties: ["Caddo"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-ms-environmental-fee", name: "MS Environmental Fee", erpId: "TX-1416", desc: "MS Environmental Fee", type: "excise", basis: "quantity", rate: 0.004, jurisdiction: [{ state: "MS", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-hinds-county-excise", name: "Hinds County Excise", erpId: "TX-1417", desc: "Hinds County Excise", type: "excise", basis: "quantity", rate: 0.01, jurisdiction: [{ state: "MS", counties: ["Hinds"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-harrison-county-excise", name: "Harrison County Excise", erpId: "TX-1418", desc: "Harrison County Excise", type: "excise", basis: "quantity", rate: 0.01, jurisdiction: [{ state: "MS", counties: ["Harrison"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-nm-loading-fee", name: "NM Petroleum Loading Fee", erpId: "TX-1419", desc: "NM Petroleum Loading Fee", type: "excise", basis: "quantity", rate: 0.0188, jurisdiction: [{ state: "NM", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-eddy-county-excise", name: "Eddy County Excise", erpId: "TX-1420", desc: "Eddy County Excise", type: "excise", basis: "quantity", rate: 0.012, jurisdiction: [{ state: "NM", counties: ["Eddy"] }], products: fuel(["diesel"]) }),
  tax({ id: "t-al-inspection-fee", name: "AL Inspection Fee", erpId: "TX-1421", desc: "AL Inspection Fee", type: "excise", basis: "quantity", rate: 0.02, jurisdiction: [{ state: "AL", counties: [] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-mobile-county-excise", name: "Mobile County Excise", erpId: "TX-1422", desc: "Mobile County Excise", type: "excise", basis: "quantity", rate: 0.03, jurisdiction: [{ state: "AL", counties: ["Mobile"] }], products: fuel(["diesel", "gasoline"]) }),
  tax({ id: "t-jefferson-county-al-excise", name: "Jefferson County Excise", erpId: "TX-1423", desc: "Jefferson County Excise", type: "excise", basis: "quantity", rate: 0.02, jurisdiction: [{ state: "AL", counties: ["Jefferson"] }], products: fuel(["diesel", "gasoline"]) }),
];
/** The seed, for stores that seed from it (exemptions). */
export const TAX_SEED_LIST: Tax[] = SEED;

// ----------------------------------------------------------------- store --

export interface TaxAudit {
  at: number;
  by: string;
  change: string;
  action: string;
}
interface State {
  taxes: Tax[];
  audit: Record<string, TaxAudit[]>;
  tick: number;
}
let state: State = {
  taxes: SEED,
  audit: Object.fromEntries(
    SEED.map((t, i) => [t.id, [{ at: NOW - (45 + i * 2) * DAY, by: ["Priya Nair", "Cody McLelland", "Marcus Hale"][i % 3], change: "Created", action: "Added" }]]),
  ),
  tick: 0,
};
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const log = (id: string, change: string, action: string, patch: Partial<State>) => {
  const entry: TaxAudit = { at: NOW + (state.tick + 1) * 60_000, by: CURRENT_USER, change, action };
  set({ ...patch, audit: { ...state.audit, [id]: [entry, ...(state.audit[id] ?? [])] }, tick: state.tick + 1 });
};

export const useTaxes = () => React.useSyncExternalStore(subscribe, () => state);
export const taxName = (id: string) => state.taxes.find((t) => t.id === id)?.name ?? id;

/* ONE LIST OF TAXES (Yash, 2026-12-05) — the configuration's Tax column
   and pickers read the change log's tax records; every tax made or changed
   here is written there too, under the same id. Its price per gallon: the
   rate for quantity based, the percent as a share for amount based. */
const perGal = (t: Pick<Tax, "per" | "unit" | "rate">) => (t.per === "delivery" ? 0 : t.unit === "%" ? t.rate / 100 : t.rate);

export function createTax(t: Tax): string {
  const id = addEntity("tax", t.name, perGal(t), t.desc);
  log(id, "Created", "Added", { taxes: [...state.taxes, { ...t, id }] });
  return id;
}
/** Autosave of an open tax sheet — `edits` are what moved since its last save. */
export function updateTax(t: Tax, edits: string[]) {
  const prev = state.taxes.find((x) => x.id === t.id);
  const taxes = state.taxes.map((x) => (x.id === t.id ? t : x));
  if (prev && (prev.name !== t.name || prev.desc !== t.desc)) updateSetup(t.id, { name: t.name, desc: t.desc });
  if (prev && perGal(prev) !== perGal(t)) saveSetupChange({ changeId: null, id: t.id, fields: [], value: { base: perGal(prev), amount: perGal(t) } });
  if (prev && prev.active !== t.active) setSetupActive(t.id, t.active);
  if (!edits.length) return set({ taxes });
  log(t.id, edits.join(" · "), "Updated", { taxes });
}
export function setTaxActive(id: string, active: boolean) {
  setSetupActive(id, active);
  log(id, active ? "Activated" : "Deactivated", active ? "Activated" : "Deactivated", {
    taxes: state.taxes.map((x) => (x.id === id ? { ...x, active } : x)),
  });
}

// ------------------------------------------------------------------ text --

export const rateText = (t: Pick<Tax, "per" | "basis" | "unit" | "rate">) =>
  t.per === "delivery"
    ? `$${t.rate.toFixed(2)}/delivery`
    : t.unit === "%"
      ? `${t.rate}%${t.basis === "quantity" ? "/gal" : ""}`
      : t.basis === "quantity"
        ? `$${t.rate.toFixed(4)}/gal`
        : `$${t.rate.toFixed(2)}`;

const stateName = (c: string) => STATE_NAME[c] ?? c;
/** "Louisiana · 4 counties", "Texas, Louisiana", "5 states". */
export function jurisdictionText(t: Pick<Tax, "jurisdiction">): string {
  const rows = t.jurisdiction.filter((j) => j.state);
  if (!rows.length || rows.some((j) => j.state === ALL_STATES)) return "All states";
  if (rows.length === 1) {
    const [j] = rows;
    if (!j.counties.length) return stateName(j.state);
    return `${stateName(j.state)} · ${j.counties.length === 1 ? j.counties[0] : `${j.counties.length} counties`}`;
  }
  return rows.length > 2 ? `${rows.length} states` : rows.map((j) => stateName(j.state)).join(", ");
}

/** What a sales tax's ship-to scope takes in, in a few words. */
export function shiptoScopeText(t: Pick<Tax, "shiptos" | "shiptoMode">): string {
  const name = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? id;
  const one = (s: ShiptoScopeRow) => (s.shiptos.length || t.shiptoMode === "exclude" ? `${s.shiptos.length} ship-tos` : s.customer ? name(s.customer) : "All customers");
  const list = t.shiptos.map(one);
  const said = list.length > 2 ? `${list.length} customers` : list.join(", ");
  return t.shiptoMode === "include" ? said : `All except ${said}`;
}

/** "Base price", "Fee, 2 taxes". */
export function componentsText(t: Pick<Tax, "components" | "basis" | "per">): string {
  if (t.per === "delivery") return "Per delivery";
  if (t.basis === "quantity") return "Per gallon";
  const parts = t.components
    .filter((c) => c.component)
    .map((c) => (c.component === "otherTaxes" ? (c.taxes.length === 1 ? taxName(c.taxes[0]) : `${c.taxes.length} taxes`) : COMPONENT_LABEL[c.component as TaxComponent]));
  return parts.join(", ") || "None";
}

/** What an open sheet changed, in words. */
export function taxEdits(a: Tax, b: Tax): string[] {
  const out: string[] = [];
  const pair = (label: string, x: string, y: string) => x !== y && out.push(`${label}: ${x || "Not set"} → ${y || "Not set"}`);
  pair("Name", a.name, b.name);
  pair("ERP ID", a.erpId, b.erpId);
  pair("Description", a.desc, b.desc);
  pair("Tax type", TYPE_LABEL[a.type], TYPE_LABEL[b.type]);
  pair("Charge per", PER_LABEL[a.per], PER_LABEL[b.per]);
  pair("Rate calculation", BASIS_LABEL[a.basis], BASIS_LABEL[b.basis]);
  pair("Rate", rateText(a), rateText(b));
  pair("Applicable jurisdiction", jurisdictionText(a), jurisdictionText(b));
  if (a.shiptoMode !== b.shiptoMode || JSON.stringify(a.shiptos) !== JSON.stringify(b.shiptos)) pair("Ship-tos", shiptoScopeText(a), shiptoScopeText(b));
  if (a.productMode !== b.productMode || JSON.stringify(a.products) !== JSON.stringify(b.products)) out.push("Products changed");
  pair("Taxable components", componentsText(a), componentsText(b));
  if (a.active !== b.active) out.push(b.active ? "Activated" : "Deactivated");
  return out;
}

export const blankTax = (): Tax =>
  tax({ id: "", name: "", type: "excise", basis: "amount", rate: 0, tenant: currentTenant() === "all" ? undefined : currentTenant() });

export { CATEGORIES, CUSTOMERS, PRODUCTS, SHIPTOS };

/** INCLUDE OR EXCLUDE READS IN THE TABLE (Yash, 2026-12-07) — the columns a
 *  scope section picks carry its choice, so the rows say what they do. */
export const modeHead = (mode: "include" | "exclude", noun: string) => `${mode === "exclude" ? "Excluded" : "Included"} ${noun}`;

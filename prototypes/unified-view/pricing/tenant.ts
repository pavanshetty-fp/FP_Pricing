import * as React from "react";

/*
  TENANT SWITCH (Yash, 2026-12-07) — the mock plays one tenant at a time.
  All holds everything; Agriland and Rolfson each hold their own customers,
  and Rolfson its own taxes, fees and settings (Rolfson's asks: per-delivery
  excise, excise on fees, inline fee rates). An item with no tenant is shared:
  it shows in every tenant. Picked in Settings; kept across reloads.
*/

export type TenantId = "all" | "agriland" | "rolfson";
export const TENANTS: { id: TenantId; name: string }[] = [
  { id: "all", name: "All" },
  { id: "agriland", name: "Agriland" },
  { id: "rolfson", name: "Rolfson" },
];
export const tenantName = (t: TenantId) => TENANTS.find((x) => x.id === t)!.name;

/** Rolfson's customers — oilfield, haulers and fleets across Texas and New
 *  Mexico. Every other seed customer is Agriland's; the generated volume
 *  customers belong to All only. */
const ROLFSON = new Set([
  "adamas", "mustang", "gulf", "lonestar", "permian", "coastal", "coastal-bend", "east-tx",
  "hill-country", "midland-basin", "pecos-valley", "permian-haul", "piney-woods", "port-arthur",
  "sabine", "san-jacinto", "tejas", "trinity", "west-texas-rig", "brazos",
]);
const AGRILAND = new Set([
  "onsite", "bayou", "pelican", "redriver", "delta-ag", "natchez", "acadiana", "caddo", "calcasieu",
  "crescent", "deep-south", "gulf-south", "houma", "magnolia", "mississippi-river", "panhandle",
  "red-stick", "south-plains", "tombigbee", "vermilion", "bluebonnet", "gulf-bend", "caprock",
]);
export function customerTenant(customerId: string): TenantId {
  return ROLFSON.has(customerId) ? "rolfson" : AGRILAND.has(customerId) ? "agriland" : "all";
}

/** Shown in tenant `t`: All shows everything; a tenant shows what is shared or its own. */
export const inTenant = (own: TenantId | undefined, t: TenantId) => t === "all" || !own || own === "all" || own === t;
export const customerIn = (customerId: string, t: TenantId) => t === "all" || customerTenant(customerId) === t;

const KEY = "fp-pricing-tenant";
let tenant: TenantId = (() => {
  try {
    const v = window.localStorage.getItem(KEY);
    return TENANTS.some((x) => x.id === v) ? (v as TenantId) : "all";
  } catch {
    return "all";
  }
})();
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const currentTenant = () => tenant;
export function setTenant(t: TenantId) {
  if (t === tenant) return;
  tenant = t;
  try {
    window.localStorage.setItem(KEY, t);
  } catch {
    /* private mode — the pick lasts the session */
  }
  subs.forEach((fn) => fn());
}
export function useTenant(): TenantId {
  return React.useSyncExternalStore(subscribe, () => tenant);
}

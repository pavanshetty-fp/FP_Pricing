/*
  NEAREST MARKET (Yash, 2026-12-02) — a ship-to of a customer on "Nearest
  market" takes the market whose location is the shortest road distance from
  the ship-to's address. A market with no location is never picked.

  THE PROTOTYPE'S ROAD DISTANCE is the straight line × 1.2 (a common road
  factor for the Gulf states), rounded to the mile. Production asks a routing
  service; nothing else here changes.
*/

import type { MarketVia } from "./changeLogStore";

export interface Point {
  lat: number;
  lng: number;
}

/* THE SAMPLE MARKETS' LOCATIONS — each city's centre. Beaumont has none
   saved; it starts at its city's centre like any market made through the API. */
export const MARKET_POINT: Record<string, Point | undefined> = {
  Houston: { lat: 29.7604, lng: -95.3698 },
  "Lake Charles": { lat: 30.2266, lng: -93.2174 },
  "Baton Rouge": { lat: 30.4515, lng: -91.1871 },
  Shreveport: { lat: 32.5252, lng: -93.7502 },
  Midland: { lat: 31.9973, lng: -102.0779 },
  Austin: { lat: 30.2672, lng: -97.7431 },
  Greenville: { lat: 33.4101, lng: -91.0618 },
  Mobile: { lat: 30.6954, lng: -88.0399 },
  "San Antonio": { lat: 29.4241, lng: -98.4936 },
  "El Paso": { lat: 31.7619, lng: -106.485 },
  Lubbock: { lat: 33.5779, lng: -101.8552 },
  "Corpus Christi": { lat: 27.8006, lng: -97.3964 },
};

/* THE SAMPLE SHIP-TOS' TOWNS — a ship-to sits at its town's centre here. */
const CITY_POINT: Record<string, Point> = {
  "Abbeville, LA": { lat: 29.9746, lng: -92.1343 },
  "Amarillo, TX": { lat: 35.222, lng: -101.8313 },
  "Andrews, TX": { lat: 32.3187, lng: -102.5457 },
  "Austin, TX": { lat: 30.2672, lng: -97.7431 },
  "Baton Rouge, LA": { lat: 30.4515, lng: -91.1871 },
  "Baytown, TX": { lat: 29.7355, lng: -94.9774 },
  "Beaumont, TX": { lat: 30.0802, lng: -94.1266 },
  "Big Spring, TX": { lat: 32.2504, lng: -101.4787 },
  "Biloxi, MS": { lat: 30.396, lng: -88.8853 },
  "Boerne, TX": { lat: 29.7947, lng: -98.732 },
  "Bossier City, LA": { lat: 32.5159, lng: -93.7321 },
  "Brownfield, TX": { lat: 33.1812, lng: -102.2744 },
  "Bryan, TX": { lat: 30.6744, lng: -96.37 },
  "Cameron, LA": { lat: 29.7977, lng: -93.3252 },
  "Center, TX": { lat: 31.7955, lng: -94.1791 },
  "Chalmette, LA": { lat: 29.9427, lng: -89.9634 },
  "Clarksdale, MS": { lat: 34.2001, lng: -90.5709 },
  "Cleveland, MS": { lat: 33.744, lng: -90.7248 },
  "College Station, TX": { lat: 30.628, lng: -96.3344 },
  "Corpus Christi, TX": { lat: 27.8006, lng: -97.3964 },
  "Creole, LA": { lat: 29.8327, lng: -93.1163 },
  "Crowley, LA": { lat: 30.2141, lng: -92.3746 },
  "Dallas, TX": { lat: 32.7767, lng: -96.797 },
  "Daphne, AL": { lat: 30.6035, lng: -87.9036 },
  "Denham Springs, LA": { lat: 30.4874, lng: -90.9568 },
  "Diboll, TX": { lat: 31.1871, lng: -94.7811 },
  "Dumas, TX": { lat: 35.8656, lng: -101.9732 },
  "Ennis, TX": { lat: 32.3293, lng: -96.6253 },
  "Foley, AL": { lat: 30.4066, lng: -87.6836 },
  "Fort Worth, TX": { lat: 32.7555, lng: -97.3308 },
  "Fredericksburg, TX": { lat: 30.2752, lng: -98.8719 },
  "Galveston, TX": { lat: 29.3013, lng: -94.7977 },
  "Georgetown, TX": { lat: 30.6333, lng: -97.6779 },
  "Gonzales, LA": { lat: 30.2385, lng: -90.92 },
  "Greenville, MS": { lat: 33.4101, lng: -91.0618 },
  "Greenwood, MS": { lat: 33.5162, lng: -90.1795 },
  "Groves, TX": { lat: 29.9483, lng: -93.9171 },
  "Gueydan, LA": { lat: 30.0263, lng: -92.5087 },
  "Gulfport, MS": { lat: 30.3674, lng: -89.0928 },
  "Hearne, TX": { lat: 30.8785, lng: -96.5928 },
  "Hereford, TX": { lat: 34.8151, lng: -102.3977 },
  "Hobbs, NM": { lat: 32.7026, lng: -103.136 },
  "Houma, LA": { lat: 29.5958, lng: -90.7195 },
  "Houston, TX": { lat: 29.7604, lng: -95.3698 },
  "Humble, TX": { lat: 29.9988, lng: -95.2622 },
  "Indianola, MS": { lat: 33.451, lng: -90.6551 },
  "Jackson, AL": { lat: 31.5091, lng: -87.8944 },
  "Jasper, TX": { lat: 30.9202, lng: -93.9966 },
  "Jennings, LA": { lat: 30.2224, lng: -92.6571 },
  "Kaplan, LA": { lat: 29.9966, lng: -92.2843 },
  "Kenner, LA": { lat: 29.9941, lng: -90.2417 },
  "Kermit, TX": { lat: 31.8576, lng: -103.0927 },
  "Kerrville, TX": { lat: 30.0474, lng: -99.1403 },
  "Kingsville, TX": { lat: 27.5159, lng: -97.8561 },
  "Lafayette, LA": { lat: 30.2241, lng: -92.0198 },
  "Lake Charles, LA": { lat: 30.2266, lng: -93.2174 },
  "League City, TX": { lat: 29.5075, lng: -95.0949 },
  "Levelland, TX": { lat: 33.5873, lng: -102.378 },
  "Longview, TX": { lat: 32.5007, lng: -94.7405 },
  "Lubbock, TX": { lat: 33.5779, lng: -101.8552 },
  "Lufkin, TX": { lat: 31.3382, lng: -94.7291 },
  "Marshall, TX": { lat: 32.5449, lng: -94.3674 },
  "Metairie, LA": { lat: 29.9841, lng: -90.1529 },
  "Midland, TX": { lat: 31.9973, lng: -102.0779 },
  "Minden, LA": { lat: 32.6155, lng: -93.2868 },
  "Mobile, AL": { lat: 30.6954, lng: -88.0399 },
  "Monahans, TX": { lat: 31.5943, lng: -102.8927 },
  "Monroeville, AL": { lat: 31.5277, lng: -87.3247 },
  "Mooringsport, LA": { lat: 32.6849, lng: -93.9599 },
  "Morgan City, LA": { lat: 29.6994, lng: -91.2068 },
  "Nacogdoches, TX": { lat: 31.6035, lng: -94.6555 },
  "Natchez, MS": { lat: 31.5604, lng: -91.4032 },
  "Navasota, TX": { lat: 30.3880, lng: -96.0878 },
  "Nederland, TX": { lat: 29.9744, lng: -93.9924 },
  "New Braunfels, TX": { lat: 29.703, lng: -98.1245 },
  "New Iberia, LA": { lat: 30.0035, lng: -91.8187 },
  "New Orleans, LA": { lat: 29.9511, lng: -90.0715 },
  "Odessa, TX": { lat: 31.8457, lng: -102.3676 },
  "Opelousas, LA": { lat: 30.5335, lng: -92.0815 },
  "Orange, TX": { lat: 30.093, lng: -93.7366 },
  "Pasadena, TX": { lat: 29.6911, lng: -95.2091 },
  "Pascagoula, MS": { lat: 30.3658, lng: -88.5561 },
  "Pecos, TX": { lat: 31.4229, lng: -103.4932 },
  "Port Arthur, TX": { lat: 29.885, lng: -93.94 },
  "Port Fourchon, LA": { lat: 29.1147, lng: -90.1995 },
  "Portland, TX": { lat: 27.8772, lng: -97.3239 },
  "Prairieville, LA": { lat: 30.3027, lng: -90.9723 },
  "Robstown, TX": { lat: 27.7903, lng: -97.6689 },
  "Round Rock, TX": { lat: 30.5083, lng: -97.6789 },
  "San Antonio, TX": { lat: 29.4241, lng: -98.4936 },
  "San Marcos, TX": { lat: 29.8833, lng: -97.9414 },
  "Seguin, TX": { lat: 29.5688, lng: -97.9647 },
  "Seminole, TX": { lat: 32.7193, lng: -102.6449 },
  "Shreveport, LA": { lat: 32.5252, lng: -93.7502 },
  "Stanton, TX": { lat: 32.1293, lng: -101.7885 },
  "Sulphur, LA": { lat: 30.2366, lng: -93.3774 },
  "Texas City, TX": { lat: 29.3838, lng: -94.9027 },
  "Theodore, AL": { lat: 30.5477, lng: -88.1753 },
  "Thibodaux, LA": { lat: 29.7958, lng: -90.8229 },
  "Tyler, TX": { lat: 32.3513, lng: -95.3011 },
  "Vicksburg, MS": { lat: 32.3526, lng: -90.8779 },
  "Vidalia, LA": { lat: 31.5654, lng: -91.4257 },
  "Vidor, TX": { lat: 30.1316, lng: -94.0155 },
  "Vinton, LA": { lat: 30.1907, lng: -93.5813 },
  "Vivian, LA": { lat: 32.8713, lng: -93.9874 },
  "Westlake, LA": { lat: 30.2421, lng: -93.2507 },
  "Woodville, TX": { lat: 30.7752, lng: -94.4155 },
  "Zachary, LA": { lat: 30.6485, lng: -91.1565 },
};

/** "City, ST" at the end of a "123 Street, City, ST" address. */
export const townOf = (address: string) => address.split(", ").slice(-2).join(", ");
/* A SITE IS NOT THE TOWN'S CENTRE — each sample ship-to sits a few miles off
   it (fixed by its address), so no distance reads 0 mi. */
function h01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
export const townPoint = (address: string): Point | null => {
  const c = CITY_POINT[townOf(address)];
  if (!c) return null;
  const off = (k: string) => (0.03 + h01(k + address) * 0.06) * (h01(`s${k}${address}`) > 0.5 ? 1 : -1);
  return { lat: c.lat + off("la"), lng: c.lng + off("ln") };
};

const R_MILES = 3958.8;
const ROAD_FACTOR = 1.2;
/** Road miles between two places (the prototype's estimate). */
export function roadMiles(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R_MILES * Math.asin(Math.sqrt(h)) * ROAD_FACTOR);
}

export interface Candidate {
  /** The market's entity id. */
  id: string;
  miles: number;
}

/** The markets with a location, nearest first. */
export function rankMarkets(at: Point, markets: { id: string; point: Point | null | undefined }[]): Candidate[] {
  return markets
    .filter((m): m is { id: string; point: Point } => !!m.point)
    .map((m) => ({ id: m.id, miles: roadMiles(at, m.point) }))
    .sort((a, b) => a.miles - b.miles || a.id.localeCompare(b.id));
}

export const miles = (n: number) => `${n.toLocaleString()} mi`;

/* WHERE A ROW'S MARKET CAME FROM (Yash, 2026-12-02) — the system's lookup,
   or a person. Read under the market: a subtext, not a column. */
export const viaText = (v: MarketVia | undefined) => (!v ? "" : v.by === "system" ? `Selected via nearest market · ${miles(v.miles)}` : "");

/**
 * A MARKET WITH NO LOCATION (one made through the API) STARTS AT ITS CITY'S
 * CENTRE (Yash, 2026-12-03) — markets are named for their city, so "Beaumont"
 * is Beaumont, TX. Null when the name is no town we know.
 */
export function cityOfMarket(name: string): { point: Point; address: string } | null {
  const n = name.trim().toLowerCase();
  const key = Object.keys(CITY_POINT).find((k) => k.split(", ")[0].toLowerCase() === n);
  if (key) return { point: CITY_POINT[key], address: `${key}, USA` };
  const p = MARKET_POINT[name.trim()];
  return p ? { point: p, address: "" } : null;
}

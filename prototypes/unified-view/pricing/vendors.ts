/** The 3PL vendors that can carry an order (the live app's vendor list).
 *  One roster for vendor and carrier: the company that delivers the load is
 *  the one that prices it (Vendor pricing, 2026-12-16). Its own module so the
 *  change-log store can read it without importing the fee engine. */
export const VENDORS = [
  "FCOIN",
  "Star Transport",
  "Atlas Petroleum",
  "Bayline Fuel Supply",
  "Cardinal Energy",
  "Granite Ridge Fuel",
  "Keystone Bulk",
  "Meridian Supply Co.",
  "Northfield Fuels",
  "Redstone Distributing",
  "Westmark Petroleum",
];

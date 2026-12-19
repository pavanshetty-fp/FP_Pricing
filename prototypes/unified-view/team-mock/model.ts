import * as React from "react";
import { MD_CUSTOMER_RECORDS, regionOf } from "../masterdata/customers";

/*
  THE TEAM ACCESS MOCK — data (Yash, 2026-12-18). One in-memory store for
  the people with a Sales role, the customers they cover, what each role may
  do, and the log of every change. A reload starts it over.
*/

export const ME = "Yash J";

export type Role = "admin" | "manager" | "rep";
export const ROLES: Role[] = ["admin", "manager", "rep"];
export const ROLE_LABEL: Record<Role, string> = {
  admin: "Sales admin",
  manager: "Sales manager",
  rep: "Sales rep",
};

/* ── Permissions (PRD §5.3) ─────────────────────────────────────────── */

export type PermKey =
  | "createOrders"
  | "editOrders"
  | "discounts"
  | "pricing"
  | "createCustomers"
  | "editCustomers"
  | "viewAllCustomers"
  | "push"
  | "analytics";

export interface PermDef {
  key: PermKey;
  label: string;
  desc: string;
}
export const PERM_GROUPS: { label: string; perms: PermDef[] }[] = [
  {
    label: "Orders",
    perms: [
      { key: "createOrders", label: "Create orders", desc: "Submit new orders for customers" },
      { key: "editOrders", label: "Edit orders", desc: "Change an order after it is submitted" },
      { key: "discounts", label: "Apply discounts", desc: "Discount or change the rate on an order" },
      { key: "pricing", label: "View pricing and margins", desc: "See prices, costs and margin" },
    ],
  },
  {
    label: "Customers",
    perms: [
      { key: "createCustomers", label: "Create customers", desc: "Add new customers" },
      { key: "editCustomers", label: "Edit customer details", desc: "Change customer info, contacts and addresses" },
      { key: "viewAllCustomers", label: "View all customers", desc: "See every customer, not only assigned ones" },
    ],
  },
  {
    label: "Notifications",
    perms: [{ key: "push", label: "Push notifications", desc: "Get mobile notifications for orders" }],
  },
  {
    label: "Reports",
    perms: [{ key: "analytics", label: "Access analytics", desc: "See dashboards and reports" }],
  },
];
export const PERM_LABEL = Object.fromEntries(
  PERM_GROUPS.flatMap((g) => g.perms.map((p) => [p.key, p.label])),
) as Record<PermKey, string>;

type PermSet = Record<PermKey, boolean>;
const ALL_ON: PermSet = {
  createOrders: true,
  editOrders: true,
  discounts: true,
  pricing: true,
  createCustomers: true,
  editCustomers: true,
  viewAllCustomers: true,
  push: true,
  analytics: true,
};

/* ── Customers ──────────────────────────────────────────────────────── */

export interface TeamCustomer {
  id: string;
  name: string;
  erpId: string;
  city: string;
  status: "Active" | "Inactive";
}

/* THE SALES APP'S CUSTOMERS ARE MASTER DATA'S (Yash, 2026-12-18) — one
   customer list, global; Team access only says who covers which. */
export const TEAM_CUSTOMERS: TeamCustomer[] = MD_CUSTOMER_RECORDS.map((c) => ({
  id: c.uid,
  name: c.name,
  erpId: c.erpId,
  city: regionOf(c),
  status: c.status === "active" ? "Active" : "Inactive",
}));
const CUSTOMER_BY_ID = new Map(TEAM_CUSTOMERS.map((c) => [c.id, c]));
const CUSTOMER_BY_NAME = new Map(TEAM_CUSTOMERS.map((c) => [c.name, c]));
export const customerName = (id: string) => CUSTOMER_BY_ID.get(id)?.name ?? "";
export const customerIdOf = (name: string) => CUSTOMER_BY_NAME.get(name)?.id ?? "";

/* ── People ─────────────────────────────────────────────────────────── */

/** A tenant user. With a role, a member of the Sales team. */
export interface TeamUser {
  id: string;
  name: string;
  email: string;
  role: Role | null;
  /** Customer ids. Kept while the person is an admin, and ignored (PRD §6.7). */
  customers: string[];
  updatedAt: string;
}

export interface LogEntry {
  id: string;
  at: string;
  by: string;
  text: string;
  /** Whom it is about — the member sheet's Activity reads these. */
  userId?: string;
  customerIds?: string[];
}

const PEOPLE: [string, Role | null, number][] = [
  ["Priya Nair", "admin", 0],
  ["Marcus Bell", "admin", 0],
  ["Sam Kowalski", "manager", 9],
  ["Dana Ortiz", "manager", 12],
  ["Leah Whitman", "manager", 7],
  ["Tom Reyes", "rep", 6],
  ["Anita Shah", "rep", 5],
  ["Jordan Price", "rep", 4],
  ["Chris Lowe", "rep", 6],
  ["Maya Chen", "rep", 3],
  ["Diego Alvarez", "rep", 5],
  ["Rachel Kim", "rep", 4],
  ["Ben Foster", "rep", 2],
  ["Nora Quinn", "rep", 6],
  ["Owen Park", "rep", 3],
  ["Isla Grant", "rep", 0],
  ["Hector Ruiz", "rep", 5],
  ["Grace Lee", "rep", 4],
  ["Victor Hale", null, 0],
  ["Elena Morales", null, 0],
  ["Kevin Doyle", null, 0],
  ["Zoe Turner", null, 0],
  ["Paul Nguyen", null, 0],
  ["Hannah Wright", null, 0],
  ["Ali Hassan", null, 0],
  ["Megan Ross", null, 0],
  ["Ian Brooks", null, 0],
  ["Lucy Adams", null, 0],
  ["Ravi Menon", null, 0],
  ["Sofia Bianchi", null, 0],
];

function seed(): { users: TeamUser[]; log: LogEntry[] } {
  let cursor = 0;
  const users = PEOPLE.map(([name, role, n], i) => {
    /* Master Data has a handful of customers: the first ones are spread
       over the team, the last two are left with nobody. */
    const pool = Math.max(1, TEAM_CUSTOMERS.length - 2);
    const customers: string[] = [];
    for (let k = 0; k < Math.min(n, 3); k++) {
      const id = TEAM_CUSTOMERS[cursor % pool].id;
      if (!customers.includes(id)) customers.push(id);
      cursor += 1;
    }
    /* Managers overlap their reps' customers — a customer has several people. */
    if (role === "manager") {
      const id = TEAM_CUSTOMERS[(i * 2) % pool].id;
      if (!customers.includes(id)) customers.push(id);
    }
    const [first, last] = name.toLowerCase().split(" ");
    return {
      id: `u-${i + 1}`,
      name,
      email: `${first}.${last}@fleetpanda.example`,
      role,
      customers: [...new Set(customers)],
      updatedAt: new Date(Date.UTC(2026, 11, 1 + (i % 17), 15, (i * 7) % 60)).toISOString(),
    };
  });
  const at = (d: number, h: number) => new Date(Date.UTC(2026, 11, d, h, 12)).toISOString();
  /* THREE WEEKS OF CHANGES (Yash, 2026-12-19) — enough for the Activity
     feed's date window, filters and pages to mean something. */
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "";
  const cust = (k: number) => TEAM_CUSTOMERS[k % TEAM_CUSTOMERS.length];
  const ev = (d: number, h: number, by: string, text: string, userId?: string, customerIds?: string[]): Omit<LogEntry, "id"> => ({
    at: at(d, h),
    by,
    text,
    userId,
    customerIds,
  });
  const raw: Omit<LogEntry, "id">[] = [
    ev(1, 15, "Priya Nair", `Gave ${name("u-2")} the role Sales admin`, "u-2"),
    ev(1, 16, "Priya Nair", "Turned View all customers off for Sales manager"),
    ev(2, 15, "Priya Nair", `Gave ${name("u-3")} the role Sales manager`, "u-3"),
    ev(2, 17, "Priya Nair", `Assigned ${name("u-3")} to 3 customers`, "u-3", [cust(0).id, cust(1).id, cust(2).id]),
    ev(3, 14, "Marcus Bell", `Gave ${name("u-4")} the role Sales rep`, "u-4"),
    ev(3, 15, "Marcus Bell", `Assigned ${name("u-4")} to ${cust(3).name}`, "u-4", [cust(3).id]),
    ev(4, 16, "Priya Nair", `Assigned ${name("u-6")} to 3 customers`, "u-6", [cust(0).id, cust(4).id, cust(2).id]),
    ev(5, 13, "Marcus Bell", `Gave ${name("u-5")} the role Sales manager`, "u-5"),
    ev(5, 19, "Marcus Bell", "Turned Apply discounts off for Sales rep"),
    ev(6, 15, "Priya Nair", `Removed ${name("u-6")} from ${cust(4).name}`, "u-6", [cust(4).id]),
    ev(7, 14, "Priya Nair", `Added ${name("u-7")} as Sales rep with 3 customers`, "u-7", [cust(1).id, cust(3).id, cust(4).id]),
    ev(8, 18, "Marcus Bell", `Added ${name("u-8")} as Sales rep`, "u-8"),
    ev(8, 19, "Marcus Bell", `Assigned ${name("u-8")} to 2 customers`, "u-8", [cust(0).id, cust(2).id]),
    ev(9, 14, "Marcus Bell", "Turned Edit orders off for Sales rep"),
    ev(10, 16, "Priya Nair", `Tried to change ${name("u-1")} from Sales admin — refused, last Sales admin`, "u-1"),
    ev(11, 15, "Priya Nair", `Changed ${name("u-9")} from Sales manager → Sales rep`, "u-9"),
    ev(12, 18, "Priya Nair", `Changed ${name("u-4")} from Sales rep → Sales manager`, "u-4"),
    ev(13, 14, "Marcus Bell", `Removed ${name("u-29")}’s access (Sales rep, 2 customers)`, "u-29"),
    ev(14, 15, "Marcus Bell", "Turned Access analytics on for Sales manager"),
    ev(15, 17, "Marcus Bell", `Assigned ${name("u-16")} the role Sales rep`, "u-16"),
    ev(16, 14, "Priya Nair", `Assigned ${name("u-10")} to ${cust(1).name}`, "u-10", [cust(1).id]),
    ev(16, 15, "Priya Nair", `Removed ${name("u-11")} from ${cust(3).name}`, "u-11", [cust(3).id]),
    ev(17, 16, "Marcus Bell", "Turned Push notifications on for Sales rep"),
    ev(18, 13, "Priya Nair", `Assigned ${name("u-12")} to 2 customers`, "u-12", [cust(2).id, cust(4).id]),
  ];
  const log: LogEntry[] = raw.map((e, i) => ({ ...e, id: `l-${i + 1}` }));

  return { users, log };
}

/* ── Store ──────────────────────────────────────────────────────────── */

interface State {
  users: TeamUser[];
  perms: Record<Role, PermSet>;
  log: LogEntry[];
}

const initial = seed();
let state: State = {
  users: initial.users,
  perms: {
    admin: { ...ALL_ON },
    manager: { ...ALL_ON, viewAllCustomers: false },
    rep: {
      ...ALL_ON,
      editOrders: false,
      discounts: false,
      createCustomers: false,
      editCustomers: false,
      viewAllCustomers: false,
      analytics: false,
    },
  },
  log: initial.log,
};
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
export function useTeam(): State {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

let seq = 100;
const now = () => new Date().toISOString();
function write(users: TeamUser[], entries: Omit<LogEntry, "id" | "at" | "by">[]) {
  set({
    ...state,
    users,
    /* OLDEST FIRST — the timeline reverses it (most recent on top). */
    log: [...state.log, ...entries.map((e) => ({ ...e, id: `l-${++seq}`, at: now(), by: ME }))],
  });
}
const userById = (id: string) => state.users.find((u) => u.id === id);
const patchUser = (id: string, p: Partial<TeamUser>) =>
  state.users.map((u) => (u.id === id ? { ...u, ...p, updatedAt: now() } : u));
const adminCount = () => state.users.filter((u) => u.role === "admin").length;

/** What a member sees: every customer, or the ones assigned (PRD §6.2). */
export function seesAll(role: Role | null, perms: Record<Role, PermSet>): boolean {
  return role === "admin" || (role !== null && perms[role].viewAllCustomers);
}

export const LAST_ADMIN = "The last Sales admin can’t lose the role";

/** Returns an error to show, or null. */
export function setRole(userId: string, role: Role): string | null {
  const u = userById(userId);
  if (!u || u.role === role) return null;
  if (u.role === "admin" && adminCount() === 1) {
    write(state.users, [{ text: `Tried to change ${u.name} from Sales admin — refused, last Sales admin`, userId }]);
    return LAST_ADMIN;
  }
  write(patchUser(userId, { role }), [
    {
      text: u.role
        ? `Changed ${u.name} from ${ROLE_LABEL[u.role]} → ${ROLE_LABEL[role]}`
        : `Gave ${u.name} the role ${ROLE_LABEL[role]}`,
      userId,
    },
  ]);
  return null;
}

/** Several members to one role (the Members list's bulk bar). The last Sales
 *  admin is skipped, never refused for the rest. */
export function setRoles(userIds: string[], role: Role): { changed: number; skipped: number } {
  let admins = adminCount();
  let users = state.users;
  const entries: Omit<LogEntry, "id" | "at" | "by">[] = [];
  let skipped = 0;
  for (const id of userIds) {
    const u = users.find((x) => x.id === id);
    if (!u || u.role === role) continue;
    if (u.role === "admin" && admins === 1) {
      skipped += 1;
      continue;
    }
    if (u.role === "admin") admins -= 1;
    if (role === "admin") admins += 1;
    users = users.map((x) => (x.id === id ? { ...x, role, updatedAt: now() } : x));
    entries.push({
      text: u.role ? `Changed ${u.name} from ${ROLE_LABEL[u.role]} → ${ROLE_LABEL[role]}` : `Gave ${u.name} the role ${ROLE_LABEL[role]}`,
      userId: id,
    });
  }
  if (entries.length) write(users, entries);
  return { changed: entries.length, skipped };
}

/** The store as it is now, outside React (the Master Data list reads it). */
export const teamNow = () => state;

export function removeAccess(userId: string): string | null {
  const u = userById(userId);
  if (!u?.role) return null;
  if (u.role === "admin" && adminCount() === 1) {
    write(state.users, [{ text: `Tried to remove ${u.name}’s access — refused, last Sales admin`, userId }]);
    return LAST_ADMIN;
  }
  write(patchUser(userId, { role: null, customers: [] }), [
    { text: `Removed ${u.name}’s access (${ROLE_LABEL[u.role]}, ${u.customers.length} customers)`, userId },
  ]);
  return null;
}

/** Additive: customers already assigned are skipped and counted (PRD §6.6). */
export function assign(userId: string, customerIds: string[]): { added: number; skipped: number } {
  const u = userById(userId);
  if (!u) return { added: 0, skipped: 0 };
  const fresh = customerIds.filter((c) => !u.customers.includes(c));
  const skipped = customerIds.length - fresh.length;
  if (fresh.length === 0) return { added: 0, skipped };
  write(patchUser(userId, { customers: [...u.customers, ...fresh] }), [
    {
      text:
        fresh.length === 1
          ? `Assigned ${u.name} to ${customerName(fresh[0])}`
          : `Assigned ${u.name} to ${fresh.length} customers`,
      userId,
      customerIds: fresh,
    },
  ]);
  return { added: fresh.length, skipped };
}

export function unassign(userId: string, customerId: string) {
  const u = userById(userId);
  if (!u || !u.customers.includes(customerId)) return;
  write(patchUser(userId, { customers: u.customers.filter((c) => c !== customerId) }), [
    { text: `Removed ${u.name} from ${customerName(customerId)}`, userId, customerIds: [customerId] },
  ]);
}

export function addMember(userId: string, role: Role) {
  const u = userById(userId);
  if (!u || u.role) return;
  write(patchUser(userId, { role }), [{ text: `Gave ${u.name} the role ${ROLE_LABEL[role]}`, userId }]);
}

/** A new person, straight onto the team (the add sheet: name, email, role,
 *  customers). Returns the new id. */
export function createMember(name: string, email: string, role: Role, customerIds: string[]): string {
  const id = `u-${++seq}`;
  const user: TeamUser = { id, name, email, role, customers: customerIds, updatedAt: now() };
  write([...state.users, user], [
    {
      text: customerIds.length
        ? `Added ${name} as ${ROLE_LABEL[role]} with ${customerIds.length} ${customerIds.length === 1 ? "customer" : "customers"}`
        : `Added ${name} as ${ROLE_LABEL[role]}`,
      userId: id,
      customerIds,
    },
  ]);
  return id;
}

/** Would this role change leave the team with no Sales admin? */
export function isLastAdmin(userId: string): boolean {
  return userById(userId)?.role === "admin" && adminCount() === 1;
}

/** What a role change does, in words — the confirm before it. */
export function roleChangeEffects(u: TeamUser, to: Role, perms: Record<Role, PermSet>): string[] {
  const from = u.role;
  if (!from) return [];
  const on = (r: Role, k: PermKey) => r === "admin" || perms[r][k];
  const keys = PERM_GROUPS.flatMap((g) => g.perms.map((p) => p.key)).filter((k) => k !== "viewAllCustomers");
  const gains = keys.filter((k) => !on(from, k) && on(to, k)).map((k) => PERM_LABEL[k]);
  const loses = keys.filter((k) => on(from, k) && !on(to, k)).map((k) => PERM_LABEL[k]);
  const out: string[] = [];
  if (gains.length) out.push(`Can now: ${gains.join(", ")}`);
  if (loses.length) out.push(`Can no longer: ${loses.join(", ")}`);
  const n = u.customers.length;
  const list = `${n} assigned ${n === 1 ? "customer" : "customers"}`;
  if (seesAll(to, perms)) {
    if (!seesAll(from, perms)) out.push(n ? `Sees every customer; their ${list} are kept` : "Sees every customer");
  } else if (seesAll(from, perms)) {
    out.push(n ? `Sees only their ${list}` : "Sees no customers until some are assigned");
  } else {
    out.push(n ? `Keeps their ${list}` : "Has no customers assigned");
  }
  return out;
}

export function setPermission(role: Role, key: PermKey, on: boolean) {
  if (role === "admin") return;
  set({
    ...state,
    perms: { ...state.perms, [role]: { ...state.perms[role], [key]: on } },
    log: [
      ...state.log,
      {
        id: `l-${++seq}`,
        at: now(),
        by: ME,
        text: `Turned ${PERM_LABEL[key]} ${on ? "on" : "off"} for ${ROLE_LABEL[role]}`,
      },
    ],
  });
}

/** Members covering a customer, by name. */
export function coverOf(users: TeamUser[], customerId: string): TeamUser[] {
  return users.filter((u) => (u.role === "manager" || u.role === "rep") && u.customers.includes(customerId));
}

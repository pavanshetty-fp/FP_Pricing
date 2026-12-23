import * as React from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Ban, FileSignature, ListOrdered, LockOpen, MoreHorizontal, Pencil, Printer, ScrollText, Trash2, TrendingUp, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Pill } from "@/components/ui/pill";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { SheetField, SheetSection, SheetSectionInset } from "@/components/side-sheet/parts";
import { TableCellInput, TableCellSelect, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { HangingPick, addPicked } from "./HangingPick";
import type { ListColumn } from "../ListTable";
import { CELL, RecordSheet } from "../RecordSheet";
import { ActivityCard, SheetRail } from "../SheetCards";
import { useReorder } from "../SalesSettingsScreen";
import { SettingsPage } from "../SettingsPage";
import { StandardList } from "../StandardList";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { fitColumns } from "./fitColumns";
import { CountList, countText } from "./CountList";
import { CUSTOMERS, PRODUCTS, SHIPTOS, customerOf, productOf, shiptoOf, shiptosOfCustomer } from "./seed";
import {
  ALL_COUNTIES,
  BLOCK_LABEL,
  DIM_LABEL,
  MARKETS,
  OP_LABEL,
  PRIORITY_LABEL,
  REVIEWER_ROLES,
  STATUS_LABEL,
  assetOf,
  condMatches as condMatchesLine,
  contractById,
  contractFits,
  deleteRule,
  fmtDay,
  opsOf,
  restoreRule,
  saveRule,
  setIndexDays,
  setPriority,
  setProcess,
  useContracts,
  type Blocked,
  type Cond,
  type Contract,
  type Dim,
  type Priority,
  type Process,
  type SelectionRule,
} from "./contracts";
import { ContractSheets, alertOf, AppliesTo } from "./ContractScreens";
import { CheckRow, Choice, NumField, SwitchRow, gal, pickRows, type Opened } from "./ContractForms";

/*
  THE OTHER CONTRACT PAGES (Yash, 2026-12-21) — from the Lovable mock:
  Blocked orders, Delivery balances (the
  printable per contract × location × product balance), Selection rules and
  Settings (contract priority and the update process). Usage lives in each
  contract's Usage tab (Yash, 2026-12-22).
*/

// ----------------------------------------------------------- blocked orders --

type BKey = "order" | "customer" | "shipto" | "product" | "quantity" | "date" | "contract" | "readiness" | "reason" | "resolution" | "actions";
const BLOCKED_COLUMNS: ListColumn<BKey>[] = [
  { key: "order", label: "Order", width: 120, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "shipto", label: "Ship-to", width: 200, sortable: true },
  { key: "product", label: "Product", width: 170, sortable: true },
  { key: "quantity", label: "Quantity (gal)", width: 120, sortable: true },
  { key: "date", label: "Delivery date", width: 130, sortable: true },
  { key: "contract", label: "Contract", width: 130, sortable: true },
  { key: "readiness", label: "Readiness", width: 120, sortable: true },
  { key: "reason", label: "Blocked reason", width: 190, sortable: true },
  { key: "resolution", label: "Resolution", width: 170, sortable: true },
  { key: "actions", label: "", width: 44 },
];

export function BlockedOrdersScreen() {
  const s = useContracts();
  const [open, setOpen] = React.useState<Opened | null>(null);
  const text = (b: Blocked, k: BKey): string => {
    switch (k) {
      case "order":
        return b.line.orderId;
      case "customer":
        return customerOf(b.line.customerId).name;
      case "shipto":
        return shiptoOf(b.line.shiptoId).name;
      case "product":
        return productOf(b.line.productId).name;
      case "quantity":
        return gal(b.line.gallons);
      case "date":
        return fmtDay(b.line.at);
      case "contract":
        return contractById(b.contractId)?.code ?? "—";
      case "readiness":
        return "Blocked";
      case "reason":
        return BLOCK_LABEL[b.reason];
      case "resolution":
        return b.reason === "exhausted" ? "Add volume" : "Release order";
      default:
        return "";
    }
  };
  const columns = React.useMemo(() => fitColumns(BLOCKED_COLUMNS, s.blocked, (b, k) => [text(b, k)], ["readiness"]), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (b: Blocked) => {
    const c = contractById(b.contractId)!;
    if (b.reason === "exhausted") return setOpen({ sheet: "form", kind: "volume", fromId: c.id });
    return setOpen({ sheet: "release", id: b.line.id });
  };
  return (
    <>
      <StandardList<Blocked, BKey>
        rows={s.blocked}
        columns={columns}
        rowId={(b) => b.line.id}
        text={text}
        sortValue={(b, k) => (k === "quantity" ? b.line.gallons : k === "date" ? b.line.at : undefined)}
        renderCell={(b, k) => {
          if (k === "readiness") return <Pill kind="critical">Blocked</Pill>;
          if (k === "resolution")
            return (
              <Button
                variant="outline"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  act(b);
                }}
              >
                {text(b, "resolution")}
              </Button>
            );
          const t = text(b, k);
          return (
            <span className="block truncate tabular-nums" title={t}>
              {t}
            </span>
          );
        }}
        rowMenu={(b) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for order ${b.line.orderId}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => setOpen({ sheet: "release", id: b.line.id })}>
                <LockOpen />
                Release order
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setOpen({ sheet: "contract", id: b.contractId, tab: "orders", picked: ["status:Blocked"] })}>
                <ScrollText />
                Open contract
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setOpen({ sheet: "form", kind: "volume", fromId: b.contractId })}>
                <FileSignature />
                Additional volume contract
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setOpen({ sheet: "form", kind: "renewal", fromId: b.contractId })}>
                <Workflow />
                Renew contract
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={[
          { key: "reason", label: "Blocked reason", options: Object.values(BLOCK_LABEL) },
          { key: "customer", label: "Customer", options: [...new Set(s.blocked.map((b) => text(b, "customer")))].sort() },
          { key: "contract", label: "Contract", options: [...new Set(s.blocked.map((b) => text(b, "contract")))].sort() },
          { key: "product", label: "Product", options: [...new Set(s.blocked.map((b) => text(b, "product")))].sort() },
        ]}
        facetValues={(b, f) => [text(b, f as BKey)]}
        groupDims={[
          { key: "reason", label: "Blocked reason", hides: "reason", valuesOf: (b: Blocked) => [text(b, "reason")] },
          { key: "contract", label: "Contract", hides: "contract", valuesOf: (b: Blocked) => [text(b, "contract")] },
          { key: "customer", label: "Customer", hides: "customer", valuesOf: (b: Blocked) => [text(b, "customer")] },
        ]}
        storageKey="pricing-contracts-blocked"
        noun="blocked orders"
        nounOne="blocked order"
        searchPlaceholder="Search blocked orders…"
        onOpen={(b) => setOpen({ sheet: "contract", id: b.contractId, tab: "orders", picked: ["status:Blocked"] })}
        openLabel={(b) => `Open ${text(b, "contract")}`}
        emptyIcon={<Ban />}
      />
      <ContractSheets open={open} setOpen={setOpen} />
    </>
  );
}

// -------------------------------------------------------- delivery balances --

interface Balance {
  id: string;
  c: Contract;
  location: string;
  productId: string;
  basis: string;
  remaining: number;
  reserved: number;
  available: number;
  readiness: string;
}
type DKey = "contract" | "customer" | "location" | "product" | "basis" | "remaining" | "reserved" | "available" | "readiness";
const BALANCE_COLUMNS: ListColumn<DKey>[] = [
  { key: "contract", label: "Contract", width: 130, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "location", label: "Location", width: 220, sortable: true },
  { key: "product", label: "Product", width: 170, sortable: true },
  { key: "basis", label: "Allocation basis", width: 170, sortable: true },
  { key: "remaining", label: "Remaining (gal)", width: 130, sortable: true },
  { key: "reserved", label: "Reserved (gal)", width: 130, sortable: true },
  { key: "available", label: "Available (gal)", width: 130, sortable: true },
  { key: "readiness", label: "Delivery readiness", width: 180, sortable: true },
];
const READY_KIND: Record<string, "success" | "caution" | "critical" | "info" | "neutral"> = {
  "Allocation available": "success",
  "Allocation running low": "caution",
  "Allocation exhausted": "critical",
  "Next in line": "info",
  "Not started": "info",
};

export function DeliveryBalancesScreen() {
  const s = useContracts();
  const [open, setOpen] = React.useState<Opened | null>(null);
  const rows = React.useMemo<Balance[]>(() => {
    const out: Balance[] = [];
    for (const c of s.contracts) {
      const u = s.usage.get(c.id)!;
      if (u.status === "expired" || u.status === "terminated") continue;
      const places =
        c.appliesTo === "customer" ? ["All ship-tos"] : c.appliesTo === "shiptos" ? c.shiptoIds.map((id) => shiptoOf(id).name) : c.assetIds.map((a) => `${shiptoOf(assetOf(a)!.shiptoId).name} · ${a}`);
      for (const place of places)
        for (const p of c.productIds) {
          const pu = u.byProduct.get(p)!;
          const readiness =
            u.status === "upcoming"
              ? "Not started"
              : u.status === "queued"
                ? "Next in line"
                : pu.available <= 0
                  ? "Allocation exhausted"
                  : alertOf(c, u)?.text === "Allocation running low"
                      ? "Allocation running low"
                      : "Allocation available";
          out.push({
            id: `${c.id}:${place}:${p}`,
            c,
            location: place,
            productId: p,
            basis: c.split ? "Per-product allocation" : "Shared contract allocation",
            remaining: Math.max(0, pu.allocated - pu.delivered),
            reserved: pu.reserved,
            available: pu.available,
            readiness,
          });
        }
    }
    return out;
  }, [s]);
  const text = (b: Balance, k: DKey): string =>
    k === "contract"
      ? b.c.code
      : k === "customer"
        ? customerOf(b.c.customerId).name
        : k === "location"
          ? b.location
          : k === "product"
            ? productOf(b.productId).name
            : k === "basis"
              ? b.basis
              : k === "remaining"
                ? gal(b.remaining)
                : k === "reserved"
                  ? gal(b.reserved)
                  : k === "available"
                    ? gal(b.available)
                    : b.readiness;
  const columns = React.useMemo(() => fitColumns(BALANCE_COLUMNS, rows, (b, k) => [text(b, k)], ["readiness"]), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = (k: DKey) => [...new Set(rows.map((b) => text(b, k)))].sort();
  return (
    <>
      <StandardList<Balance, DKey>
        rows={rows}
        columns={columns}
        rowId={(b) => b.id}
        text={text}
        sortValue={(b, k) => (k === "remaining" ? b.remaining : k === "reserved" ? b.reserved : k === "available" ? b.available : undefined)}
        renderCell={(b, k) => {
          if (k === "readiness") return <Pill kind={READY_KIND[b.readiness] ?? "neutral"}>{b.readiness}</Pill>;
          const t = text(b, k);
          return (
            <span className="block truncate tabular-nums" title={t}>
              {t}
            </span>
          );
        }}
        facets={[
          { key: "customer", label: "Customer", options: opts("customer") },
          { key: "product", label: "Product", options: opts("product") },
          { key: "basis", label: "Allocation basis", options: opts("basis") },
          { key: "readiness", label: "Delivery readiness", options: opts("readiness") },
          { key: "contract", label: "Contract", options: opts("contract") },
        ]}
        facetValues={(b, f) => [text(b, f as DKey)]}
        groupDims={[
          { key: "contract", label: "Contract", hides: "contract", valuesOf: (b: Balance) => [text(b, "contract")] },
          { key: "customer", label: "Customer", hides: "customer", valuesOf: (b: Balance) => [text(b, "customer")] },
          { key: "location", label: "Location", hides: "location", valuesOf: (b: Balance) => [text(b, "location")] },
          { key: "product", label: "Product", hides: "product", valuesOf: (b: Balance) => [text(b, "product")] },
          { key: "basis", label: "Allocation basis", hides: "basis", valuesOf: (b: Balance) => [text(b, "basis")] },
          { key: "readiness", label: "Delivery readiness", hides: "readiness", valuesOf: (b: Balance) => [text(b, "readiness")] },
        ]}
        storageKey="pricing-contracts-balances"
        noun="balances"
        nounOne="balance"
        searchPlaceholder="Search balances…"
        ctaLabel="Print balances"
        ctaIcon={<Printer />}
        onCreate={() => window.print()}
        onOpen={(b) => setOpen({ sheet: "contract", id: b.c.id, tab: "products" })}
        openLabel={(b) => `Open ${b.c.code}`}
        emptyIcon={<Printer />}
      />
      <ContractSheets open={open} setOpen={setOpen} />
    </>
  );
}

// ---------------------------------------------------------- selection rules --

const DIMS = Object.keys(DIM_LABEL) as Dim[];
const valueOptions = (d: Dim): { names: string[]; toName: (v: string) => string; toValue: (n: string) => string } => {
  if (d === "customer") return { names: CUSTOMERS.map((c) => c.name), toName: (v) => (v ? customerOf(v).name : ""), toValue: (n) => CUSTOMERS.find((c) => c.name === n)?.id ?? "" };
  if (d === "shipto") return { names: SHIPTOS.map((x) => x.name), toName: (v) => (v ? shiptoOf(v).name : ""), toValue: (n) => SHIPTOS.find((x) => x.name === n)?.id ?? "" };
  if (d === "product") return { names: PRODUCTS.map((p) => p.name), toName: (v) => (v ? productOf(v).name : ""), toValue: (n) => PRODUCTS.find((p) => p.name === n)?.id ?? "" };
  if (d === "market") return { names: MARKETS, toName: (v) => v, toValue: (n) => n };
  return { names: ALL_COUNTIES, toName: (v) => v, toValue: (n) => n };
};
export const condText = (c: Cond) => `${DIM_LABEL[c.dim]} ${OP_LABEL[c.op]} ${c.dim === "gallons" ? `${gal(Number(c.value))} gal` : valueOptions(c.dim).toName(c.value)}`;
const ifText = (r: SelectionRule) => r.conds.map(condText).join(r.match === "all" ? " and " : " or ");
const thenText = (r: SelectionRule) => `${PRIORITY_LABEL[r.rank]}${r.preferred.length ? ` · ${countText(r.preferred.map((id) => contractById(id)?.code ?? id), "contract")} first` : ""}`;

type RKey = "priority" | "name" | "if" | "then" | "orders" | "by" | "actions";
const RULE_COLUMNS: ListColumn<RKey>[] = [
  { key: "priority", label: "Priority", width: 90, sortable: true },
  { key: "name", label: "Rule", width: 280, sortable: true },
  { key: "if", label: "If", width: 320, sortable: true },
  { key: "then", label: "Then rank by", width: 240, sortable: true },
  { key: "orders", label: "Open orders matched", width: 160, sortable: true },
  { key: "by", label: "Created by", width: 150, sortable: true },
  { key: "actions", label: "", width: 44 },
];

export function SelectionRulesScreen() {
  const s = useContracts();
  const [open, setOpen] = React.useState<{ id: string | null } | null>(null);
  const matched = (r: SelectionRule) =>
    s.lines.filter((l) => l.status === "open" && r.conds.length && (r.match === "all" ? r.conds.every((c) => condMatchesLine(c, l)) : r.conds.some((c) => condMatchesLine(c, l)))).length;
  const text = (r: SelectionRule, k: RKey): string =>
    k === "priority" ? String(r.priority) : k === "name" ? r.name : k === "if" ? ifText(r) : k === "then" ? thenText(r) : k === "orders" ? String(matched(r)) : k === "by" ? r.createdBy : "";
  return (
    <>
      <StandardList<SelectionRule, RKey>
        rows={[...s.rules].sort((a, b) => a.priority - b.priority)}
        columns={fitColumns(RULE_COLUMNS, s.rules, (r, k) => [text(r, k)])}
        rowId={(r) => r.id}
        text={text}
        sortValue={(r, k) => (k === "priority" ? r.priority : k === "orders" ? matched(r) : undefined)}
        renderCell={(r, k) => {
          const t = text(r, k);
          if (k === "then" && r.preferred.length > 1)
            return (
              <span className="block truncate">
                {`${PRIORITY_LABEL[r.rank]} · `}
                <CountList one="contract" title={`${r.name}: preferred contracts`} items={r.preferred.map((id) => ({ name: contractById(id)?.code ?? id, below: customerOf(contractById(id)?.customerId ?? "")?.name }))} />
                {" first"}
              </span>
            );
          return (
            <span className="block truncate tabular-nums" title={t}>
              {t}
            </span>
          );
        }}
        rowMenu={(r) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.name}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setOpen({ id: r.id })}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  const gone = deleteRule(r.id);
                  toast.success("Rule deleted", { action: gone ? { label: "Undo", onClick: () => restoreRule(gone) } : undefined });
                }}
              >
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        facets={[{ key: "then", label: "Rank by", options: Object.values(PRIORITY_LABEL) }]}
        facetValues={(r, f) => (f === "then" ? [PRIORITY_LABEL[r.rank]] : [])}
        storageKey="pricing-contracts-rules"
        noun="selection rules"
        nounOne="selection rule"
        searchPlaceholder="Search rules…"
        ctaLabel="Create rule"
        onCreate={() => setOpen({ id: null })}
        onOpen={(r) => setOpen({ id: r.id })}
        openLabel={(r) => `Open ${r.name}`}
        emptyIcon={<Workflow />}
      />
      {open && <RuleSheet key={open.id ?? "new"} id={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}


const fitsRule = (conds: Cond[], match: "all" | "any") => (id: string) => {
  const c = contractById(id);
  return !!c && contractFits(c, conds, match);
};

/**
 * PREFERRED CONTRACTS ARE ONE TABLE (Yash, 2026-12-22): add a row, pick the
 * contract, its details follow. Rows drag into the order they draw in (UX-61).
 */
function PreferredContracts({ rows, onRows, options, oneCustomer }: { rows: string[]; onRows: (next: string[]) => void; options: Contract[]; /** The rule is for one customer: its name isn't repeated. */ oneCustomer: boolean }) {
  const s = useContracts();
  const picked = rows.map((x) => (x ? contractById(x) : null)).filter((x): x is Contract => !!x);
  const { rowProps, grip } = useReorder(picked, (c) => c.id, (next) => onRows([...next.map((c) => c.id), ...rows.filter((x) => !x)]));
  /* WHAT HELPS YOU CHOOSE (Yash, 2026-12-22) — where it stands, until when, at what price. */
  const pickText = (c: Contract) => {
    const st = s.usage.get(c.id)?.status ?? "active";
    const price = c.basis === "index" ? "Index-linked" : c.split ? "Price by product" : `$${c.price.toFixed(4)}`;
    return [STATUS_LABEL[st], st === "upcoming" ? `Starts ${fmtDay(c.start)}` : `Ends ${fmtDay(c.end)}`, price].join(" · ");
  };
  const about = Object.fromEntries(options.map((c) => [c.id, { label: c.code, end: `${gal(s.usage.get(c.id)?.available ?? 0)} gal`, lines: [...(oneCustomer ? [] : [customerOf(c.customerId).name]), pickText(c)] }]));
  const TH = "px-3 py-2.5 text-left text-sm font-medium";
  return (
    <SheetSection
      title="Preferred contracts first"
      id="rule-preferred"
      flush
      hanging={
        /* Gone once every contract that fits is in the table. */
        rows.length < options.length ? (
          <HangingPick
            label="Add contract"
            unitLabel="contract"
            wide
            options={options.map((x) => x.id)}
            taken={rows.filter(Boolean)}
            about={about}
            onPick={(ids) => onRows(addPicked(rows, (x) => !x, ids))}
          />
        ) : undefined
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col style={{ width: CELL.check }} />
          {/* Equal columns (Yash, 2026-12-22) — counts are short, none needs the slack. */}
          <col />
          {!oneCustomer && <col />}
          <col />
          <col />
          <col />
          <col style={{ width: CELL.bin }} />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th aria-hidden className={TH} />
            <th className={TH}>Contract</th>
            {!oneCustomer && <th className={TH}>Customer</th>}
            <th className={TH}>Products</th>
            <th className={TH}>Applies to</th>
            <th className={TH}>Available (gal)</th>
            <th aria-hidden className="bg-fp-table-header" />
          </tr>
        </thead>
        <tbody>
          {rows.map((id, i) => {
            const c = id ? contractById(id) : null;
            const drag = c ? rowProps(c.id) : null;
            return (
              <tr key={id || `blank-${i}`} className={cn("group/row h-11 border-b border-border last:border-b-0", drag?.className)} onDragOver={drag?.onDragOver} onDrop={drag?.onDrop}>
                <td className="p-0 text-center">{c && grip(c.id, c.code)}</td>
                <td className="relative p-0">
                  <SelectionTabsMultiSelect
                    display={c?.code ?? ""}
                    wide
                    values={rows.filter(Boolean)}
                    options={options.map((x) => x.id)}
                    about={about}
                    placeholder="Select contract"
                    unitLabel="contract"
                    emptyText="No contracts match the rule's conditions."
                    aria-label={`Contract ${i + 1}`}
                    onChange={(ids) => onRows(pickRows(rows, i, ids))}
                  />
                </td>
                {!oneCustomer && (
                  <td className="truncate px-3 text-sm" title={c ? customerOf(c.customerId).name : undefined}>
                    {c ? customerOf(c.customerId).name : ""}
                  </td>
                )}
                <td className="truncate px-3 text-sm">
                  {c && <CountList one="product" title={`${c.code} products`} items={c.productIds.map((p) => productOf(p).name)} />}
                </td>
                <td className="truncate px-3 text-sm">
                  {c && <AppliesTo c={c} level={2} />}
                </td>
                <td className="px-3 text-sm tabular-nums">{c ? gal(s.usage.get(c.id)?.available ?? 0) : ""}</td>
                <td className="relative p-0 text-center">
                  {(c || rows.length > 1) && <TableRowRemove aria-label={`Remove ${c?.code ?? "row"}`} onRemove={() => onRows(rows.filter((_, k) => k !== i))} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </SheetSection>
  );
}

function RuleSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useContracts();
  const was = id ? s.rules.find((r) => r.id === id) ?? null : null;
  const [r, setR] = React.useState<Omit<SelectionRule, "id" | "createdAt" | "createdBy" | "audit">>(() =>
    was
      ? { name: was.name, priority: was.priority, match: was.match, conds: was.conds, rank: was.rank, preferred: was.preferred.filter(fitsRule(was.conds, was.match)) }
      : { name: "", priority: (Math.max(0, ...s.rules.map((x) => x.priority)) || 0) + 1, match: "all", conds: [{ dim: "customer", op: "is", value: "" }], rank: s.priority, preferred: [] }
  );
  /* AN OPEN RULE SAVES AS IT CHANGES; a new one waits for Create rule. */
  const patch = (p: Partial<typeof r>) => {
    const next = { ...r, ...p };
    setR(next);
    if (was && next.name.trim() && next.conds.every((c) => c.value)) saveRule({ ...next, id: was.id });
  };
  /* PREFERRING CONTRACTS IS A CHOICE (Yash, 2026-12-22) — ticked on, then its
     table. Unticked, the rule drops them; the rows stay while the sheet is
     open, so ticking again brings them back. */
  const [prefer, setPrefer] = React.useState(r.preferred.length > 0);
  const [rows, setRows] = React.useState<string[]>(() => (r.preferred.length ? r.preferred : [""]));
  const turn = (v: boolean) => {
    setPrefer(v);
    patch({ preferred: v ? rows.filter(Boolean) : [] });
  };
  const onRows = (next: string[]) => {
    setRows(next.length ? next : [""]);
    patch({ preferred: next.filter(Boolean) });
  };
  /* THEY FOLLOW THE CONDITIONS — a contract they rule out leaves the table. */
  const withFit = (conds: Cond[], match: "all" | "any") => {
    const fits = fitsRule(conds, match);
    const had = rows.filter(Boolean);
    const keep = had.filter(fits);
    const gone = had.length - keep.length;
    if (gone && prefer) toast.message(`${gone === 1 ? "1 preferred contract" : `${gone} preferred contracts`} removed: outside the rule's conditions`);
    setRows(keep.length ? keep : [""]);
    return { conds, preferred: prefer ? keep : [] };
  };
  const setCond = (i: number, c: Partial<Cond>) => patch({ ...withFit(r.conds.map((x, k) => (k === i ? { ...x, ...c } : x)), r.match) });
  const live = s.contracts.filter((c) => {
    const st = s.usage.get(c.id)!.status;
    return ((st !== "expired" && st !== "terminated") || r.preferred.includes(c.id)) && contractFits(c, r.conds, r.match);
  });
  /* A ship-to condition offers the rule's customer's ship-tos, each with its address. */
  const ofCustomer = r.match === "all" ? r.conds.find((c) => c.dim === "customer" && c.op === "is" && c.value)?.value : undefined;
  const sites = ofCustomer ? shiptosOfCustomer(ofCustomer) : SHIPTOS;
  const missing = [
    !r.name.trim() && { key: "n", label: "Enter a rule name", target: "rule-what" },
    r.conds.some((c) => !c.value) && { key: "c", label: "Complete each condition", target: "rule-if" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];
  const TH = "px-3 py-2.5 text-left text-sm font-medium";
  const [added, setAdded] = React.useState<number | null>(null);
  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={was ? "edit" : "create"}
      fit={{ tables: [[64, CELL.pick, CELL.pick, CELL.name, CELL.bin], [CELL.check, CELL.pick, CELL.name, CELL.name, CELL.pick, CELL.number + 20, CELL.bin]], rail: !!was }}
      createTitle="Create rule"
      editTitle={was?.name ?? ""}
      createAction="Create rule"
      showCancel={false}
      pending={was ? undefined : missing}
      noFooter={!!was}
      headerSubtitle={<span className="text-sm text-muted-foreground">Contract selection rule</span>}
      onSubmit={() => {
        if (missing.length) return;
        saveRule(r);
        toast.success("Rule created");
        onClose();
      }}
    >
      <div className="flex gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <SheetSection title="Rule" id="rule-what">
            <div className="grid grid-cols-[1fr_140px] gap-x-6 gap-y-5">
              <SheetField label="Rule name" required>
                <Input value={r.name} placeholder="Enter rule name" onChange={(e) => patch({ name: e.target.value })} aria-label="Rule name" />
              </SheetField>
              <SheetField label="Priority" required>
                <Input inputMode="numeric" value={String(r.priority)} onChange={(e) => patch({ priority: Math.max(1, Number(e.target.value) || 1) })} aria-label="Priority" />
              </SheetField>
            </div>
          </SheetSection>
          <SheetSection
            title="If"
            id="rule-if"
            flush
            hanging={
              <HangingAdd
                label="Add condition"
                onClick={() => {
                  setAdded(r.conds.length);
                  setR((x) => ({ ...x, conds: [...x.conds, { dim: "product", op: "is", value: "" }] }));
                }}
              />
            }
          >
            <SheetSectionInset className="border-b border-border">
              <RadioGroup value={r.match} onValueChange={(v) => patch({ match: v as "all" | "any", ...withFit(r.conds, v as "all" | "any") })} className="flex gap-6" aria-label="Match">
                {(
                  [
                    ["all", "All conditions (AND)"],
                    ["any", "Any condition (OR)"],
                  ] as const
                ).map(([k, l]) => (
                  <div key={k} className="flex items-center gap-2">
                    <RadioGroupItem value={k} id={`m-${k}`} />
                    <Label htmlFor={`m-${k}`} className="font-normal">
                      {l}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </SheetSectionInset>
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col className="w-[64px]" />
                <col className="w-[26%]" />
                <col className="w-[22%]" />
                <col />
                <col className="w-[52px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th aria-hidden className={TH} />
                  <th className={TH}>Condition</th>
                  <th className={TH}>Operator</th>
                  <th className={TH}>Value</th>
                  <th aria-hidden className="bg-fp-table-header" />
                </tr>
              </thead>
              <tbody>
                {r.conds.map((c, i) => {
                  const vo = c.dim === "gallons" ? null : valueOptions(c.dim);
                  return (
                    <tr key={i} className="group/row h-11 border-b border-border last:border-b-0">
                      <td className="px-3 text-xs font-semibold text-muted-foreground">{i === 0 ? "Where" : r.match === "any" ? "Or" : "And"}</td>
                      <td className="relative p-0">
                        {/* ONE VALUE — a condition tests one dimension. */}
                        <TableCellSelect
                          autoFocus={added === i}
                          value={DIM_LABEL[c.dim]}
                          options={DIMS.map((d) => DIM_LABEL[d])}
                          aria-label={`Condition ${i + 1}`}
                          onChange={(l) => {
                            const dim = DIMS.find((d) => DIM_LABEL[d] === l)!;
                            setCond(i, { dim, op: opsOf(dim)[0], value: "" });
                          }}
                        />
                      </td>
                      <td className="relative p-0">
                        {/* ONE VALUE — a condition has one operator. */}
                        <TableCellSelect
                          value={OP_LABEL[c.op]}
                          options={opsOf(c.dim).map((o) => OP_LABEL[o])}
                          aria-label={`Operator ${i + 1}`}
                          onChange={(l) => setCond(i, { op: opsOf(c.dim).find((o) => OP_LABEL[o] === l)! })}
                        />
                      </td>
                      <td className="relative p-0">
                        {c.dim === "shipto" ? (
                          <SelectionTabsMultiSelect
                            single
                            values={c.value ? [c.value] : []}
                            options={sites.map((x) => x.id)}
                            about={Object.fromEntries(sites.map((x) => [x.id, { label: x.name, lines: [x.address] }]))}
                            display={c.value ? shiptoOf(c.value).name : ""}
                            placeholder="Select ship-to"
                            aria-label={`Value ${i + 1}`}
                            onChange={([v]) => setCond(i, { value: v })}
                          />
                        ) : vo ? (
                          /* ONE VALUE — "is" compares against one value; another value is another condition. */
                          <TableCellSelect
                            value={vo.toName(c.value)}
                            options={vo.names}
                            placeholder={`Select ${DIM_LABEL[c.dim].toLowerCase()}`}
                            aria-label={`Value ${i + 1}`}
                            onChange={(n) => setCond(i, { value: vo.toValue(n) })}
                          />
                        ) : (
                          <TableCellInput numeric suffix="gal" value={c.value} placeholder="0" aria-label={`Value ${i + 1}`} onChange={(v) => setCond(i, { value: v.replace(/[^\d]/g, "") })} />
                        )}
                      </td>
                      <td className="relative p-0 text-center">
                        {r.conds.length > 1 && <TableRowRemove aria-label={`Remove ${DIM_LABEL[c.dim].toLowerCase()} condition`} onRemove={() => patch(withFit(r.conds.filter((_, k) => k !== i), r.match))} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SheetSection>
          <SheetSection title="Then" id="rule-then">
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-x-6">
                <SheetField label="Rank eligible contracts by">
                  <Choice<Priority> value={r.rank} labels={PRIORITY_LABEL} onChange={(rank) => patch({ rank })} label="Rank by" />
                </SheetField>
              </div>
              <CheckRow label="Prefer some contracts first" checked={prefer} onChange={turn} />
            </div>
          </SheetSection>
          {prefer && <PreferredContracts rows={rows} onRows={onRows} options={live} oneCustomer={!!ofCustomer} />}
        </div>
        {was && (
          <SheetRail className="lg:w-(--fp-rail-w) lg:shrink-0">
            <ActivityCard title="History" entries={was.audit.map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change] }))} />
          </SheetRail>
        )}
      </div>
    </RecordSheet>
  );
}

// ----------------------------------------------------------------- settings --

export function ContractSettingsScreen() {
  const s = useContracts();
  const [priority, setP] = React.useState<Priority>(s.priority);
  const [proc, setProc] = React.useState<Process>(s.process);
  const [days, setDays] = React.useState(s.indexDays);
  const [n, setN] = React.useState(0);
  const dirty = days !== s.indexDays || priority !== s.priority || JSON.stringify(proc) !== JSON.stringify(s.process);
  return (
    <SettingsPage
      dirty={dirty}
      onDiscard={() => {
        setP(s.priority);
        setDays(s.indexDays);
        setN((x) => x + 1);
        setProc(s.process);
      }}
      onSave={() => {
        setPriority(priority);
        setIndexDays(days);
        setProcess(proc);
        toast.success("Contract settings saved");
      }}
      sections={[
        {
          key: "priority",
          label: "Contract priority",
          icon: <ListOrdered />,
          description: "The order eligible contracts draw in when no selection rule matches.",
          content: (
            <RadioGroup value={priority} onValueChange={(v) => setP(v as Priority)} className="flex flex-col gap-3">
              {(Object.keys(PRIORITY_LABEL) as Priority[]).map((k) => (
                <div key={k} className="flex items-center gap-2">
                  <RadioGroupItem value={k} id={`pr-${k}`} />
                  <Label htmlFor={`pr-${k}`} className="font-normal">
                    {PRIORITY_LABEL[k]}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          ),
        },
        {
          key: "index",
          label: "Index price",
          icon: <TrendingUp />,
          content: (
            <SheetField label="Use the last posted price for up to">
              <div className="w-40">
                <NumField key={n} value={days} unit="days" label="Days the last posted price can be used" onChange={(v) => setDays(Math.max(0, Math.floor(v)))} />
              </div>
            </SheetField>
          ),
        },
        {
          key: "process",
          label: "Update process",
          icon: <Workflow />,
          description: "Applies to updates proposed from now on.",
          content: (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">1. Propose update</span>
                <SwitchRow label="Require an update reason" checked={proc.requireReason} onChange={(requireReason) => setProc({ ...proc, requireReason })} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">2. Internal review</span>
                <SwitchRow label="Require internal review" checked={proc.requireReview} onChange={(requireReview) => setProc({ ...proc, requireReview })} />
                {proc.requireReview && (
                  <SheetField label="Reviewer role">
                    <Select value={proc.reviewerRole} onValueChange={(reviewerRole) => setProc({ ...proc, reviewerRole })}>
                      <SelectTrigger className="w-full" aria-label="Reviewer role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {REVIEWER_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </SheetField>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">3. Customer acknowledgement</span>
                <SwitchRow label="Require recorded customer acknowledgement" checked={proc.requireAck} onChange={(requireAck) => setProc({ ...proc, requireAck })} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">4. Apply</span>
                <SwitchRow label="Apply on or after the effective date" checked onChange={() => toast.message("An update always applies on or after its effective date.")} />
              </div>
            </div>
          ),
        },
      ]}
    />
  );
}


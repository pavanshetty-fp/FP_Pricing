import * as React from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DATE_LABEL_FMT, DatePanel, DatePopover } from "@/components/ui/date-picker";
import { Pill } from "@/components/ui/pill";
import { PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SheetField, SheetSection, SheetSectionInset } from "@/components/side-sheet/parts";
import { TableCellInput, TableRowRemove } from "@/components/form-layout/table-cells";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { HangingAdd } from "../HangingAdd";
import { CELL, RecordSheet } from "../RecordSheet";
import { RailRow } from "../SheetCards";
import { DAY, NOW, plural } from "./changeLog";
import { CUSTOMERS, PRODUCTS, categoryOf, customerOf, productOf, shiptoOf, shiptosOfCustomer, stateOf } from "./seed";
import { COUNTIES } from "./taxes";
import {
  APPLIES_LABEL,
  BASIS_LABEL,
  BENCHMARKS,
  BLOCK_LABEL,
  COMPARISON_LABEL,
  DETERMINATION_LABEL,
  DOC_KINDS,
  FULFILLMENT_LABEL,
  KIND_LABEL,
  ADJUST_LABEL,
  MARKETS,
  OVERAGE_LABEL,
  PAYMENT_LABEL,
  PRIORITY_LABEL,
  WINDOWS,
  acknowledgeUpdate,
  addDocument,
  assetOf,
  assetsOfCustomer,
  changedTerms,
  contractById,
  createContract,
  createOrder,
  estimateOf,
  fmtDay,
  lineOrder,
  linked,
  previewOrder,
  proposeRate,
  proposeUpdate,
  recordPayment,
  scopeLocked,
  termChange,
  useContracts,
  type AppliesTo,
  type Contract,
  type ContractDraft,
  type ContractKind,
  type Fulfillment,
  type OrderDraft,
  type ProductTerm,
  type Terms,
} from "./contracts";

/*
  CONTRACT SHEETS (Yash, 2026-12-21) — every form the Lovable mock has, as
  side sheets: a contract (new, renewal, additional volume), a proposed
  update, an order (or its what-if), a rate for a deferred-price order, a
  payment, a document and a customer acknowledgement.
*/

export type Opened =
  | { sheet: "contract"; id: string; tab?: string; picked?: string[] }
  | { sheet: "form"; kind: ContractKind; fromId: string | null }
  | { sheet: "update"; id: string; split?: boolean }
  | { sheet: "order"; id: string; simulate?: boolean }
  | { sheet: "rate"; lineId: string }
  | { sheet: "payment"; id: string }
  | { sheet: "document"; id: string }
  | { sheet: "ack"; id: string };

export const money4 = (n: number) => `$${n.toFixed(4)}`;
export const money2 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const gal = (n: number) => n.toLocaleString();
type Pending = { key: string; label: string; target: string };
const pendingOf = (xs: (Pending | false | null | undefined | "" | 0)[]) => xs.filter(Boolean) as Pending[];

// -------------------------------------------------------------- fields --

export function NumField({ value, unit, label, onChange, invalid, disabled }: { value: number; unit: string; label: string; onChange: (v: number) => void; invalid?: boolean; disabled?: boolean }) {
  const [t, setT] = React.useState(value ? String(value) : "");
  return (
    <InputGroup>
      <InputGroupInput
        inputMode="decimal"
        value={t}
        placeholder="0"
        aria-label={label}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          setT(e.target.value);
          const n = Number(e.target.value.replace(/,/g, ""));
          onChange(Number.isFinite(n) ? n : 0);
        }}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

export function Choice<T extends string>({ value, labels, onChange, label, disabled }: { value: T; labels: Record<T, string>; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)} disabled={disabled}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(labels) as T[]).map((k) => (
          <SelectItem key={k} value={k}>
            {labels[k]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A YES / NO IN A FORM IS A CHECKBOX (FPDS atom.checkbox — "in a table/form"; the mock's too). */
export function CheckRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} disabled={disabled} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

export function SwitchRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />
    </div>
  );
}

const toDate = (t: number | null) => (t === null ? null : new Date(t));
const fromDate = (d: Date | null, end = false) => (d ? new Date(d).setHours(end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0) : null);
const ALL_MARKETS = "All markets";
const ALL_COUNTIES = "All counties";
const countiesFor = (customerId: string) => [...new Set(shiptosOfCustomer(customerId).flatMap((s) => COUNTIES[stateOf(s)] ?? []))].sort();
const TH = "px-3 py-2.5 text-left text-sm font-medium";

/**
 * A CONTRACT DATE — just the calendar (DS `DatePanel calendarOnly`, Pavan
 * 2026-10-29): a day picks it and closes. No presets, no typed date, no Apply
 * (Yash, 2026-12-21: "should be simple").
 */
export function DayField({ value, onChange, min, label }: { value: number | null; onChange: (d: Date) => void; min?: number | null; label: string }) {
  return (
    <DatePopover>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={label} className={cn("w-full justify-start font-normal", value === null && "text-muted-foreground")}>
          <CalendarIcon />
          {value === null ? "Select date" : DATE_LABEL_FMT.format(value)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <DatePanel calendarOnly selected={toDate(value) ?? undefined} onSelect={(d) => d && onChange(d)} disabled={min ? { before: new Date(min) } : undefined} />
      </PopoverContent>
    </DatePopover>
  );
}

/* ------------------------------------------------------------ the terms --

  INDEX-LINKED AND COST-PLUS (Lovable mock) — the rate is the benchmark rate
  as recorded, plus the index adjustment (cost-plus: the margin). Split by
  product, each product records its own benchmark rate and the adjustment is
  shared. Split rates set the contract's totals: gallons and opening gallons
  add up, the price is their weighted average.
*/
export function normTerms<T extends Terms>(t: T): T {
  const adj = linked(t.basis) ? t.adjustment : 0;
  if (!t.split) return linked(t.basis) ? { ...t, price: Math.round((t.refRate + adj) * 10000) / 10000 } : t;
  const productTerms = t.productTerms.map((p) => (linked(t.basis) ? { ...p, price: Math.round(((p.base ?? 0) + adj) * 10000) / 10000 } : p));
  const g = productTerms.reduce((s, p) => s + p.gallons, 0);
  const v = productTerms.reduce((s, p) => s + p.gallons * p.price, 0);
  return { ...t, productTerms, gallons: g, opening: productTerms.reduce((s, p) => s + (p.opening ?? 0), 0), price: g ? Math.round((v / g) * 10000) / 10000 : 0 };
}
const termOf = (rows: ProductTerm[], productId: string, t: Pick<Terms, "price">): ProductTerm => rows.find((r) => r.productId === productId) ?? { productId, price: t.price, gallons: 0, base: 0, opening: 0 };

/**
 * PRODUCTS ARE ROWS (FPDS: picking several makes rows — `TableCellSelect
 * multiple`, Yash 2026-12-21). Split by product, each row carries its rate,
 * gallons and opening delivered; shared, the row is just the product. A
 * contract already running keeps its products: no add, no bin.
 */
function ProductsTable({
  rows,
  onRows,
  t,
  patch,
  added,
}: {
  rows: string[];
  onRows?: (rows: string[]) => void;
  t: Terms;
  patch: (p: Partial<Terms>) => void;
  added: number | null;
}) {
  const picked = rows.filter(Boolean);
  const isLinked = linked(t.basis);
  const setTerm = (productId: string, p: Partial<ProductTerm>) =>
    patch({ productTerms: picked.map((id) => (id === productId ? { ...termOf(t.productTerms, id, t), ...p } : termOf(t.productTerms, id, t))) });
  const setRows = (next: string[]) => {
    if (!onRows) return;
    onRows(next);
    const ids = next.filter(Boolean);
    if (t.split) patch({ productTerms: ids.map((id) => termOf(t.productTerms, id, t)) });
  };
  const num = (v: string) => Number(v.replace(/,/g, "")) || 0;
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col />
        {t.split ? (
          <>
            {isLinked && <col style={{ width: CELL.number + 20 }} />}
            <col style={{ width: CELL.number + 20 }} />
            <col style={{ width: CELL.number + 10 }} />
            <col style={{ width: CELL.number + 50 }} />
          </>
        ) : (
          <col style={{ width: CELL.name }} />
        )}
        {onRows && <col style={{ width: CELL.bin }} />}
      </colgroup>
      <thead>
        <tr className="border-b border-border bg-fp-table-header">
          <th className={TH}>Product</th>
          {t.split ? (
            <>
              {isLinked && <th className={TH}>Benchmark rate</th>}
              <th className={TH}>Rate</th>
              <th className={TH}>Gallons</th>
              <th className={TH}>Opening delivered</th>
            </>
          ) : (
            <th className={TH}>Category</th>
          )}
          {onRows && <th aria-hidden className="bg-fp-table-header" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((id, i) => {
          const r = id ? termOf(t.productTerms, id, t) : null;
          const name = id ? productOf(id).name : "";
          return (
            <tr key={id || `blank-${i}`} className="group/row h-11 border-b border-border last:border-b-0">
              <td className="relative p-0">
                {onRows ? (
                  /* ONE LIST FOR THE TABLE (Yash, 2026-12-21) — every row's picker holds all
                     the table's products: tick to add a row, untick to remove one. */
                  <SelectionTabsMultiSelect
                    autoFocus={added === i}
                    display={name}
                    values={picked.map((x) => productOf(x).name)}
                    options={PRODUCTS.map((p) => p.name)}
                    placeholder="Select product"
                    unitLabel="product"
                    aria-label={`Product ${i + 1}`}
                    onChange={(names) => setRows(pickRows(rows, i, names.map((n) => PRODUCTS.find((p) => p.name === n)?.id).filter((x): x is string => !!x)))}
                  />
                ) : (
                  <span className="block truncate px-3 text-sm">{name}</span>
                )}
              </td>
              {t.split ? (
                <>
                  {isLinked && (
                    <td className="relative p-0">
                      <TableCellInput numeric prefix="$" value={r?.base ? String(r.base) : ""} placeholder="0.0000" disabled={!r} aria-label={`${name} benchmark rate`} onChange={(v) => r && setTerm(id, { base: num(v) })} />
                    </td>
                  )}
                  <td className="relative p-0">
                    {isLinked ? (
                      <span className="block px-3 text-sm tabular-nums text-muted-foreground">{r ? money4(r.price) : "—"}</span>
                    ) : (
                      <TableCellInput numeric prefix="$" value={r?.price ? String(r.price) : ""} placeholder="0.0000" disabled={!r} aria-label={`${name} rate`} onChange={(v) => r && setTerm(id, { price: num(v) })} />
                    )}
                  </td>
                  <td className="relative p-0">
                    <TableCellInput numeric value={r?.gallons ? String(r.gallons) : ""} placeholder="0" disabled={!r} aria-label={`${name} gallons`} onChange={(v) => r && setTerm(id, { gallons: num(v) })} />
                  </td>
                  <td className="relative p-0">
                    <TableCellInput numeric value={r?.opening ? String(r.opening) : ""} placeholder="0" disabled={!r} aria-label={`${name} opening delivered`} onChange={(v) => r && setTerm(id, { opening: num(v) })} />
                  </td>
                </>
              ) : (
                <td className="truncate px-3 text-sm text-muted-foreground">{id ? categoryOf(productOf(id).categoryId).name : ""}</td>
              )}
              {onRows && (
                <td className="relative p-0">
                  <TableRowRemove aria-label={`Remove ${name || "row"}`} onRemove={() => setRows(rows.filter((_, k) => k !== i))} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * THE TABLE'S NEW ROWS AFTER APPLY on row `i`: rows whose value was unticked
 * go, newly ticked values come in after row `i` (an empty row `i` is filled).
 * A table never ends with no rows; it keeps one empty row to pick from.
 */
function pickRows(rows: string[], i: number, next: string[]) {
  const added = next.filter((x) => !rows.includes(x));
  const out: string[] = [];
  rows.forEach((r, k) => {
    if (r ? next.includes(r) : k !== i) out.push(r);
    if (k === i) out.push(...added);
  });
  return out.length ? out : [""];
}

/** Where a contract applies, the rows of — ship-tos or assets. */
type PlaceRow = { id: string; name: string; sub: string; third?: string };
function PlacesTable({
  kind,
  rows,
  options,
  onRows,
  added,
}: {
  kind: "shiptos" | "assets";
  rows: string[];
  options: PlaceRow[];
  onRows?: (rows: string[]) => void;
  added: number | null;
}) {
  const of = (id: string) => options.find((o) => o.id === id) ?? null;
  const picked = rows.filter(Boolean);
  const what = kind === "shiptos" ? "ship-to" : "asset";
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col style={{ width: CELL.name }} />
        <col />
        {kind === "assets" && <col style={{ width: CELL.name }} />}
        {onRows && <col style={{ width: CELL.bin }} />}
      </colgroup>
      <thead>
        <tr className="border-b border-border bg-fp-table-header">
          <th className={TH}>{kind === "shiptos" ? "Ship-to" : "Asset"}</th>
          <th className={TH}>{kind === "shiptos" ? "Address" : "Equipment"}</th>
          {kind === "assets" && <th className={TH}>Ship-to</th>}
          {onRows && <th aria-hidden className="bg-fp-table-header" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((id, i) => {
          const o = id ? of(id) : null;
          return (
            <tr key={id || `blank-${i}`} className="group/row h-11 border-b border-border last:border-b-0">
              <td className="relative p-0">
                {onRows ? (
                  <SelectionTabsMultiSelect
                    autoFocus={added === i}
                    display={o?.name ?? ""}
                    values={picked.map((x) => of(x)?.name ?? x)}
                    options={options.map((x) => x.name)}
                    placeholder={`Select ${what}`}
                    unitLabel={what}
                    aria-label={`${kind === "shiptos" ? "Ship-to" : "Asset"} ${i + 1}`}
                    onChange={(names) => onRows(pickRows(rows, i, names.map((n) => options.find((p) => p.name === n)?.id).filter((x): x is string => !!x)))}
                  />
                ) : (
                  <span className="block truncate px-3 text-sm">{o?.name ?? id}</span>
                )}
              </td>
              <td className="truncate px-3 text-sm text-muted-foreground">{o?.sub ?? ""}</td>
              {kind === "assets" && <td className="truncate px-3 text-sm text-muted-foreground">{o?.third ?? ""}</td>}
              {onRows && (
                <td className="relative p-0">
                  <TableRowRemove aria-label={`Remove ${o?.name ?? "row"}`} onRemove={() => onRows(rows.filter((_, k) => k !== i))} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const placeOptions = (kind: "shiptos" | "assets", customerId: string): PlaceRow[] =>
  !customerId
    ? []
    : kind === "shiptos"
      ? shiptosOfCustomer(customerId).map((s) => ({ id: s.id, name: s.name, sub: s.address }))
      : assetsOfCustomer(customerId).map((a) => ({ id: a.id, name: a.id, sub: a.equipment, third: shiptoOf(a.shiptoId).name }));

/** Applies to, market and county — the ship-tos or assets themselves are a table under them. */
function ScopeFields({
  customerId,
  t,
  patch,
  locked,
}: {
  customerId: string;
  t: Pick<Terms, "appliesTo" | "market" | "county">;
  patch: (p: Partial<Terms>) => void;
  locked?: boolean;
}) {
  const counties = customerId ? countiesFor(customerId) : [];
  const say = () => locked && toast.message("Locked: contract has linked orders, deliveries or a pending update");
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-5" onPointerDownCapture={say}>
      <SheetField label="Applies to">
        {/* ALL THREE, ALWAYS (Lovable mock) — every customer can pick assets. */}
        <Choice<AppliesTo> value={t.appliesTo} labels={APPLIES_LABEL} onChange={(appliesTo) => patch({ appliesTo, shiptoIds: [], assetIds: [] })} label="Applies to" disabled={locked || !customerId} />
      </SheetField>
      <SheetField label="Market">
        <Combobox className="w-full" value={t.market || ALL_MARKETS} options={[ALL_MARKETS, ...MARKETS]} disabled={locked} onValueChange={(v) => patch({ market: v === ALL_MARKETS ? "" : v })} aria-label="Market" />
      </SheetField>
      <SheetField label="County">
        <Combobox className="w-full" value={t.county || ALL_COUNTIES} options={[ALL_COUNTIES, ...counties]} disabled={locked} onValueChange={(v) => patch({ county: v === ALL_COUNTIES ? "" : v })} aria-label="County" />
      </SheetField>
    </div>
  );
}

/** The ship-tos or assets section — a table with Add, or read-only when the scope is locked. */
function PlacesSection({ customerId, t, patch, locked, id }: { customerId: string; t: Terms; patch: (p: Partial<Terms>) => void; locked?: boolean; id: string }) {
  const kind = t.appliesTo === "assets" ? "assets" : "shiptos";
  const key = kind === "shiptos" ? "shiptoIds" : "assetIds";
  const [rows, setRows] = React.useState<string[]>(() => (t[key].length ? t[key] : [""]));
  const [added, setAdded] = React.useState<number | null>(null);
  React.useEffect(() => setRows(t[key].length ? t[key] : [""]), [t.appliesTo, customerId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (t.appliesTo === "customer") return null;
  const onRows = (next: string[]) => {
    setRows(next.length ? next : [""]);
    patch({ [key]: next.filter(Boolean) } as Partial<Terms>);
  };
  return (
    <SheetSection
      title={kind === "shiptos" ? "Ship-tos" : "Assets"}
      id={id}
      flush
      hanging={
        locked ? undefined : (
          <HangingAdd
            label={kind === "shiptos" ? "Add ship-tos" : "Add assets"}
            onClick={() => {
              setAdded(rows.length);
              setRows((r) => [...r, ""]);
            }}
          />
        )
      }
    >
      <PlacesTable kind={kind} rows={rows} options={placeOptions(kind, customerId)} onRows={locked ? undefined : onRows} added={added} />
    </SheetSection>
  );
}

/**
 * THE PRICE, IN ONE GRID THAT FLOWS (Yash, 2026-12-21 — no empty cells): how
 * it is set, the benchmark when it has one, the rate and gallons, then what
 * goes on top and the comparison. A field shown only for one basis takes its
 * place in the run instead of leaving a hole.
 */
function PriceFields({ t, patch, lead, tail }: { t: Terms; patch: (p: Partial<Terms>) => void; lead?: React.ReactNode; tail?: React.ReactNode }) {
  const isLinked = linked(t.basis);
  const adjust = isLinked ? ADJUST_LABEL[t.basis as "index" | "costplus"] : "";
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-5">
      {lead}
      <SheetField label="Price basis">
        <Choice value={t.basis} labels={BASIS_LABEL} onChange={(basis) => patch({ basis, benchmark: linked(basis) ? t.benchmark || BENCHMARKS[0] : "" })} label="Price basis" />
      </SheetField>
      {isLinked && (
        <>
          <SheetField label="Benchmark" required>
            <Choice value={t.benchmark || BENCHMARKS[0]} labels={Object.fromEntries(BENCHMARKS.map((b) => [b, b]))} onChange={(benchmark) => patch({ benchmark })} label="Benchmark" />
          </SheetField>
          <SheetField label="Reference date" required>
            <DayField value={t.refDate} label="Reference date" onChange={(d) => patch({ refDate: fromDate(d) })} />
          </SheetField>
          {!t.split && (
            <SheetField label="Recorded reference rate" required>
              <NumField value={t.refRate} unit="$/gal" label="Recorded reference rate" onChange={(refRate) => patch({ refRate })} />
            </SheetField>
          )}
          <SheetField label={adjust}>
            <NumField value={t.adjustment} unit="$/gal" label={adjust} onChange={(adjustment) => patch({ adjustment })} />
          </SheetField>
        </>
      )}
      {!t.split && (
        <>
          <SheetField label="Contract price" required>
            {isLinked ? (
              /* ITS OWN SUM — the reference rate plus the adjustment. */
              <NumField key={t.price} value={t.price} unit="$/gal" label="Contract price" onChange={() => {}} disabled />
            ) : (
              <NumField value={t.price} unit="$/gal" label="Contract price" onChange={(price) => patch({ price })} />
            )}
          </SheetField>
          <SheetField label="Contracted gallons" required>
            <NumField value={t.gallons} unit="gal" label="Contracted gallons" onChange={(gallons) => patch({ gallons })} />
          </SheetField>
          <SheetField label="Opening delivered">
            <NumField value={t.opening} unit="gal" label="Opening delivered" onChange={(opening) => patch({ opening })} />
          </SheetField>
        </>
      )}
      <SheetField label="Freight">
        <NumField value={t.freight} unit="$/gal" label="Freight" onChange={(freight) => patch({ freight })} />
      </SheetField>
      <SheetField label="Tax">
        <NumField value={t.tax} unit="%" label="Tax" onChange={(tax) => patch({ tax })} />
      </SheetField>
      {tail}
    </div>
  );
}

/** Price comparison — the contract price alone, or the higher / lower of it and OPIS Low plus a margin. Cells of the price grid. */
function ComparisonFields({ t, patch }: { t: Pick<ContractDraft, "comparison" | "compareMargin">; patch: (p: Partial<ContractDraft>) => void }) {
  return (
    <>
      <SheetField label="Price comparison">
        <Choice value={t.comparison} labels={COMPARISON_LABEL} onChange={(comparison) => patch({ comparison })} label="Price comparison" />
      </SheetField>
      {t.comparison !== "contract" && (
        <SheetField label="Comparison margin" required>
          <NumField value={t.compareMargin} unit="$/gal" label="Comparison margin" onChange={(compareMargin) => patch({ compareMargin })} />
        </SheetField>
      )}
    </>
  );
}

/** Monthly limit, rollover, overage and the alert. */
function LimitFields({ t, patch }: { t: Terms; patch: (p: Partial<Terms>) => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        <SheetField label="Monthly limit">
          <NumField value={t.monthlyLimit} unit="gal" label="Monthly limit" onChange={(monthlyLimit) => patch({ monthlyLimit, rollover: monthlyLimit ? t.rollover : false })} />
        </SheetField>
        <SheetField label="Alert at">
          <NumField value={t.alertAt} unit="% used" label="Alert at" onChange={(alertAt) => patch({ alertAt })} />
        </SheetField>
      </div>
      {/* ITS OWN ROW, UNDER THE LIMIT IT ROLLS (Yash, 2026-12-21 — it sat
          off the field's line beside it). */}
      <CheckRow label="Roll unused monthly gallons forward" checked={t.rollover} onChange={(rollover) => patch({ rollover })} disabled={!t.monthlyLimit} />
      <SheetField label="Overage">
        <RadioGroup value={t.overage} onValueChange={(v) => patch({ overage: v as Terms["overage"] })} className="grid grid-cols-2 gap-3">
          {(Object.keys(OVERAGE_LABEL) as Terms["overage"][]).map((k) => (
            <div key={k} className="flex items-center gap-2">
              <RadioGroupItem value={k} id={`ov-${k}`} />
              <Label htmlFor={`ov-${k}`} className="font-normal">
                {OVERAGE_LABEL[k]}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </SheetField>
      {t.overage === "set" && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Overage price" required>
            <NumField value={t.overagePrice} unit="$/gal" label="Overage price" onChange={(overagePrice) => patch({ overagePrice })} />
          </SheetField>
        </div>
      )}
    </div>
  );
}

const termsMissing = (t: Terms, idPrefix: string) =>
  pendingOf([
    linked(t.basis) && !t.split && !(t.refRate > 0) && { key: "ref", label: "Enter the reference rate", target: `${idPrefix}-price` },
    linked(t.basis) && !t.refDate && { key: "refd", label: "Pick the reference date", target: `${idPrefix}-price` },
    !linked(t.basis) && !t.split && !(t.price > 0) && { key: "price", label: "Enter a price", target: `${idPrefix}-price` },
    !t.split && !(t.gallons > 0) && { key: "gallons", label: "Enter gallons", target: `${idPrefix}-price` },
    !t.split && t.opening > t.gallons && { key: "open", label: "Opening delivered within the gallons", target: `${idPrefix}-price` },
    t.split && t.productTerms.some((p) => !(p.price > 0) || !(p.gallons > 0)) && { key: "rates", label: "Enter a rate and gallons for each product", target: `${idPrefix}-products` },
    t.split && t.productTerms.some((p) => (p.opening ?? 0) > p.gallons) && { key: "open", label: "Opening delivered within each product's gallons", target: `${idPrefix}-products` },
    t.overage === "set" && !(t.overagePrice > 0) && { key: "ovp", label: "Enter an overage price", target: `${idPrefix}-limits` },
    t.appliesTo === "shiptos" && !t.shiptoIds.length && { key: "sts", label: "Select ship-tos", target: `${idPrefix}-places` },
    t.appliesTo === "assets" && !t.assetIds.length && { key: "assets", label: "Select assets", target: `${idPrefix}-places` },
  ]);

// ------------------------------------------- create, renew, add volume --

type Draft = Omit<ContractDraft, "start" | "end"> & { start: number | null; end: number | null };

function draftFrom(kind: ContractKind, from: Contract | null): Draft {
  const today = new Date(NOW).setHours(0, 0, 0, 0);
  if (!from)
    return {
      customerId: "", productIds: [], kind, followsId: null, price: 0, gallons: 0, start: null, end: null, overage: "block", overagePrice: 0, alertAt: 80, monthlyLimit: 0, rollover: false,
      freight: 0, tax: 0, basis: "fixed", benchmark: "", refRate: 0, refDate: null, adjustment: 0, opening: 0, compareMargin: 0, split: false, productTerms: [], appliesTo: "customer", shiptoIds: [], assetIds: [], market: "", county: "",
      determination: "agreed", comparison: "contract", payment: { type: "prepaid", down: 0, installments: 1, firstDue: null }, commitment: { at: null, contact: "", recorded: false }, owner: "Pricing team", notes: "",
    };
  const len = from.end - from.start;
  /* A RENEWAL STARTS THE DAY AFTER; ADDED VOLUME RUNS THE SAME DATES and
     waits in line behind the contract it adds to. */
  const start = kind === "renewal" ? new Date(from.end + 1).setHours(0, 0, 0, 0) : Math.max(from.start, today);
  const {
    id: _i, code: _c, version: _v, createdAt: _ca, createdBy: _cb, terminatedAt: _t, updates: _u, payments: _p, documents: _d, audit: _a, ...rest
  } = from;
  return {
    ...rest,
    kind,
    followsId: from.id,
    start,
    end: kind === "renewal" ? start + len : from.end,
    gallons: kind === "renewal" ? from.gallons : 0,
    opening: 0,
    productTerms: from.productTerms.map((p) => ({ ...p, gallons: kind === "renewal" ? p.gallons : 0, opening: 0 })),
    commitment: { at: null, contact: from.commitment.contact, recorded: false },
    notes: "",
  };
}

/**
 * ORDER OF USE (Yash, 2026-12-21) — when the customer has other contracts
 * for the same products, the form shows the line they sit in and where this
 * one lands: one contract at a time, the first used until its gallons run
 * out, then the next, ranked by the contract priority setting.
 */
function OrderOfUse({ d }: { d: Draft }) {
  const s = useContracts();
  if (!d.customerId || !d.productIds.length) return null;
  const peers = s.contracts.filter((c) => {
    const st = s.usage.get(c.id)!.status;
    return c.customerId === d.customerId && st !== "expired" && st !== "terminated" && st !== "exhausted" && c.productIds.some((p) => d.productIds.includes(p));
  });
  if (!peers.length) return null;
  const draft = { ...d, id: "draft", code: "This contract", start: d.start ?? NOW, end: d.end ?? Infinity, createdAt: Infinity } as unknown as Contract;
  const avail = (c: Contract) => (c.id === "draft" ? d.gallons : (s.usage.get(c.id)?.available ?? 0));
  const ranked = lineOrder([...peers, draft], s.priority, avail);
  return (
    <SheetSection title="Order of use" id="cf-order" flush>
      <SheetSectionInset className="border-b border-border">
        <dl className="flex flex-col">
          <RailRow variant="line" label="Contract priority" value={PRIORITY_LABEL[s.priority]} />
        </dl>
      </SheetSectionInset>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col style={{ width: CELL.check }} />
          <col style={{ width: CELL.pick }} />
          <col />
          <col style={{ width: CELL.name + 20 }} />
          <col style={{ width: CELL.number + 20 }} />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>#</th>
            <th className={TH}>Contract</th>
            <th className={TH}>Products</th>
            <th className={TH}>Valid</th>
            <th className={TH}>Available</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((c, i) => {
            const me = c.id === "draft";
            return (
              <tr key={c.id} className={cn("h-11 border-b border-border last:border-b-0 text-sm", me && "bg-fp-banner-accent-info/10")}>
                <td className="px-3 tabular-nums">{i + 1}</td>
                <td className="truncate px-3">{me ? <Pill>This contract</Pill> : c.code}</td>
                <td className="truncate px-3 text-muted-foreground">{c.productIds.map((p) => productOf(p).name).join(", ")}</td>
                <td className="truncate px-3 tabular-nums text-muted-foreground">{me && (!d.start || !d.end) ? "—" : `${fmtDay(c.start)} – ${fmtDay(c.end)}`}</td>
                <td className="px-3 tabular-nums">{`${gal(avail(c))} gal`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </SheetSection>
  );
}

export function ContractFormSheet({ kind, fromId, level, onClose, onCreated }: { kind: ContractKind; fromId: string | null; level: 1 | 2; onClose: () => void; onCreated: (id: string) => void }) {
  const from = fromId ? contractById(fromId) : null;
  const [d, setD] = React.useState(() => draftFrom(kind, from));
  const patch = (p: Partial<Draft>) => setD((x) => normTerms({ ...x, ...p } as Terms & Draft));
  const [rows, setRows] = React.useState<string[]>(() => (d.productIds.length ? d.productIds : [""]));
  const [added, setAdded] = React.useState<number | null>(null);
  /* ADDITIONAL VOLUME KEEPS THE LINE (Yash, 2026-12-21, assumed until the PM
     confirms) — same customer, products and reach as the contract it adds
     to, so it takes over when that one runs out. */
  const sameLine = kind === "volume";
  const onRows = (next: string[]) => {
    setRows(next.length ? next : [""]);
    const productIds = next.filter(Boolean);
    patch(productIds.length < 2 ? { productIds, split: false, productTerms: [] } : { productIds });
  };
  const title = kind === "renewal" ? "Renew contract" : kind === "volume" ? "Add volume" : "Create contract";
  const t = { ...d, start: d.start ?? 0, end: d.end ?? 0 } as Terms;
  const missing = pendingOf([
    !d.customerId && { key: "customer", label: "Select a customer", target: "cf-who" },
    !d.productIds.length && { key: "products", label: "Select products", target: "cf-products" },
    ...termsMissing(t, "cf"),
    d.comparison !== "contract" && !(d.compareMargin > 0) && { key: "cmp", label: "Enter the comparison margin", target: "cf-price" },
    !d.start && { key: "start", label: "Pick a start date", target: "cf-dates" },
    !d.end && { key: "end", label: "Pick an end date", target: "cf-dates" },
    d.start && d.end && d.end < d.start && { key: "dates", label: "End after the start", target: "cf-dates" },
    d.payment.type === "budget" && !d.payment.firstDue && { key: "due", label: "Pick the first payment date", target: "cf-pay" },
  ]);
  const est = d.gallons > 0 ? estimateOf({ ...t } as Contract) : 0;
  const isLinked = linked(d.basis);
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      fit={{ tables: [d.split ? [CELL.name, ...(isLinked ? [CELL.number + 20] : []), CELL.number + 20, CELL.number + 10, CELL.number + 50, CELL.bin] : [CELL.name, CELL.name, CELL.bin], [CELL.check, CELL.pick, CELL.name, CELL.name + 20, CELL.number + 20]] }}
      createTitle={title}
      editTitle=""
      createAction={title}
      showCancel={false}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{from ? `${from.code} · ${customerOf(from.customerId).name}` : "Contracts"}</span>}
      footerAside={<span className="text-sm tabular-nums text-muted-foreground">{d.gallons > 0 ? `${plural(d.split ? d.productTerms.length : 1, "rate")} · ${gal(d.gallons)} gal · ${money2(est)}` : ""}</span>}
      onSubmit={() => {
        if (missing.length) return;
        const c = createContract({ ...d, start: d.start!, end: d.end! });
        toast.success(`${c.code} created`);
        onCreated(c.id);
      }}
    >
      <SheetSection title="Customer" id="cf-who">
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <SheetField label="Customer" required>
              <Combobox
                className="w-full"
                value={d.customerId ? customerOf(d.customerId).name : ""}
                options={CUSTOMERS.map((c) => c.name)}
                placeholder="Select customer"
                disabled={!!from}
                onValueChange={(name) => patch({ customerId: CUSTOMERS.find((c) => c.name === name)?.id ?? "", appliesTo: "customer", shiptoIds: [], assetIds: [], county: "" })}
                aria-label="Customer"
              />
            </SheetField>
            <SheetField label="Contract owner">
              <Input value={d.owner} onChange={(e) => patch({ owner: e.target.value })} aria-label="Contract owner" />
            </SheetField>
          </div>
          <ScopeFields customerId={d.customerId} t={d} patch={patch} locked={sameLine} />
        </div>
      </SheetSection>
      <PlacesSection customerId={d.customerId} t={t} patch={patch} locked={sameLine} id="cf-places" />
      <SheetSection
        title="Fuel products"
        id="cf-products"
        flush
        hanging={
          sameLine ? undefined : (
            <HangingAdd
              label="Add products"
              onClick={() => {
                setAdded(rows.length);
                setRows((r) => [...r, ""]);
              }}
            />
          )
        }
      >
        <SheetSectionInset className="border-b border-border">
          <CheckRow
            label="Product-specific rates and allocations"
            checked={d.split}
            onChange={(split) =>
              patch(
                split
                  ? { split, productTerms: d.productIds.map((p) => ({ productId: p, price: d.price, base: d.refRate, gallons: Math.round(d.gallons / Math.max(1, d.productIds.length)), opening: 0 })) }
                  : { split, productTerms: [] }
              )
            }
            disabled={d.productIds.length < 2}
          />
        </SheetSectionInset>
        <ProductsTable rows={rows} onRows={sameLine ? undefined : onRows} t={t} patch={patch} added={added} />
      </SheetSection>
      <OrderOfUse d={d} />
      <SheetSection title="Price" id="cf-price">
        <PriceFields
          t={t}
          patch={patch}
          lead={
            <SheetField label="Price determination">
              <Choice value={d.determination} labels={DETERMINATION_LABEL} onChange={(determination) => patch({ determination })} label="Price determination" />
            </SheetField>
          }
          tail={<ComparisonFields t={d} patch={patch} />}
        />
      </SheetSection>
      <SheetSection title="Dates" id="cf-dates">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Valid from" required>
            <DayField value={d.start} label="Valid from" onChange={(v) => patch({ start: fromDate(v) })} />
          </SheetField>
          <SheetField label="Valid through" required>
            <DayField value={d.end} label="Valid through" min={d.start} onChange={(v) => patch({ end: fromDate(v, true) })} />
          </SheetField>
        </div>
      </SheetSection>
      <SheetSection title="Customer commitment" id="cf-commit">
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <SheetField label="Commitment date">
              <DayField value={d.commitment.at} label="Commitment date" onChange={(v) => patch({ commitment: { ...d.commitment, at: fromDate(v) } })} />
            </SheetField>
            <SheetField label="Customer commitment contact">
              <Input value={d.commitment.contact} placeholder="Enter name" onChange={(e) => patch({ commitment: { ...d.commitment, contact: e.target.value } })} aria-label="Customer commitment contact" />
            </SheetField>
          </div>
          <CheckRow label="Record customer commitment" checked={d.commitment.recorded} onChange={(recorded) => patch({ commitment: { ...d.commitment, recorded } })} />
        </div>
      </SheetSection>
      <SheetSection title="Payment" id="cf-pay">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Payment type">
            <Choice value={d.payment.type} labels={PAYMENT_LABEL} onChange={(type) => patch({ payment: { ...d.payment, type } })} label="Payment type" />
          </SheetField>
          {d.payment.type === "budget" ? (
            <>
              <SheetField label="Down-payment">
                <NumField value={d.payment.down} unit="$" label="Down-payment" onChange={(down) => patch({ payment: { ...d.payment, down } })} />
              </SheetField>
              <SheetField label="Installments">
                <NumField value={d.payment.installments} unit="payments" label="Installments" onChange={(installments) => patch({ payment: { ...d.payment, installments: Math.max(1, Math.round(installments)) } })} />
              </SheetField>
              <SheetField label="First payment due" required>
                <DayField value={d.payment.firstDue} label="First payment due" onChange={(v) => patch({ payment: { ...d.payment, firstDue: fromDate(v) } })} />
              </SheetField>
            </>
          ) : null}
        </div>
      </SheetSection>
      <SheetSection title="Gallon limits" id="cf-limits">
        <LimitFields t={t} patch={patch} />
      </SheetSection>
      <SheetSection title="Notes" id="cf-notes">
        <Textarea rows={3} value={d.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="Enter notes" aria-label="Notes" />
      </SheetSection>
    </RecordSheet>
  );
}

// ---------------------------------------------------------- propose update --

const TERM_KEYS: (keyof Terms)[] = [
  "price", "gallons", "end", "overage", "overagePrice", "alertAt", "monthlyLimit", "rollover", "freight", "tax", "basis", "benchmark", "refRate", "refDate", "adjustment", "opening", "compareMargin", "split", "productTerms", "appliesTo", "shiptoIds", "assetIds", "market", "county",
];

export function UpdateSheet({ id, split, level, onClose }: { id: string; split?: boolean; level: 1 | 2; onClose: () => void }) {
  const s = useContracts();
  const c = contractById(id)!;
  const locked = scopeLocked(c);
  const [type, setType] = React.useState<"amend" | "terminate">("amend");
  const [effective, setEffective] = React.useState<number>(new Date(NOW + DAY).setHours(0, 0, 0, 0));
  const [reason, setReason] = React.useState("");
  const [t, setT] = React.useState<Terms>(() => {
    const base = Object.fromEntries(TERM_KEYS.map((k) => [k, c[k]])) as unknown as Terms;
    base.start = c.start;
    return split && !c.split ? normTerms({ ...base, split: true, productTerms: c.productIds.map((p) => ({ productId: p, price: c.price, base: c.refRate, gallons: Math.round(c.gallons / c.productIds.length), opening: 0 })) }) : base;
  });
  const patch = (p: Partial<Terms>) => setT((x) => normTerms({ ...x, ...p }));
  const changed = changedTerms(c, Object.fromEntries(TERM_KEYS.map((k) => [k, t[k]])) as Partial<Terms>);
  const delivered = s.usage.get(c.id)!.delivered;
  const missing = pendingOf([
    s.process.requireReason && !reason.trim() && { key: "reason", label: "Enter a reason", target: "up-what" },
    type === "amend" && !changed.length && { key: "terms", label: "Change a term", target: "up-price" },
    type === "amend" && t.gallons < delivered && { key: "gallons", label: `Gallons at least ${gal(delivered)}`, target: "up-price" },
    ...(type === "amend" ? termsMissing(t, "up") : []),
  ]);
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="form"
      createTitle="Propose update"
      editTitle=""
      createAction="Propose update"
      showCancel={false}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name} · version ${c.version}`}</span>}
      footerAside={<span className="text-sm text-muted-foreground">{type === "amend" && changed.length ? plural(changed.length, "change") : ""}</span>}
      onSubmit={() => {
        if (missing.length) return;
        proposeUpdate(c.id, { type, effective, reason: reason.trim(), terms: type === "amend" ? Object.fromEntries(changed.map((k) => [k, t[k]])) : {} });
        toast.success(`Update proposed for ${c.code}`);
        onClose();
      }}
    >
      <SheetSection title="Update" id="up-what">
        <div className="flex flex-col gap-5">
          <SheetField label="Type">
            <RadioGroup value={type} onValueChange={(v) => setType(v as typeof type)} className="flex gap-6">
              {(
                [
                  ["amend", "Amend terms"],
                  ["terminate", "Terminate"],
                ] as const
              ).map(([k, l]) => (
                <div key={k} className="flex items-center gap-2">
                  <RadioGroupItem value={k} id={`up-${k}`} />
                  <Label htmlFor={`up-${k}`} className="font-normal">
                    {l}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </SheetField>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <SheetField label="Effective" required>
              <DayField value={effective} label="Effective" min={NOW} onChange={(v) => setEffective(fromDate(v)!)} />
            </SheetField>
          </div>
          <SheetField label="Reason" required={s.process.requireReason}>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Enter reason" aria-label="Reason" />
          </SheetField>
        </div>
      </SheetSection>
      {type === "amend" && (
        <>
          <SheetSection title="Where it applies" id="up-who">
            <ScopeFields customerId={c.customerId} t={t} patch={patch} locked={locked} />
          </SheetSection>
          <PlacesSection customerId={c.customerId} t={t} patch={patch} locked={locked} id="up-places" />
          <SheetSection title="Price" id="up-price">
            <PriceFields t={t} patch={patch} />
          </SheetSection>
          {t.split && (
            <SheetSection title="Product rates" id="up-products" flush>
              <ProductsTable rows={c.productIds} t={t} patch={patch} added={null} />
            </SheetSection>
          )}
          <SheetSection title="Dates and limits" id="up-limits">
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-x-6 gap-y-5">
                <SheetField label="Valid through">
                  <DayField value={t.end} label="Valid through" min={c.start} onChange={(v) => patch({ end: fromDate(v, true)! })} />
                </SheetField>
              </div>
              <LimitFields t={t} patch={patch} />
            </div>
          </SheetSection>
          {changed.length > 0 && (
            <SheetSection title="Changes" id="up-changes">
              <ul className="flex flex-col gap-1.5 text-sm">
                {changed.map((k) => (
                  <li key={k}>{termChange(k, c[k], t[k])}</li>
                ))}
              </ul>
            </SheetSection>
          )}
        </>
      )}
    </RecordSheet>
  );
}

// ---------------------------------------------------------------- orders --

export function OrderSheet({ id, simulate, level, onClose }: { id: string; simulate?: boolean; level: 1 | 2; onClose: () => void }) {
  const s = useContracts();
  const c = contractById(id)!;
  const sts = c.appliesTo === "shiptos" ? c.shiptoIds.map(shiptoOf) : c.appliesTo === "assets" ? [...new Set(c.assetIds.map((a) => assetOf(a)?.shiptoId).filter(Boolean) as string[])].map(shiptoOf) : shiptosOfCustomer(c.customerId);
  const [o, setO] = React.useState<OrderDraft>(() => ({
    customerId: c.customerId,
    shiptoId: sts[0]?.id ?? "",
    assetId: c.appliesTo === "assets" ? (c.assetIds[0] ?? null) : null,
    productId: c.productIds[0],
    at: new Date(Math.max(NOW + DAY, c.start)).setHours(9, 0, 0, 0),
    gallons: 0,
    fulfillment: "own",
    window: WINDOWS[0],
  }));
  const patch = (p: Partial<OrderDraft>) => setO((x) => ({ ...x, ...p }));
  const p = React.useMemo(() => previewOrder(o), [o, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const lead = p.linked[0] ?? null;
  const lu = lead ? s.usage.get(lead.id)! : null;
  const onLead = p.entries.filter((e) => lead && e.contractId === lead.id && e.kind !== "overage").reduce((n, e) => n + e.gallons, 0);
  const over = p.blocked ? o.gallons - p.blocked.available : p.entries.filter((e) => e.kind === "overage").reduce((n, e) => n + e.gallons, 0);
  const result = !o.gallons
    ? "—"
    : p.blocked
      ? `Blocked · ${BLOCK_LABEL[p.blocked.reason]}`
      : p.entries.map((e) => (e.kind === "overage" ? `${gal(e.gallons)} gal overage at ${money4(e.price)}` : `${gal(e.gallons)} gal on ${contractById(e.contractId)?.code}`)).join(" · ") || "No contract covers this order";
  const missing = pendingOf([
    !o.shiptoId && { key: "st", label: "Select a ship-to", target: "or-what" },
    !(o.gallons > 0) && { key: "gal", label: "Enter gallons", target: "or-what" },
  ]);
  const assets = c.appliesTo === "assets" ? c.assetIds.map((a) => assetOf(a)!).filter(Boolean) : [];
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="form"
      createTitle={simulate ? "Simulate order" : "Create order"}
      editTitle=""
      createAction="Create order"
      showCancel={false}
      noFooter={simulate}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      onSubmit={() => {
        if (missing.length) return;
        const r = createOrder(o);
        if (r.blocked) toast.message(`Order ${r.line.orderId} created · blocked: ${BLOCK_LABEL[r.blocked.reason].toLowerCase()}`);
        else toast.success(`Order ${r.line.orderId} created · ${gal(o.gallons)} gal reserved`);
        onClose();
      }}
    >
      <SheetSection title="Delivery" id="or-what">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Ship-to" required>
            <Combobox
              className="w-full"
              value={o.shiptoId ? shiptoOf(o.shiptoId).name : ""}
              options={sts.map((x) => x.name)}
              placeholder="Select ship-to"
              onValueChange={(n) => patch({ shiptoId: sts.find((x) => x.name === n)?.id ?? "" })}
              aria-label="Ship-to"
            />
          </SheetField>
          {assets.length ? (
            <SheetField label="Asset" required>
              <Combobox
                className="w-full"
                value={o.assetId ?? ""}
                options={assets.map((a) => a.id)}
                onValueChange={(v) => patch({ assetId: v, shiptoId: assetOf(v)?.shiptoId ?? o.shiptoId })}
                aria-label="Asset"
              />
            </SheetField>
          ) : (
            <SheetField label="Fuel product" required>
              <Combobox className="w-full" value={productOf(o.productId).name} options={c.productIds.map((x) => productOf(x).name)} onValueChange={(n) => patch({ productId: PRODUCTS.find((x) => x.name === n)?.id ?? o.productId })} aria-label="Fuel product" />
            </SheetField>
          )}
          {assets.length > 0 && (
            <SheetField label="Fuel product" required>
              <Combobox className="w-full" value={productOf(o.productId).name} options={c.productIds.map((x) => productOf(x).name)} onValueChange={(n) => patch({ productId: PRODUCTS.find((x) => x.name === n)?.id ?? o.productId })} aria-label="Fuel product" />
            </SheetField>
          )}
          <SheetField label="Gallons" required>
            <NumField value={o.gallons} unit="gal" label="Gallons" onChange={(gallons) => patch({ gallons })} />
          </SheetField>
          <SheetField label="Delivery date" required>
            <DayField value={o.at} label="Delivery date" min={NOW} onChange={(v) => patch({ at: new Date(v).setHours(9, 0, 0, 0) })} />
          </SheetField>
          <SheetField label="Delivery window" required>
            <Combobox className="w-full" value={o.window} options={WINDOWS} onValueChange={(window) => patch({ window })} aria-label="Delivery window" />
          </SheetField>
          <SheetField label="Fulfillment" required>
            <Choice<Fulfillment> value={o.fulfillment} labels={FULFILLMENT_LABEL} onChange={(fulfillment) => patch({ fulfillment })} label="Fulfillment" />
          </SheetField>
        </div>
      </SheetSection>
      <SheetSection title={`Linked contracts (${p.linked.length})`} id="or-linked">
        <dl className="flex flex-col">
          {p.linked.map((x) => (
            <RailRow key={x.id} variant="line" label={x.code} value={`${gal(s.usage.get(x.id)?.available ?? 0)} gal available · ${money4(x.price)}/gal`} />
          ))}
          <RailRow variant="line" label="Selection rule" value={p.rule ? p.rule.name : `Default · ${PRIORITY_LABEL[s.priority]}`} />
        </dl>
      </SheetSection>
      <SheetSection title="Allocation" id="or-alloc">
        <dl className="flex flex-col">
          <RailRow variant="line" label="Delivered" value={lu ? `${gal(lu.delivered)} gal` : "—"} />
          <RailRow variant="line" label="Reserved" value={lu ? `${gal(lu.reserved)} gal` : "—"} />
          <RailRow variant="line" label="Available before" value={lu ? `${gal(lu.available)} gal` : "—"} />
          <RailRow variant="line" label={`This order (${FULFILLMENT_LABEL[o.fulfillment].toLowerCase()})`} value={`${gal(o.gallons)} gal`} />
          <RailRow variant="line" label="Available after" value={lu ? `${gal(Math.max(0, lu.available - onLead))} gal` : "—"} />
          <RailRow variant="line" label="Over allocation" value={`${gal(Math.max(0, over))} gal`} />
          <RailRow variant="total" label="Result" value={result} />
        </dl>
      </SheetSection>
    </RecordSheet>
  );
}

/** A rate for an order on a deferred-price contract — it then reserves its gallons. */
export function RateSheet({ lineId, level, onClose }: { lineId: string; level: 1 | 2; onClose: () => void }) {
  const s = useContracts();
  const b = s.blocked.find((x) => x.line.id === lineId);
  const c = b ? contractById(b.contractId) : null;
  const [price, setPrice] = React.useState(c?.price ?? 0);
  if (!b || !c) return null;
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="compact"
      createTitle="Propose rate"
      editTitle=""
      createAction="Propose rate"
      showCancel={false}
      pending={pendingOf([!(price > 0) && { key: "p", label: "Enter a rate", target: "rate" }])}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`Order ${b.line.orderId} · ${c.code}`}</span>}
      onSubmit={() => {
        if (!(price > 0)) return;
        proposeRate(lineId, price);
        toast.success(`Rate proposed for order ${b.line.orderId}`);
        onClose();
      }}
    >
      <SheetSection title="Order" id="rate-order">
        <dl className="flex flex-col">
          <RailRow variant="line" label="Customer" value={customerOf(b.line.customerId).name} />
          <RailRow variant="line" label="Ship-to" value={shiptoOf(b.line.shiptoId).name} />
          <RailRow variant="line" label="Product" value={productOf(b.line.productId).name} />
          <RailRow variant="line" label="Quantity" value={`${gal(b.line.gallons)} gal`} />
          <RailRow variant="line" label="Delivery" value={fmtDay(b.line.at)} />
          <RailRow variant="line" label="Price basis" value={c.benchmark ? `${BASIS_LABEL[c.basis]} · ${c.benchmark}` : BASIS_LABEL[c.basis]} />
        </dl>
      </SheetSection>
      <SheetSection title="Rate" id="rate">
        <SheetField label="Rate" required>
          <NumField value={price} unit="$/gal" label="Rate" onChange={setPrice} />
        </SheetField>
      </SheetSection>
    </RecordSheet>
  );
}

export function PaymentSheet({ id, level, onClose }: { id: string; level: 1 | 2; onClose: () => void }) {
  const c = contractById(id)!;
  const [at, setAt] = React.useState<number>(new Date(NOW).setHours(0, 0, 0, 0));
  const [amount, setAmount] = React.useState(0);
  const [reference, setReference] = React.useState("");
  const missing = pendingOf([!(amount > 0) && { key: "a", label: "Enter an amount", target: "pay" }, !reference.trim() && { key: "r", label: "Enter a reference", target: "pay" }]);
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="compact"
      createTitle="Record payment"
      editTitle=""
      createAction="Record payment"
      showCancel={false}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      onSubmit={() => {
        if (missing.length) return;
        recordPayment(c.id, { at, amount, reference: reference.trim() });
        toast.success(`Payment recorded on ${c.code}`);
        onClose();
      }}
    >
      <SheetSection title="Payment" id="pay">
        <div className="flex flex-col gap-5">
          <SheetField label="Payment date" required>
            <DayField value={at} label="Date" onChange={(v) => setAt(fromDate(v)!)} />
          </SheetField>
          <SheetField label="Amount" required>
            <NumField value={amount} unit="$" label="Amount" onChange={setAmount} />
          </SheetField>
          <SheetField label="Reference" required>
            <Input value={reference} placeholder="Enter reference" onChange={(e) => setReference(e.target.value)} aria-label="Reference" />
          </SheetField>
        </div>
      </SheetSection>
    </RecordSheet>
  );
}

export function DocumentSheet({ id, level, onClose }: { id: string; level: 1 | 2; onClose: () => void }) {
  const c = contractById(id)!;
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState<(typeof DOC_KINDS)[number]>(c.documents.some((d) => d.kind === "Signed contract") ? "Amendment" : "Signed contract");
  const missing = pendingOf([!name && { key: "f", label: "Choose a file", target: "doc" }]);
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="compact"
      createTitle="Add document"
      editTitle=""
      createAction="Add document"
      showCancel={false}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      onSubmit={() => {
        if (missing.length) return;
        addDocument(c.id, { name, kind });
        toast.success(`${name} added to ${c.code}`);
        onClose();
      }}
    >
      <SheetSection title="Document" id="doc">
        <div className="flex flex-col gap-5">
          <SheetField label="Type" required>
            <Choice value={kind} labels={Object.fromEntries(DOC_KINDS.map((k) => [k, k])) as Record<(typeof DOC_KINDS)[number], string>} onChange={setKind} label="Type" />
          </SheetField>
          <SheetField label="File" required>
            <Input type="file" accept=".pdf,.doc,.docx,.png,.jpg" aria-label="File" onChange={(e) => setName(e.target.files?.[0]?.name ?? "")} />
          </SheetField>
        </div>
      </SheetSection>
    </RecordSheet>
  );
}

export function AckSheet({ id, level, onClose }: { id: string; level: 1 | 2; onClose: () => void }) {
  const c = contractById(id)!;
  const [contact, setContact] = React.useState(c.commitment.contact || customerOf(c.customerId).salesperson.name);
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="compact"
      createTitle="Record acknowledgement"
      editTitle=""
      createAction="Record acknowledgement"
      showCancel={false}
      pending={pendingOf([!contact.trim() && { key: "c", label: "Enter the customer contact", target: "ack" }])}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      onSubmit={() => {
        if (!contact.trim()) return;
        acknowledgeUpdate(c.id, contact.trim());
        toast.success("Customer acknowledgement recorded");
        onClose();
      }}
    >
      <SheetSection title="Acknowledgement" id="ack">
        <SheetField label="Customer contact" required>
          <Input value={contact} onChange={(e) => setContact(e.target.value)} aria-label="Customer contact" />
        </SheetField>
      </SheetSection>
    </RecordSheet>
  );
}

export { KIND_LABEL };

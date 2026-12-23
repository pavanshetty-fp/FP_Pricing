import * as React from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { CalendarIcon, Info as InfoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DATE_LABEL_FMT, DatePanel, DatePopover } from "@/components/ui/date-picker";
import { Pill } from "@/components/ui/pill";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { CELL, RecordSheet } from "../RecordSheet";
import { RailRow } from "../SheetCards";
import { DAY, ENTITIES, NOW, cleanMargin, plural } from "./changeLog";
import { CountList } from "./CountList";
import { rateSpan, useFreight } from "./freight";
import { CUSTOMERS, PRODUCTS, customerOf, productOf, shiptoOf, shiptosOfCustomer, stateOf } from "./seed";
import { COUNTIES } from "./taxes";
import {
  APPLIES_LABEL,
  BASIS_LABEL,
  BENCHMARKS,
  BLOCK_LABEL,
  COMPARISONS,
  ARTIFACT_KINDS,
  ARTIFACT_KIND_LABEL,
  contractMargin,
  customArtifact,
  DOC_KINDS,
  FULFILLMENT_LABEL,
  KIND_LABEL,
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
  previewOrder,
  previewRelease,
  releaseOrder,
  reachOf,
  proposeUpdate,
  recordPayment,
  scopeLocked,
  termChange,
  useContracts,
  comparisonLabel,
  type AppliesTo,
  type ArtifactKind,
  type PriceArtifact,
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
  update, an order (or its what-if), a
  payment, a document and a customer acknowledgement.
*/

export type Opened =
  | { sheet: "contract"; id: string; tab?: string; picked?: string[] }
  | { sheet: "form"; kind: ContractKind; fromId: string | null }
  | { sheet: "update"; id: string; split?: boolean }
  | { sheet: "order"; id: string; simulate?: boolean }
  | { sheet: "payment"; id: string }
  | { sheet: "document"; id: string }
  | { sheet: "ack"; id: string }
  /** A blocked order, by its line. */
  | { sheet: "release"; id: string };

export const money4 = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(4)}`;
export const money2 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const gal = (n: number) => n.toLocaleString();
type Pending = { key: string; label: string; target: string };
const pendingOf = (xs: (Pending | false | null | undefined | "" | 0)[]) => xs.filter(Boolean) as Pending[];

// -------------------------------------------------------------- fields --

export function NumField({ value, unit, label, onChange, invalid, disabled, id }: { value: number; unit: string; label: string; onChange: (v: number) => void; invalid?: boolean; disabled?: boolean; id?: string }) {
  const [t, setT] = React.useState(value ? String(value) : "");
  return (
    <InputGroup>
      <InputGroupInput
        id={id}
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
export function DayField({ value, onChange, min, max, label }: { value: number | null; onChange: (d: Date) => void; min?: number | null; max?: number | null; label: string }) {
  return (
    <DatePopover>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={label} className={cn("w-full justify-start font-normal", value === null && "text-muted-foreground")}>
          <CalendarIcon />
          {value === null ? "Select date" : DATE_LABEL_FMT.format(value)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <DatePanel calendarOnly selected={toDate(value) ?? undefined} onSelect={(d) => d && onChange(d)} disabled={[...(min ? [{ before: new Date(min) }] : []), ...(max ? [{ after: new Date(max) }] : [])]} />
      </PopoverContent>
    </DatePopover>
  );
}

/* ------------------------------------------------------------ the terms --

  SPLIT TERMS SET THE CONTRACT'S TOTALS — gallons and opening gallons add
  up, the contract price is their weighted average.
*/
export function normTerms<T extends Terms>(t: T): T {
  if (!t.split) return t;
  const g = t.productTerms.reduce((n, p) => n + p.gallons, 0);
  const v = t.productTerms.reduce((n, p) => n + p.gallons * p.price, 0);
  return { ...t, gallons: g, opening: t.productTerms.reduce((n, p) => n + (p.opening ?? 0), 0), price: g ? Math.round((v / g) * 10000) / 10000 : 0 };
}
/** A product's own terms — new ones start from the shared terms. */
const termOf = (rows: ProductTerm[], productId: string, t: Terms, n = 1): ProductTerm =>
  rows.find((r) => r.productId === productId) ?? { productId, price: t.price, gallons: Math.round(t.gallons / n), opening: 0, adjustment: t.adjustment, artifacts: t.artifacts };

/**
 * SHIP-TOS OR ASSETS, ONE DROPDOWN (Yash, 2026-12-22) — not a table, which grows
 * with every pick. A ship-to always shows its address under its name; an asset
 * its ship-to, then its equipment and capacity.
 */
function PlacesField({ customerId, t, patch, locked }: { customerId: string; t: Pick<Terms, "appliesTo" | "shiptoIds" | "assetIds">; patch: (p: Partial<Terms>) => void; locked?: boolean }) {
  const assets = t.appliesTo === "assets";
  const about = React.useMemo<Record<string, { label: string; lines: string[] }>>(
    () =>
      Object.fromEntries(
        assets
          ? assetsOfCustomer(customerId).map((a) => [a.id, { label: a.id, lines: [shiptoOf(a.shiptoId).name, a.equipment] }])
          : shiptosOfCustomer(customerId).map((s) => [s.id, { label: s.name, lines: [s.address] }])
      ),
    [assets, customerId]
  );
  return (
    <SheetField label={assets ? "Assets" : "Ship-tos"} required>
      <FieldBox disabled={locked}>
        <SelectionTabsMultiSelect
          values={assets ? t.assetIds : t.shiptoIds}
          options={Object.keys(about)}
          about={about}
          placeholder={assets ? "Select assets" : "Select ship-tos"}
          unitLabel={assets ? "asset" : "ship-to"}
          fill
          disabled={locked}
          aria-label={assets ? "Assets" : "Ship-tos"}
          onChange={(ids) => patch(assets ? { assetIds: ids } : { shiptoIds: ids })}
        />
      </FieldBox>
    </SheetField>
  );
}

/**
 * THE TABLE'S NEW ROWS AFTER APPLY on row `i`: rows whose value was unticked
 * go, newly ticked values come in after row `i` (an empty row `i` is filled).
 * A table never ends with no rows; it keeps one empty row to pick from.
 */
export function pickRows(rows: string[], i: number, next: string[]) {
  const added = next.filter((x) => !rows.includes(x));
  const out: string[] = [];
  rows.forEach((r, k) => {
    if (r ? next.includes(r) : k !== i) out.push(r);
    if (k === i) out.push(...added);
  });
  return out.length ? out : [""];
}

/** Applies to, then its ship-tos or assets, market and county. The contract
 *  form puts its Customer first and its Products after (`lead`, `products`). */
function ScopeFields({
  customerId,
  t,
  patch,
  locked,
  placesId,
  lead,
  products,
}: {
  customerId: string;
  t: Pick<Terms, "appliesTo" | "shiptoIds" | "assetIds" | "market" | "county">;
  patch: (p: Partial<Terms>) => void;
  locked?: boolean;
  placesId: string;
  lead?: React.ReactNode;
  products?: React.ReactNode;
}) {
  const counties = customerId ? countiesFor(customerId) : [];
  const say = () => locked && toast.message("Locked: contract has linked orders, deliveries or a pending update");
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-5" onPointerDownCapture={say}>
      {lead}
      <SheetField label="Applies to">
        {/* ALL THREE, ALWAYS (Lovable mock) — every customer can pick assets. */}
        <Choice<AppliesTo> value={t.appliesTo} labels={APPLIES_LABEL} onChange={(appliesTo) => patch({ appliesTo, shiptoIds: [], assetIds: [] })} label="Applies to" disabled={locked || !customerId} />
      </SheetField>
      {t.appliesTo !== "customer" && (
        <div id={placesId} className={cn(lead && "col-span-2")}>
          <PlacesField key={`${customerId}-${t.appliesTo}`} customerId={customerId} t={t} patch={patch} locked={locked} />
        </div>
      )}
      {products}
      <SheetField label="Market">
        <Combobox className="w-full" value={t.market || ALL_MARKETS} options={[ALL_MARKETS, ...MARKETS]} disabled={locked} onValueChange={(v) => patch({ market: v === ALL_MARKETS ? "" : v })} aria-label="Market" />
      </SheetField>
      <SheetField label="County">
        <Combobox className="w-full" value={t.county || ALL_COUNTIES} options={[ALL_COUNTIES, ...counties]} disabled={locked} onValueChange={(v) => patch({ county: v === ALL_COUNTIES ? "" : v })} aria-label="County" />
      </SheetField>
    </div>
  );
}

/** An ⓘ that opens its explanation on click (FPDS UX-96 — no helper text under fields). */
function Info({ about, children }: { about: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`About ${about.toLowerCase()}`}
          className="ml-1 inline-flex rounded-sm align-[-2px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <InfoIcon className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 text-sm text-muted-foreground">
        {children}
      </PopoverContent>
    </Popover>
  );
}
const INFO = {
  basis: "Firm locks the contract price for the whole term. Index-linked prices each delivery from that day's OPIS benchmark plus the index adjustment.",
  benchmark: "The daily OPIS rate the price follows. Each delivery uses the rate posted for its delivery day.",
  comparison: "Compares the contract price with the index (benchmark plus adjustment) and charges the higher or the lower of the two.",
  adjustment: "Added to the benchmark rate. Enter a negative amount to subtract, for example −0.05.",
  opening: "Gallons delivered before the contract came into FleetPanda. They count against the contracted gallons.",
  freight: "A freight program prices by its own rates on each order. A custom value is a flat $/gal.",
  split: "Gives each product its own price, gallons, opening delivered and margin.",
};
const withInfo = (label: string, text: string) => (
  <>
    {label}
    <Info about={label}>{text}</Info>
  </>
);

/** A picker boxed as a form field. */
export const FieldBox = ({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) => (
  <div className={cn("relative h-9 overflow-hidden rounded-md border border-input bg-fp-surface-1b dark:bg-fp-field-fill", disabled && "opacity-50 [&_button]:opacity-100")}>{children}</div>
);

/**
 * PRICING ARTIFACTS, ONE FIELD EACH (Yash, 2026-12-22) — Fees, Tax,
 * Adders and Freight. Fees, Tax and Adders take several artifacts from
 * Pricing setup, or one custom value; Freight takes one program or a custom
 * value. Custom value is pinned under the list; its $/gal is typed beside the
 * field. Values stand at the right edge; a freight's rate range under its name.
 */
function useArtifactOptions(kind: ArtifactKind) {
  const fr = useFreight();
  return React.useMemo<PriceArtifact[]>(
    () =>
      kind === "freight"
        ? fr.freights.filter((f) => f.active).map((f) => ({ id: f.id, kind, name: f.name, value: null }))
        : ENTITIES.filter((e) => e.setting === kind).map((e) => ({ id: e.id, kind, name: e.name, value: e.value ?? 0 })),
    [kind, fr.freights]
  );
}
/** What an artifact charges — its $/gal; a freight program the span of its rates. */
function ArtifactPicker({ kind, value, onChange, about, total }: { kind: ArtifactKind; value: PriceArtifact[]; onChange: (a: PriceArtifact[]) => void; about: string; total?: boolean }) {
  const fr = useFreight();
  const opts = useArtifactOptions(kind);
  const freight = kind === "freight";
  const chargeOf = (a: PriceArtifact) => {
    const f = a.value === null ? fr.freights.find((x) => x.id === a.id) : null;
    return a.value !== null ? money4(a.value) : f ? rateSpan(f) : "";
  };
  const custom = value.find((a) => a.custom);
  const end = custom ? "" : freight ? (value[0] ? chargeOf(value[0]) : "") : value.length ? money4(value.reduce((n, a) => n + (a.value ?? 0), 0)) : "";
  return (
    <SelectionTabsMultiSelect
      values={value.filter((a) => !a.custom).map((a) => a.id)}
      options={opts.map((o) => o.id)}
      about={Object.fromEntries(opts.map((o) => [o.id, freight ? { label: o.name, lines: [chargeOf(o)] } : { label: o.name, end: chargeOf(o) }]))}
      custom={{ on: !!custom, onToggle: () => onChange(custom ? [] : [customArtifact(kind, 0)]) }}
      end={total ? end : undefined}
      single={freight}
      clearLabel={freight ? "No freight" : undefined}
      placeholder={`Select ${ARTIFACT_KIND_LABEL[kind].toLowerCase()}`}
      unitLabel="artifact"
      fill
      aria-label={about}
      onChange={(ids) => onChange(opts.filter((o) => ids.includes(o.id)))}
    />
  );
}

/** The picker, and the amount beside it while it is a custom value. */
function ArtifactField({ kind, value, onChange }: { kind: ArtifactKind; value: PriceArtifact[]; onChange: (a: PriceArtifact[]) => void }) {
  const inputId = React.useId();
  const about = ARTIFACT_KIND_LABEL[kind];
  const custom = value.find((a) => a.custom);
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <FieldBox>
          <ArtifactPicker
            kind={kind}
            value={value}
            about={about}
            total
            onChange={(next) => {
              onChange(next);
              if (next[0]?.custom && !custom) setTimeout(() => document.getElementById(inputId)?.focus(), 50);
            }}
          />
        </FieldBox>
      </div>
      {custom && (
        <div className="w-36 shrink-0">
          <NumField id={inputId} value={custom.value ?? 0} unit="$/gal" label={`${about}, custom value`} onChange={(v) => onChange([{ ...custom, value: v }])} />
        </div>
      )}
    </div>
  );
}

/** The artifact fields — Margin first, typed; it moves into the product table when rates are per product. */
function ArtifactFields({ t, patch }: { t: Terms; patch: (p: Partial<Terms>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-5">
      {!t.split && (
        <SheetField label="Margin">
          <NumField value={marginIn(t.artifacts)} unit="$/gal" label="Margin" onChange={(v) => patch({ artifacts: [...marginAs(Math.max(0, v)), ...t.artifacts.filter((a) => a.kind !== "margin")] })} />
        </SheetField>
      )}
      {ARTIFACT_KINDS.map((k) => (
        <SheetField key={k} label={k === "freight" ? withInfo("Freight", INFO.freight) : ARTIFACT_KIND_LABEL[k]}>
          <ArtifactField kind={k} value={t.artifacts.filter((a) => a.kind === k)} onChange={(next) => patch({ artifacts: [...t.artifacts.filter((x) => x.kind !== k), ...next] })} />
        </SheetField>
      ))}
    </div>
  );
}

/** The typed margin among a contract's charges, $/gal; 0 keeps none. */
const marginIn = (a: PriceArtifact[] | undefined) => (a ?? []).find((x) => x.kind === "margin")?.value ?? 0;
const marginAs = (v: number): PriceArtifact[] => (v > 0 ? [contractMargin(v)] : []);

/** A table header with its ⓘ. */
const InfoTH = ({ label, text }: { label: string; text: string }) => (
  <th className={TH}>
    <span className="inline-flex items-center">
      {label}
      <Info about={label}>{text}</Info>
    </span>
  </th>
);

/**
 * PRODUCT-SPECIFIC TERMS ARE A TABLE (Yash, 2026-12-22): one row per picked
 * product — its index adjustment, contract price, gallons, opening delivered
 * and margin. The products themselves are picked in the Products field.
 */
function ProductRatesTable({ t, patch, productIds }: { t: Terms; patch: (p: Partial<Terms>) => void; productIds: string[] }) {
  const index = t.basis === "index";
  const askPrice = !index || t.comparison !== "none";
  const set = (productId: string, p: Partial<ProductTerm>) =>
    patch({ productTerms: productIds.map((id) => (id === productId ? { ...termOf(t.productTerms, id, t), ...p } : termOf(t.productTerms, id, t))) });
  const num = (v: string) => Number(v.replace(/,/g, "")) || 0;
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col />
        {index && <col style={{ width: CELL.number + 70 }} />}
        {askPrice && <col style={{ width: CELL.number + 20 }} />}
        <col style={{ width: CELL.number + 10 }} />
        <col style={{ width: CELL.number + 80 }} />
        <col style={{ width: CELL.number + 10 }} />
      </colgroup>
      <thead>
        <tr className="border-b border-border bg-fp-table-header">
          <th className={TH}>Product</th>
          {index && <InfoTH label="Index adjustment" text={INFO.adjustment} />}
          {askPrice && <th className={TH}>Contract price</th>}
          <th className={TH}>Gallons</th>
          <InfoTH label="Opening delivered" text={INFO.opening} />
          <th className={TH}>Margin ($/gal)</th>
        </tr>
      </thead>
      <tbody>
        {productIds.map((id) => {
          const r = termOf(t.productTerms, id, t);
          const name = productOf(id).name;
          return (
            <tr key={id} className="h-11 border-b border-border last:border-b-0">
              <td className="truncate px-3 text-sm" title={name}>
                {name}
              </td>
              {index && (
                <td className="relative p-0">
                  <TableCellInput numeric prefix="$" value={r.adjustment ? String(r.adjustment) : ""} placeholder="0.0000" aria-label={`${name} index adjustment`} onChange={(v) => set(id, { adjustment: num(v) })} />
                </td>
              )}
              {askPrice && (
                <td className="relative p-0">
                  <TableCellInput numeric prefix="$" value={r.price ? String(r.price) : ""} placeholder="0.0000" aria-label={`${name} contract price`} onChange={(v) => set(id, { price: num(v) })} />
                </td>
              )}
              <td className="relative p-0">
                <TableCellInput numeric value={r.gallons ? String(r.gallons) : ""} placeholder="0" aria-label={`${name} gallons`} onChange={(v) => set(id, { gallons: num(v) })} />
              </td>
              <td className="relative p-0">
                <TableCellInput numeric value={r.opening ? String(r.opening) : ""} placeholder="0" aria-label={`${name} opening delivered`} onChange={(v) => set(id, { opening: num(v) })} />
              </td>
              <td className="relative p-0">
                <TableCellInput numeric prefix="$" value={marginIn(r.artifacts) ? String(marginIn(r.artifacts)) : ""} placeholder="0.0000" aria-label={`${name} margin`} onChange={(v) => set(id, { artifacts: marginAs(num(cleanMargin(v))) })} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
/** The product table's columns, for the sheet's width. */
const ratesCols = (t: Terms) => [CELL.name, ...(t.basis === "index" ? [CELL.number + 70] : []), ...(t.basis === "firm" || t.comparison !== "none" ? [CELL.number + 20] : []), CELL.number + 10, CELL.number + 80, CELL.number + 10];

/**
 * THE PRICE, AS THE MOCK ORDERS IT (Yash, 2026-12-22): the basis and, when
 * index-linked, its benchmark and comparison; the product-specific checkbox;
 * then the shared price and gallons — or, ticked, the product table in their
 * place, under the checkbox that opens it. Pricing artifacts follow in theirs.
 */
function PriceFields({ t, patch, productIds, ratesId }: { t: Terms; patch: (p: Partial<Terms>) => void; productIds: string[]; ratesId: string }) {
  const index = t.basis === "index";
  const askPrice = !index || t.comparison !== "none";
  const bench = t.benchmark || BENCHMARKS[0];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        <SheetField label={withInfo("Price basis", INFO.basis)}>
          <Choice
            value={t.basis}
            labels={BASIS_LABEL}
            onChange={(basis) => patch({ basis, benchmark: basis === "index" ? bench : "", comparison: basis === "index" ? t.comparison : "none" })}
            label="Price basis"
          />
        </SheetField>
        {index && (
          <>
            <SheetField label={withInfo("Benchmark", INFO.benchmark)} required>
              <Choice value={bench} labels={Object.fromEntries(BENCHMARKS.map((b) => [b, b]))} onChange={(benchmark) => patch({ benchmark })} label="Benchmark" />
            </SheetField>
            <SheetField label={withInfo("Price comparison", INFO.comparison)}>
              <Choice value={t.comparison} labels={Object.fromEntries(COMPARISONS.map((k) => [k, comparisonLabel(k, bench)])) as Record<Terms["comparison"], string>} onChange={(comparison) => patch({ comparison })} label="Price comparison" />
            </SheetField>
          </>
        )}
      </div>
      <div className="flex items-center">
        <CheckRow
          label="Product-specific rates and allocations"
          checked={t.split}
          onChange={(split) => {
            /* Ticked, the shared margin seeds each product's; unticked, the first product's comes back. */
            const margin = t.artifacts.filter((a) => a.kind === "margin");
            const rest = t.artifacts.filter((a) => a.kind !== "margin");
            patch(
              split
                ? { split, artifacts: rest, productTerms: productIds.map((id) => ({ ...termOf(t.productTerms, id, t, productIds.length), artifacts: margin })) }
                : { split, artifacts: [...(t.productTerms[0]?.artifacts ?? []), ...rest], productTerms: [] }
            );
          }}
          disabled={productIds.length < 2}
        />
        <Info about="Product-specific rates and allocations">{INFO.split}</Info>
      </div>
      {t.split && (
        <div id={ratesId} className="overflow-hidden rounded-lg border border-border">
          <ProductRatesTable t={t} patch={patch} productIds={productIds} />
        </div>
      )}
      {!t.split && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          {index && (
            <SheetField label={withInfo("Index adjustment", INFO.adjustment)}>
              <NumField value={t.adjustment} unit="$/gal" label="Index adjustment" onChange={(adjustment) => patch({ adjustment })} />
            </SheetField>
          )}
          {askPrice && (
            <SheetField label="Contract price" required>
              <NumField value={t.price} unit="$/gal" label="Contract price" onChange={(price) => patch({ price })} />
            </SheetField>
          )}
          <SheetField label="Contracted gallons" required>
            <NumField value={t.gallons} unit="gal" label="Contracted gallons" onChange={(gallons) => patch({ gallons })} />
          </SheetField>
          <SheetField label={withInfo("Opening delivered", INFO.opening)}>
            <NumField value={t.opening} unit="gal" label="Opening delivered" onChange={(opening) => patch({ opening })} />
          </SheetField>
        </div>
      )}
    </div>
  );
}

/** Price (with the product table when split), then the pricing artifacts. */
function PriceSections({ t, patch, productIds, idPrefix }: { t: Terms; patch: (p: Partial<Terms>) => void; productIds: string[]; idPrefix: string }) {
  return (
    <>
      <SheetSection title="Price" id={`${idPrefix}-price`}>
        <PriceFields t={t} patch={patch} productIds={productIds} ratesId={`${idPrefix}-rates`} />
      </SheetSection>
      <SheetSection title="Pricing artifacts" id={`${idPrefix}-artifacts`}>
        <ArtifactFields t={t} patch={patch} />
      </SheetSection>
    </>
  );
}

/** Share of the gallons used that raises the alert. */
const AlertField = ({ t, patch }: { t: Terms; patch: (p: Partial<Terms>) => void }) => (
  <SheetField label="Alert at">
    <NumField value={t.alertAt} unit="% used" label="Alert at" onChange={(alertAt) => patch({ alertAt })} />
  </SheetField>
);

/** The monthly limit with the rollover it carries; overage beside it, with its price. */
function LimitFields({ t, patch }: { t: Terms; patch: (p: Partial<Terms>) => void }) {
  return (
    <div className="grid grid-cols-2 items-start gap-x-6 gap-y-5">
      <div className="flex flex-col gap-5">
        <SheetField label="Monthly limit">
          <NumField value={t.monthlyLimit} unit="gal" label="Monthly limit" onChange={(monthlyLimit) => patch({ monthlyLimit, rollover: monthlyLimit ? t.rollover : false })} />
        </SheetField>
        <CheckRow label="Roll unused monthly gallons forward" checked={t.rollover} onChange={(rollover) => patch({ rollover })} disabled={!t.monthlyLimit} />
      </div>
      <div className="flex flex-col gap-5">
        <SheetField label="Overage">
          <RadioGroup value={t.overage} onValueChange={(v) => patch({ overage: v as Terms["overage"] })} className="flex flex-col gap-3 pt-2">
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
          <SheetField label="Overage price" required>
            <NumField value={t.overagePrice} unit="$/gal" label="Overage price" onChange={(overagePrice) => patch({ overagePrice })} />
          </SheetField>
        )}
      </div>
    </div>
  );
}

const customMissing = (a: PriceArtifact[] | undefined) => (a ?? []).some((x) => x.custom && !x.value);
const termsMissing = (t: Terms, idPrefix: string) => {
  const askPrice = t.basis === "firm" || t.comparison !== "none";
  const at = `${idPrefix}-price`;
  return pendingOf([
    !t.split && askPrice && !(t.price > 0) && { key: "price", label: "Enter the contract price", target: at },
    !t.split && !(t.gallons > 0) && { key: "gallons", label: "Enter gallons", target: at },
    !t.split && t.opening > t.gallons && { key: "open", label: "Opening delivered within the gallons", target: at },
    t.split && t.productTerms.some((p) => (askPrice && !(p.price > 0)) || !(p.gallons > 0)) && { key: "rates", label: askPrice ? "Enter a price and gallons for each product" : "Enter gallons for each product", target: `${idPrefix}-rates` },
    t.split && t.productTerms.some((p) => (p.opening ?? 0) > p.gallons) && { key: "open", label: "Opening delivered within each product's gallons", target: `${idPrefix}-rates` },
    customMissing(t.artifacts) && { key: "custom", label: "Enter the custom value", target: `${idPrefix}-artifacts` },
    t.overage === "set" && !(t.overagePrice > 0) && { key: "ovp", label: "Enter an overage price", target: `${idPrefix}-limits` },
    t.appliesTo === "shiptos" && !t.shiptoIds.length && { key: "sts", label: "Select ship-tos", target: `${idPrefix}-places` },
    t.appliesTo === "assets" && !t.assetIds.length && { key: "assets", label: "Select assets", target: `${idPrefix}-places` },
  ]);
};

// ------------------------------------------- create, renew, add volume --

type Draft = Omit<ContractDraft, "start" | "end"> & { start: number | null; end: number | null };

function draftFrom(kind: ContractKind, from: Contract | null): Draft {
  const today = new Date(NOW).setHours(0, 0, 0, 0);
  if (!from)
    return {
      customerId: "", productIds: [], kind, followsId: null, price: 0, gallons: 0, start: null, end: null, overage: "block", overagePrice: 0, alertAt: 80, monthlyLimit: 0, rollover: false,
      basis: "firm", benchmark: "", adjustment: 0, comparison: "none", artifacts: [], opening: 0, split: false, productTerms: [], appliesTo: "customer", shiptoIds: [], assetIds: [], market: "", county: "",
      payment: { type: "prepaid", down: 0, installments: 1, firstDue: null }, commitment: { at: null, contact: "", recorded: false }, owner: "Pricing team", notes: "",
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
 * CONTRACT PRIORITY (Yash, 2026-12-21; titled so, above Notes, 2026-12-22) — when the customer has other contracts
 * for the same products, the form shows the line they sit in and where this
 * one lands: one contract at a time, the first used until its gallons run
 * out, then the next, ranked by the contract priority setting.
 */
function ContractPriority({ d }: { d: Draft }) {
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
    <SheetSection title={`Contract priority (${PRIORITY_LABEL[s.priority].toLowerCase()})`} id="cf-order" flush>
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
                <td className="truncate px-3">
                  <CountList one="product" title={`${c.code} products`} items={c.productIds.map((p) => productOf(p).name)} />
                </td>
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
  /* ADDITIONAL VOLUME KEEPS THE LINE (Yash, 2026-12-21, assumed until the PM
     confirms) — same customer, products and reach as the contract it adds
     to, so it takes over when that one runs out. */
  const sameLine = kind === "volume";
  const onProducts = (productIds: string[]) =>
    patch(productIds.length < 2 ? { productIds, split: false, productTerms: [] } : { productIds, productTerms: d.split ? productIds.map((id) => termOf(d.productTerms, id, t, productIds.length)) : [] });
  const title = kind === "renewal" ? "Renew contract" : kind === "volume" ? "Add volume" : "Create contract";
  const t = { ...d, start: d.start ?? 0, end: d.end ?? 0 } as Terms;
  const missing = pendingOf([
    !d.customerId && { key: "customer", label: "Select a customer", target: "cf-who" },
    !d.productIds.length && { key: "products", label: "Select products", target: "cf-products" },
    ...termsMissing(t, "cf"),
    !d.start && { key: "start", label: "Pick a start date", target: "cf-dates" },
    !d.end && { key: "end", label: "Pick an end date", target: "cf-dates" },
    d.start && d.end && d.end < d.start && { key: "dates", label: "End after the start", target: "cf-dates" },
    d.payment.type === "budget" && !d.payment.firstDue && { key: "due", label: "Pick the first payment date", target: "cf-dates" },
  ]);
  const est = d.gallons > 0 ? estimateOf({ ...t, updates: [] } as unknown as Contract) : 0;
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      fit={{ tables: [d.split ? ratesCols(t) : [CELL.name], [CELL.check, CELL.pick, CELL.name, CELL.name + 20, CELL.number + 20]] }}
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
      {/* FIVE GROUPS, AS THE MOCK (Yash, 2026-12-22): who and what · price ·
          dates and payment · gallon limits · alerts and notes. Pricing
          artifacts keep their own; the priority table shows when it applies. */}
      <SheetSection title="Customer and products" id="cf-who">
        <div className="flex flex-col gap-5">
          <ScopeFields
            customerId={d.customerId}
            t={d}
            patch={patch}
            locked={sameLine}
            placesId="cf-places"
            lead={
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
            }
            products={
              <div id="cf-products" className="col-span-2">
                <SheetField label="Products" required>
                  {/* THE CHECKBOX LIST, AS THE TABLE CELL (Yash, 2026-12-21/22 — no
                      chips); boxed as a field. Rule raised with Pavan. */}
                  <FieldBox disabled={sameLine}>
                    <SelectionTabsMultiSelect
                      values={d.productIds.map((x) => productOf(x).name)}
                      options={PRODUCTS.map((p) => p.name)}
                      placeholder="Select products"
                      unitLabel="product"
                      fill
                      disabled={sameLine}
                      aria-label="Products"
                      onChange={(names) => onProducts(names.map((n) => PRODUCTS.find((p) => p.name === n)?.id).filter((x): x is string => !!x))}
                    />
                  </FieldBox>
                </SheetField>
              </div>
            }
          />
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
      <PriceSections t={t} patch={patch} productIds={d.productIds} idPrefix="cf" />
      <SheetSection title="Dates and payment" id="cf-dates">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Valid from" required>
            <DayField value={d.start} label="Valid from" onChange={(v) => patch({ start: fromDate(v) })} />
          </SheetField>
          <SheetField label="Valid through" required>
            <DayField value={d.end} label="Valid through" min={d.start} onChange={(v) => patch({ end: fromDate(v, true) })} />
          </SheetField>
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
      <ContractPriority d={d} />
      <SheetSection title="Alerts and notes" id="cf-notes">
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <AlertField t={t} patch={patch} />
            <SheetField label="Contract owner">
              <Input value={d.owner} onChange={(e) => patch({ owner: e.target.value })} aria-label="Contract owner" />
            </SheetField>
          </div>
          <SheetField label="Notes">
            <Textarea rows={3} value={d.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="Enter notes" aria-label="Notes" />
          </SheetField>
        </div>
      </SheetSection>
    </RecordSheet>
  );
}

// ---------------------------------------------------------- propose update --

const TERM_KEYS: (keyof Terms)[] = [
  "price", "gallons", "end", "overage", "overagePrice", "alertAt", "monthlyLimit", "rollover", "basis", "benchmark", "adjustment", "comparison", "artifacts", "opening", "split", "productTerms", "appliesTo", "shiptoIds", "assetIds", "market", "county",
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
    return split && !c.split ? normTerms({ ...base, split: true, productTerms: c.productIds.map((p) => termOf([], p, base, c.productIds.length)) }) : base;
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
            <ScopeFields customerId={c.customerId} t={t} patch={patch} locked={locked} placesId="up-places" />
          </SheetSection>
          <PriceSections t={t} patch={patch} productIds={c.productIds} idPrefix="up" />
          <SheetSection title="Dates and limits" id="up-limits">
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-x-6 gap-y-5">
                <SheetField label="Valid through">
                  <DayField value={t.end} label="Valid through" min={c.start} onChange={(v) => patch({ end: fromDate(v, true)! })} />
                </SheetField>
                <AlertField t={t} patch={patch} />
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

/** The ship-tos a contract can deliver to — inside its market and county. */
const shiptosFor = (c: Contract) => reachOf(c).map(shiptoOf);

/**
 * SIMULATE ORDER (the mock's what-if; Yash, 2026-12-22) — the mock's four
 * inputs and nothing else: product, gallons, fulfillment, delivery date. No
 * window, no ship-to. The allocation is THIS contract's, with gallons already
 * reserved counted as taken. Nothing is saved.
 */
export function SimulateSheet({ id, level, onClose }: { id: string; level: 1 | 2; onClose: () => void }) {
  const s = useContracts();
  const c = contractById(id)!;
  const [o, setO] = React.useState<OrderDraft>(() => ({
    customerId: c.customerId,
    shiptoId: shiptosFor(c)[0]?.id ?? "",
    assetId: c.appliesTo === "assets" ? (c.assetIds[0] ?? null) : null,
    productId: c.productIds[0],
    at: new Date(Math.min(Math.max(NOW, c.start), c.end)).setHours(12, 0, 0, 0),
    gallons: 0,
    fulfillment: "own",
    window: "Any time",
  }));
  const patch = (p: Partial<OrderDraft>) => setO((x) => ({ ...x, ...p }));
  const p = React.useMemo(() => previewOrder(o), [o, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const pool = s.usage.get(c.id)!.byProduct.get(o.productId)!;
  const over = Math.max(0, o.gallons - pool.available);
  const row = (label: string, n: number) => <RailRow variant="line" label={label} value={`${gal(n)} gal`} />;
  return (
    <RecordSheet
      open
      level={level}
      stepNav
      onOpenChange={(v) => !v && onClose()}
      mode="create"
      size="form"
      createTitle="Simulate order"
      editTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      headerAside={<Pill>What-if · not saved</Pill>}
      onSubmit={() => {}}
    >
      <SheetSection title="Order" id="sim-order">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Product">
            <Combobox className="w-full" value={productOf(o.productId).name} options={c.productIds.map((x) => productOf(x).name)} onValueChange={(n) => patch({ productId: c.productIds.find((x) => productOf(x).name === n) ?? o.productId })} aria-label="Product" />
          </SheetField>
          <SheetField label="Gallons">
            <NumField value={o.gallons} unit="gal" label="Gallons" onChange={(gallons) => patch({ gallons })} />
          </SheetField>
          <SheetField label="Fulfillment">
            <Combobox
              className="w-full"
              value={FULFILLMENT_LABEL[o.fulfillment]}
              options={Object.values(FULFILLMENT_LABEL)}
              onValueChange={(v) => patch({ fulfillment: v === FULFILLMENT_LABEL.carrier ? "carrier" : "own" })}
              aria-label="Fulfillment"
            />
          </SheetField>
          <SheetField label="Delivery date">
            <DayField value={o.at} label="Delivery date" min={Math.max(NOW, c.start)} max={c.end} onChange={(v) => patch({ at: new Date(v).setHours(12, 0, 0, 0) })} />
          </SheetField>
        </div>
      </SheetSection>
      <SheetSection title="Allocation" id="sim-alloc">
        <dl className="flex flex-col">
          {row("Delivered", pool.delivered)}
          {row("Reserved", pool.reserved)}
          {row("Available before", pool.available)}
          {row(`This order (${FULFILLMENT_LABEL[o.fulfillment].toLowerCase()})`, o.gallons)}
          {row("Available after", Math.max(0, pool.available - o.gallons))}
          {row("Over allocation", over)}
        </dl>
        {(over > 0 || (o.gallons > 0 && !!p.blocked)) && (
          <p className="mt-2 text-sm text-status-failed">{over > 0 ? `Exceeds available allocation by ${gal(over)} gal.` : p.blocked?.reason === "monthly" ? "Exceeds the monthly limit." : `${BLOCK_LABEL[p.blocked!.reason]}.`}</p>
        )}
      </SheetSection>
    </RecordSheet>
  );
}

export function OrderSheet({ id, level, onClose }: { id: string; level: 1 | 2; onClose: () => void }) {
  const s = useContracts();
  const c = contractById(id)!;
  const sts = shiptosFor(c);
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
      createTitle="Create order"
      editTitle=""
      createAction="Create order"
      showCancel={false}
      pending={missing}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.code} · ${customerOf(c.customerId).name}`}</span>}
      onSubmit={() => {
        if (missing.length) return;
        const r = createOrder(o);
        if (r.blocked) toast.message(`Order ${r.line.orderId} created · blocked: ${BLOCK_LABEL[r.blocked.reason].toLowerCase()}`);
        else toast.success(`Order ${r.line.orderId} created · ${gal(o.gallons)} gal reserved`);
        if (r.displaced.length) toast.warning(`${plural(r.displaced.length, "later order")} now blocked: ${r.displaced.map((d) => d.line.orderId).join(", ")}`);
        onClose();
      }}
    >
      <SheetSection title="Delivery" id="or-what">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Ship-to" required>
            <Combobox
              className="w-full"
              value={o.shiptoId}
              options={sts.map((x) => ({ value: x.id, label: x.name, description: x.address }))}
              placeholder="Select ship-to"
              onValueChange={(shiptoId) => patch({ shiptoId })}
              aria-label="Ship-to"
            />
          </SheetField>
          {assets.length ? (
            <SheetField label="Asset" required>
              <Combobox
                className="w-full"
                contentClassName="w-80"
                align="end"
                value={o.assetId ?? ""}
                options={assets.map((a) => ({ value: a.id, description: `${shiptoOf(a.shiptoId).name} · ${a.equipment}` }))}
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

/**
 * RELEASE A BLOCKED ORDER (the PM, 2026-12-24) — one order, with a note. It
 * shows what each part of it will be charged before it goes.
 */
export function ReleaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useContracts();
  const b = s.blocked.find((x) => x.line.id === id);
  const [note, setNote] = React.useState("");
  const [raised, setRaised] = React.useState(false);
  const parts = React.useMemo(() => previewRelease(id), [id, s]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{`Release order ${b.line.orderId}`}</DialogTitle>
        </DialogHeader>
        <dl className="flex flex-col">
          <RailRow variant="line" label="Contract" value={contractById(b.contractId)?.code ?? "—"} />
          <RailRow variant="line" label="Blocked reason" value={BLOCK_LABEL[b.reason]} />
          {parts.map((e) => (
            <RailRow
              key={e.id}
              variant="line"
              label={e.kind !== "overage" ? `Contract price · ${contractById(e.contractId)?.code}` : e.overagePrice === "standard" ? "Standard price" : "Overage price"}
              value={`${gal(e.gallons)} gal at ${money4(e.price)}`}
            />
          ))}
        </dl>
        <SheetField label="Note" required>
          <Textarea rows={3} value={note} placeholder="Enter note" aria-label="Note" aria-invalid={(raised && !note.trim()) || undefined} onChange={(e) => setNote(e.target.value)} />
        </SheetField>
        <DialogFooter>
          <Button
            onClick={() => {
              if (!parts.length) return void toast.warning("This order has no standard price. Configure it in Pricing configuration, then release it.");
              if (!note.trim()) {
                setRaised(true);
                return void toast.warning("Enter a note to release this order.");
              }
              releaseOrder(id, note.trim());
              toast.success(`Order ${b.line.orderId} released`);
              onClose();
            }}
          >
            Release order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

import * as React from "react";
import { toast } from "sonner";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableCellInput, TableCellSelect, TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingPick, addPicked } from "./HangingPick";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { RailCard, SheetRail } from "../SheetCards";
import { CountList } from "./CountList";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { ASSUMED_GALLONS, galOf, rowFor, type Basis, type QuantityRow, type QuantityTemplate } from "./noticeQuantity";
import { createQuantityTemplate, quantityTemplateOf, updateQuantityTemplate, useNotices } from "./notices";
import { CATEGORIES, CURRENT_USER, PRODUCTS, categoryOf, productOf } from "./seed";

/*
  PRICE NOTICES › QUANTITY TEMPLATE (Yash, 2026-12-23) — how many gallons a
  notice prices each product at. One row per product category and its products.

  EDITED ONLY HERE. A notice rule picks one and shows what is in it; to price
  another load, the rule picks another template or sets its own quantity.
*/

type Draft = Pick<QuantityTemplate, "name" | "rows">;
const BLANK_ROW: QuantityRow = { categoryId: "", productIds: null, gallons: ASSUMED_GALLONS };

const TH = "px-3 py-2.5 text-left";
const catName = (id: string) => (id ? categoryOf(id).name : "");
const ALL_PRODUCTS = "All products";
const rowReady = (r: QuantityRow) => !!r.categoryId && r.gallons > 0 && (r.productIds === null || r.productIds.length > 0);
/** ONE ROW PER PRODUCT (Yash, 2026-12-23) — a category whose every product has
 *  a row is not offered again; one with products left offers only those. */
const covered = (rows: QuantityRow[], categoryId: string) => {
  const own = rows.filter((r) => r.categoryId === categoryId);
  const picked = new Set(own.flatMap((r) => r.productIds ?? []));
  return own.some((r) => r.productIds === null) || (own.length > 0 && PRODUCTS.every((p) => p.categoryId !== categoryId || picked.has(p.id)));
};
const digits = (v: string) => Math.max(0, Math.round(Number(v.replace(/[^0-9.]/g, "")) || 0));

/** A row per category picked. One that is split already names its products. */
const rowsFor = (names: string[], rows: QuantityRow[]): QuantityRow[] =>
  names.map((name) => {
    const categoryId = CATEGORIES.find((c) => c.name === name)!.id;
    return { ...BLANK_ROW, categoryId, productIds: rows.some((r) => r.categoryId === categoryId) ? [] : null };
  });

export function QuantityTemplateSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const n = useNotices();
  const creating = id === null;
  const [d, setD] = React.useState<Draft>(() => {
    const t = id ? quantityTemplateOf(id) : undefined;
    return t ? { name: t.name, rows: t.rows } : { name: "", rows: [BLANK_ROW] };
  });
  const saveState = useDraftSaveState(d, !creating);

  /* AUTOSAVE — 600ms after an edit settles, and on the way out. A row still
     being filled in waits; the rest of the template saves. */
  const unsaved = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => unsaved.current?.(), []);
  React.useEffect(() => {
    if (creating) return;
    const save = () => {
      unsaved.current = null;
      const stored = quantityTemplateOf(id!);
      const next = { name: d.name.trim(), rows: d.rows.filter(rowReady) };
      if (!stored || !next.name || !next.rows.length || JSON.stringify(next) === JSON.stringify({ name: stored.name, rows: stored.rows })) return;
      updateQuantityTemplate(id!, next, CURRENT_USER);
    };
    unsaved.current = save;
    const t = window.setTimeout(save, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "qt-details" },
    d.rows.some((r) => !r.categoryId) && { key: "category", label: "Select a product category", target: "qt-rows" },
    d.rows.some((r) => r.categoryId && r.productIds?.length === 0) && { key: "products", label: "Select products", target: "qt-rows" },
    d.rows.some((r) => !r.gallons) && { key: "gallons", label: "Enter a quantity", target: "qt-rows" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];
  const create = () => {
    if (missing.length) return;
    const t = createQuantityTemplate({ ...d, name: d.name.trim() }, CURRENT_USER);
    toast.success(`${t.name} created`);
    onClose();
  };

  const setRow = (i: number, patch: Partial<QuantityRow>) => setD((x) => ({ ...x, rows: x.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) }));
  const usedBy = n.rules.filter((r) => r.quantityTemplateId === id);

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      fit={{ tables: [[220, 260, 160, 52]], rail: !creating }}
      createTitle="Create quantity template"
      editTitle={d.name || "Quantity template"}
      createAction="Create quantity template"
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={creating ? undefined : <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />}
      headerSubtitle={<span className="text-sm text-muted-foreground">Price notices</span>}
      onSubmit={create}
    >
      <div className={creating ? "" : "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]"}>
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="qt-details">
            <SheetField label="Name" required>
              <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder="Enter template name" />
            </SheetField>
          </SheetSection>
          <SheetSection
            title="Quantities"
            id="qt-rows"
            flush
            hanging={
              <HangingPick
                label="Add product category"
                unitLabel="product category"
                options={CATEGORIES.map((c) => c.name)}
                taken={CATEGORIES.filter((c) => covered(d.rows, c.id)).map((c) => c.name)}
                onPick={(names) => setD((x) => ({ ...x, rows: addPicked(x.rows, (r) => !r.categoryId, rowsFor(names, x.rows)) }))}
              />
            }
          >
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[34%]" />
                <col />
                <col className="w-[24%]" />
                <col className="w-[52px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th className={`${TH} text-left`}>
                    <TableRequiredLabel required>Product category</TableRequiredLabel>
                  </th>
                  <th className={`${TH} text-left`}>
                    <TableRequiredLabel required>Products</TableRequiredLabel>
                  </th>
                  <th className={`${TH} text-left`}>
                    <TableRequiredLabel required>Quantity</TableRequiredLabel>
                  </th>
                  <th aria-hidden className="border-l border-border text-left" />
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r, i) => {
                  const others = d.rows.filter((x, k) => k !== i && x.categoryId === r.categoryId);
                  const split = others.length > 0;
                  const prods = PRODUCTS.filter((p) => p.categoryId === r.categoryId);
                  const taken = new Set(others.flatMap((x) => x.productIds ?? []));
                  return (
                    <tr key={i} className="group/row h-11 border-b border-border last:border-b-0">
                      <td className="relative p-0">
                        {r.categoryId ? (
                          /* ONE VALUE — a named row swaps its category (§10f); its products are picked beside it. */
                          <TableCellSelect
                            value={catName(r.categoryId)}
                            options={CATEGORIES.filter((c) => !covered(d.rows.filter((_, k) => k !== i), c.id)).map((c) => c.name)}
                            aria-label={`Product category, row ${i + 1}`}
                            onChange={(name) => {
                              const [next] = rowsFor([name], d.rows.filter((_, k) => k !== i));
                              if (next.categoryId !== r.categoryId) setRow(i, { categoryId: next.categoryId, productIds: next.productIds });
                            }}
                          />
                        ) : (
                          /* A BLANK ROW TAKES SEVERAL — the first fills it, each other makes its own. */
                          <SelectionTabsMultiSelect
                            values={[]}
                            options={CATEGORIES.map((c) => c.name)}
                            unavailable={CATEGORIES.filter((c) => covered(d.rows, c.id)).map((c) => c.name)}
                            unitLabel="product category"
                            placeholder="Select categories"
                            aria-label={`Product category, row ${i + 1}`}
                            onChange={(names) => {
                              if (!names.length) return;
                              const made = rowsFor(names, d.rows).map((x, k) => (k ? x : { ...x, gallons: r.gallons }));
                              setD((x) => ({ ...x, rows: [...x.rows.slice(0, i), ...made, ...x.rows.slice(i + 1)] }));
                            }}
                          />
                        )}
                      </td>
                      <td className="relative p-0">
                        <SelectionTabsMultiSelect
                          disabled={!r.categoryId}
                          values={!r.categoryId ? [] : r.productIds === null ? [ALL_PRODUCTS] : prods.filter((p) => r.productIds!.includes(p.id)).map((p) => p.name)}
                          options={prods.map((p) => p.name)}
                          allOption={split ? undefined : ALL_PRODUCTS}
                          unavailable={prods.filter((p) => taken.has(p.id)).map((p) => p.name)}
                          unitLabel="product"
                          placeholder="Select products"
                          aria-label={`Products, row ${i + 1}`}
                          onChange={(v) => setRow(i, { productIds: !split && (!v.length || v.includes(ALL_PRODUCTS)) ? null : prods.filter((p) => v.includes(p.name)).map((p) => p.id) })}
                        />
                      </td>
                      <td className="relative p-0">
                        <TableCellInput
                          value={r.gallons ? String(r.gallons) : ""}
                          suffix="gal"
                          placeholder="0"
                          aria-label={`Quantity, row ${i + 1}`}
                          onChange={(v) => setRow(i, { gallons: digits(v) })}
                        />
                      </td>
                      <td className="relative border-l border-border p-0 text-center">
                        {d.rows.length > 1 && (
                          <TableRowRemove
                            aria-label={`Remove ${r.categoryId ? catName(r.categoryId) : `row ${i + 1}`}`}
                            onRemove={() => setD((x) => ({ ...x, rows: x.rows.filter((_, k) => k !== i) }))}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SheetSection>
        </div>
        {!creating && (
          <SheetRail>
            <RailCard title="Used by">
              <ul className="flex flex-col">
                {usedBy.length ? (
                  usedBy.map((r) => (
                    <li key={r.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="truncate">{r.name}</span>
                      <span className="text-xs text-muted-foreground">{r.code}</span>
                    </li>
                  ))
                ) : (
                  <li className="px-4 py-2.5 text-sm text-muted-foreground">No notice rules yet.</li>
                )}
              </ul>
            </RailCard>
          </SheetRail>
        )}
      </div>
    </RecordSheet>
  );
}

// ------------------------------------------------------- in a notice rule --

const CUSTOM = "Custom";

/** The product categories with products no row prices, and those products. */
export const unconfigured = (rows: QuantityRow[], products: string[]) =>
  CATEGORIES.map((category) => ({ category, products: products.filter((p) => productOf(p).categoryId === category.id && !rowFor(rows, p)) })).filter((x) => x.products.length);

/**
 * QUANTITY, IN A NOTICE RULE — pick a template and read what is in it, or
 * Custom: one quantity for every product in the rule.
 */
export function RuleQuantity({
  templateId,
  quantity,
  defaults,
  products,
  onChange,
}: {
  templateId: string | null;
  quantity: Basis;
  /** Gallons per product category the template is not configured for. */
  defaults?: Record<string, number>;
  /** The products the rule prices. */
  products: string[];
  onChange: (patch: { quantityTemplateId?: string | null; quantity?: Basis; defaults?: Record<string, number> }) => void;
}) {
  const n = useNotices();
  const tpl = n.quantityTemplates.find((t) => t.id === templateId);
  /* Before a customer is picked, every product the template leaves out. */
  const open = tpl ? unconfigured(tpl.rows, products.length ? products : PRODUCTS.map((p) => p.id)) : [];
  return (
    <div className="flex min-w-0 flex-col gap-5" id="rule-quantity">
      <SheetSection title="Quantity template">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Template">
            <Combobox
              className="w-full"
              value={tpl?.name ?? CUSTOM}
              options={[CUSTOM, ...n.quantityTemplates.map((t) => t.name)]}
              onValueChange={(name) => onChange({ quantityTemplateId: n.quantityTemplates.find((t) => t.name === name)?.id ?? null })}
              aria-label="Quantity template"
            />
          </SheetField>
          {!tpl && (
            <SheetField label="Quantity" required>
              <InputGroup>
                <InputGroupInput
                  inputMode="numeric"
                  value={quantity.gallons ? String(quantity.gallons) : ""}
                  placeholder="0"
                  onChange={(e) => onChange({ quantity: { ...quantity, gallons: digits(e.target.value) } })}
                  aria-label="Quantity in gallons"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>gal</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
            </SheetField>
          )}
        </div>
      </SheetSection>
      {tpl && (
        <SheetSection title={tpl.name} flush>
          <table className="w-full table-fixed border-collapse text-sm" aria-label={`${tpl.name} quantities`}>
            <thead>
              <tr className="border-b border-border bg-fp-table-header">
                <th className={`${TH} w-[46%] text-left font-medium`}>Product category</th>
                <th className={`${TH} text-left font-medium`}>Products</th>
                <th className={`${TH} w-[26%] text-left font-medium`}>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {tpl.rows.map((r, i) => (
                <InfoRow
                  key={i}
                  category={catName(r.categoryId)}
                  products={r.productIds === null ? ALL_PRODUCTS : r.productIds.map((p) => productOf(p).name)}
                  gallons={r.gallons}
                />
              ))}
            </tbody>
          </table>
        </SheetSection>
      )}
      {/* NOT IN THE TEMPLATE (PM, 2026-12-24) — apart from its rows, one per
          product category, each with a default set here on the rule. */}
      {tpl && open.length > 0 && (
        <SheetSection title={`Not in ${tpl.name}`} flush note={<Pill kind="caution">Not configured</Pill>}>
          <table className="w-full table-fixed border-collapse text-sm" aria-label={`Not configured in ${tpl.name}`}>
            <thead>
              <tr className="border-b border-border bg-fp-table-header">
                <th className={`${TH} w-[46%] text-left font-medium`}>Product category</th>
                <th className={`${TH} text-left font-medium`}>Products</th>
                <th className={`${TH} w-[26%] text-left`}>
                  <TableRequiredLabel required>Default quantity</TableRequiredLabel>
                </th>
              </tr>
            </thead>
            <tbody>
              {open.map(({ category, products: left }) => {
                const gallons = defaults?.[category.id] ?? ASSUMED_GALLONS;
                return (
                  <tr key={category.id} className="h-11 border-b border-border last:border-b-0">
                    <td className="truncate px-3" title={category.name}>
                      {category.name}
                    </td>
                    <td className="truncate px-3">
                      <CountList items={left.map((p) => productOf(p).name)} one="product" title={category.name} />
                    </td>
                    <td className="relative p-0">
                      <TableCellInput
                        value={gallons ? String(gallons) : ""}
                        suffix="gal"
                        placeholder="0"
                        aria-label={`Default quantity, ${category.name}`}
                        onChange={(v) => onChange({ defaults: { ...defaults, [category.id]: digits(v) } })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </SheetSection>
      )}
    </div>
  );
}

function InfoRow({ category, products, gallons }: { category: string; products: string | string[]; gallons: number }) {
  return (
    <tr className="h-11 border-b border-border last:border-b-0">
      <td className="truncate px-3">{category}</td>
      <td className="truncate px-3">{typeof products === "string" ? products : <CountList items={products} one="product" title="Products" />}</td>
      <td className="px-3 tabular-nums">{galOf(gallons)}</td>
    </tr>
  );
}

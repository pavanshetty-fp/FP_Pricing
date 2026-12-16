import { SheetSection, SheetSectionNote } from "@/components/side-sheet/parts";
import { TableCellInput } from "@/components/form-layout/table-cells";
import type { PassMarkup, PassThrough } from "./changeLog";

/*
  PASS-THROUGH (Vendor pricing, Phase 2 — Yash, 2026-12-16/17). On a 3PL record
  priced by Vendor pricing, the vendor's own fees and tax are billed on to the
  customer with ONE markup each: $ adds a flat amount, % adds that share of the
  vendor's figure. It is not a fee in Fee setup and picks no fees: the fees and
  taxes that apply here still apply, on top — the 3PL order shows the
  pass-through (vendor's figure + markup) beside them (to build).

  THE MARKUP IS THE SWITCH (Yash, 2026-12-17). No checkbox: a markup above
  $0 / 0% applies the pass-through; $0 or 0% is not applied (as the mock).
  Version A of three (a table) was kept; B and C are gone.
*/

export type PassKind = keyof PassThrough;
const KINDS: PassKind[] = ["fee", "tax"];

const OFF: PassMarkup = { on: false, unit: "%", value: "" };
export const NO_PASS: PassThrough = { fee: OFF, tax: OFF };
const LABEL: Record<PassKind, string> = { fee: "Vendor fees", tax: "Vendor tax" };
const UNITS = ["%", "$"] as const;

const amount = (m: PassMarkup) => {
  const n = Number(m.value);
  return m.value.trim() && Number.isFinite(n) ? n : 0;
};

/** "+10%" / "+$10.00" — what a markup adds; empty when it is not applied. */
export function markupText(m: PassMarkup): string {
  const n = amount(m);
  if (!m.on || n <= 0) return "";
  return m.unit === "%" ? `+${n}%` : `+$${n.toFixed(2)}`;
}

/** How a change states the pass-through, or null when it did not move. */
export function passNote(now: PassThrough | undefined, before: PassThrough | undefined): string | null {
  const p = now ?? NO_PASS;
  const was = before ?? NO_PASS;
  if (KINDS.every((k) => markupText(p[k]) === markupText(was[k]))) return null;
  const one = (k: PassKind) => `${LABEL[k]}: ${markupText(p[k]) || "not applied"}`;
  return `Pass-through · ${one("fee")} · ${one("tax")}`;
}

/* THE NOTE — two worked examples, one per unit (the mock's markup card), in
   the DS's on-demand section note. */
function Example({ title, markup, billed }: { title: string; markup: string; billed: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-2">
      <span className="font-medium text-foreground">{title}</span>
      <span className="flex justify-between">
        <span>Vendor</span>
        <span className="tabular-nums">$25.00</span>
      </span>
      <span className="flex justify-between">
        <span>Markup</span>
        <span className="tabular-nums">{markup}</span>
      </span>
      <span className="flex justify-between border-t border-border pt-1 font-medium text-foreground">
        <span>Billed</span>
        <span className="tabular-nums">{billed}</span>
      </span>
    </div>
  );
}
const NOTE = (
  <div className="flex flex-col gap-2 text-muted-foreground">
    <p>Bills the vendor's fees or tax plus the markup. Fees and taxes that apply here are billed as well.</p>
    <Example title="Fixed ($)" markup="+$5.00" billed="$30.00" />
    <Example title="Percentage (%)" markup="+10%" billed="$27.50" />
    <p>$0 or 0% is not applied.</p>
  </div>
);

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";

/** The pass-through section: a markup per charge. */
export function PassThroughSection({ value, onChange, disabled }: { value: PassThrough; onChange: (next: PassThrough) => void; disabled?: boolean }) {
  const patch = (k: PassKind, p: Partial<PassMarkup>) => {
    const next = { ...value[k], ...p };
    onChange({ ...value, [k]: { ...next, on: amount(next) > 0 } });
  };
  return (
    <SheetSection title="Pass-through" id="pricing-pass-through" flush note={<SheetSectionNote label="About pass-through">{NOTE}</SheetSectionNote>}>
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-2/5" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Charge</th>
            <th className="border-l border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground">Markup</th>
          </tr>
        </thead>
        <tbody>
          {KINDS.map((k) => (
            <tr key={k} className="border-b border-border last:border-b-0">
              <td className="px-3 py-3">{LABEL[k]}</td>
              <td className="relative border-l border-border p-0">
                <TableCellInput
                  numeric
                  value={value[k].value}
                  placeholder="0"
                  disabled={disabled}
                  onChange={(v) => patch(k, { value: v.replace(/[^0-9.]/g, "") })}
                  unit={{ value: value[k].unit, options: UNITS, onChange: (u) => patch(k, { unit: u as PassMarkup["unit"] }) }}
                  aria-label={`Markup on ${LABEL[k].toLowerCase()}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SheetSection>
  );
}

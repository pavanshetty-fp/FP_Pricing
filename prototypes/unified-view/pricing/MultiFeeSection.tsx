import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { SheetSection } from "@/components/side-sheet/parts";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { rateText, type Fee } from "./fees";
import { cleanShare, type MultiFee } from "./multiFee";

/*
  MULTIPLE FEES ON ONE ORDER (Yash, 2026-12-24) — under Fee on a customer's and
  a ship-to's pricing. One table, Condition and Value: four answers, each
  edited in its cell (Yash picked it from eight layouts).

  ONLY THE FEES THAT APPLY HERE are offered: the ones under Always applied and
  Review and apply above, in that order. A fee removed there leaves the list;
  put back, it returns with its answer.
*/

interface Props {
  value: MultiFee;
  onChange: (next: MultiFee) => void;
  /** The fees that apply here. */
  fees: Fee[];
  /** On a ship-to: how many products it covers; 0 on a customer. */
  products: number;
}

const NO_LIMIT = "No limit";
const LIMITS = ["1", "2", "3", NO_LIMIT];
const TH = "px-3 py-2.5 text-left font-medium";

export function MultiFeeSection({ value, onChange, fees, products }: Props) {
  return (
    <SheetSection
      id="pricing-multiple-fees"
      title="Multiple fees on one order"
      action={<Switch checked={value.on} onCheckedChange={(on) => onChange({ ...value, on })} aria-label="Multiple fees on one order" />}
    >
      {/* THE REQUIREMENT'S LINE, VISIBLE (Yash, 2026-12-24) — UX-96 keeps such
          text behind an ⓘ; Yash is raising it with Pavan. */}
      <p className="text-sm text-muted-foreground">
        Choose what this customer pays when an order has more than one fee.
        {products > 1 && ` Applies to all ${products} products at this ship-to.`}
      </p>
      {value.on && (fees.length ? <Conditions value={value} onChange={onChange} fees={fees} /> : <p className="text-sm text-muted-foreground">No fees apply here.</p>)}
    </SheetSection>
  );
}

function Conditions({ value, onChange, fees }: Omit<Props, "products">) {
  const ordered = [...fees.filter((f) => !f.review), ...fees.filter((f) => f.review)];
  const about = Object.fromEntries(ordered.map((f) => [f.id, { label: f.name, end: rateText(f.amount) }]));
  const here = (ids: string[]) => ordered.filter((f) => ids.includes(f.id)).map((f) => f.id);
  /** Answers on fees that don't apply here now are kept as they are. */
  const keep = (ids: string[], next: string[]) => [...ids.filter((id) => !about[id]), ...next];
  const reducible = here(value.fees);
  const never = here(value.never);
  const count = (n: number, of: number) => (n ? `${n} of ${of}` : undefined);

  const rows: [string, React.ReactNode][] = [
    [
      "Can be reduced or dropped",
      /* AS MANY NAMES AS FIT, THEN "+N" — the cell never outgrows its column. */
      <SelectionTabsMultiSelect
        fill
        wide
        values={reducible}
        options={ordered.map((f) => f.id)}
        about={about}
        unitLabel="fee"
        placeholder="Select fees"
        end={count(reducible.length, ordered.length)}
        onChange={(ids) => onChange({ ...value, fees: keep(value.fees, ids), never: keep(value.never, never.filter((id) => ids.includes(id))) })}
        aria-label="Can be reduced or dropped"
      />,
    ],
    [
      "Never charged together",
      <SelectionTabsMultiSelect
        fill
        wide
        values={never}
        options={reducible}
        about={about}
        unitLabel="fee"
        placeholder="Select fees"
        end={count(never.length, reducible.length)}
        /* It takes two fees to be "together". */
        disabled={reducible.length < 2}
        onChange={(ids) => onChange({ ...value, never: keep(value.never, ids) })}
        aria-label="Never charged together"
      />,
    ],
    [
      "Most of these fees on one order",
      <SelectionTabsMultiSelect
        single
        values={[value.max === null ? NO_LIMIT : String(value.max)]}
        options={LIMITS}
        onChange={([v]) => onChange({ ...value, max: v === NO_LIMIT ? null : Number(v) })}
        aria-label="Most of these fees on one order"
      />,
    ],
    [
      "Charge for fees after the highest",
      <TableCellInput
        value={value.percent}
        placeholder="100"
        suffix="%"
        /* One fee at most leaves no others to charge. */
        disabled={value.max === 1}
        onChange={(v) => onChange({ ...value, percent: cleanShare(v) })}
        aria-label="Charge for fees after the highest (%)"
      />,
    ],
  ];

  return (
    <div data-table-variant="T2" className="overflow-hidden rounded-lg border border-border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[260px]" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Condition</th>
            <th className="border-l border-border px-3 py-2.5 text-left font-medium">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, cell]) => (
            <tr key={label} className="h-11 border-b border-border last:border-b-0">
              <td className="px-3">{label}</td>
              <td className="relative border-l border-border p-0">{cell}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

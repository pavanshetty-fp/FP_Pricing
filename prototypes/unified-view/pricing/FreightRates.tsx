import * as React from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BreakdownPopover } from "../BreakdownCard";
import { CATEGORIES } from "./seed";
import { bandTotal, fuelOf, groupText, pumpOf, rangeText, rateOf, ratesText, spanOf, type Freight } from "./freight";

const catName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
const TH = "px-3 py-2.5 text-left text-sm font-medium";

/**
 * HOW A FREIGHT'S RATES VARY (Yash, 2026-12-24) — "3 gallon ranges",
 * "2 categories": a count that opens each with its own rate (CountList's
 * pattern). A category left out has no freight, and says so.
 */
export function RatesCount({ f }: { f: Freight }) {
  const text = ratesText(f, catName);
  if (f.kind === "contract" || f.rateMode === "one") return <span className={text === "—" ? "text-muted-foreground" : undefined}>{text}</span>;
  const priced = new Set(f.groups.flatMap((g) => g.categories));
  const rows =
    f.rateMode === "gallons"
      ? f.groups.map((g, i) => ({ label: groupText(g, i, catName), value: spanOf(f, g.bands) }))
      : [
          ...f.groups.flatMap((g) => g.categories.map((c) => ({ label: catName(c), value: spanOf(f, g.bands) }))),
          ...CATEGORIES.filter((c) => !priced.has(c.id)).map((c) => ({ label: c.name, value: "No freight" })),
        ];
  return (
    <BreakdownPopover
      label={`${text}: ${f.name}`}
      trigger={text}
      card={{ title: f.name, rows }}
      className="rounded-sm text-foreground underline decoration-current/50 decoration-dotted underline-offset-4 hover:decoration-solid"
    />
  );
}

/**
 * THE FOLD-OUT (Yash, 2026-12-24; dev's Standard freight) — the mileage
 * ranges under a freight. Gallon ranges and rate groups are tabs over the one
 * table, as on the freight's own sheet.
 */
export function FreightRateTable({ f }: { f: Freight }) {
  const [tab, setTab] = React.useState(0);
  const grouped = f.rateMode !== "one";
  const ti = Math.min(tab, Math.max(0, f.groups.length - 1));
  const bands = grouped ? (f.groups[ti]?.bands ?? []) : f.bands;
  return (
    <div>
      {grouped && (
        <div className="border-b border-border px-2">
          <Tabs value={String(ti)} onValueChange={(v) => setTab(Number(v))} className="min-w-0">
            <TabsList variant="line" aria-label={`${f.name}: ${f.rateMode === "gallons" ? "gallon ranges" : "product categories"}`} className="h-11 max-w-full overflow-x-auto">
              {f.groups.map((g, i) => (
                <TabsTrigger key={i} value={String(i)}>
                  {groupText(g, i, catName)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      )}
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Mileage range</th>
            <th className={TH}>Base rate</th>
            {f.fuelOn && <th className={TH}>Fuel surcharge</th>}
            {f.pumpOn && <th className={TH}>Pump fee</th>}
            <th className={TH}>Total freight rate</th>
          </tr>
        </thead>
        <tbody>
          {bands.map((b, i) => (
            <tr key={i} className="h-11 border-b border-border tabular-nums last:border-b-0">
              <td className="px-3">{rangeText(b)}</td>
              {b.quoted ? (
                <td className="px-3 text-muted-foreground" colSpan={2 + Number(f.fuelOn) + Number(f.pumpOn)}>
                  Quoted
                </td>
              ) : (
                <>
                  <td className="px-3">{rateOf(b.base)}</td>
                  {f.fuelOn && <td className="px-3">{rateOf(fuelOf(f, b))}</td>}
                  {f.pumpOn && <td className="px-3">{rateOf(pumpOf(f, b))}</td>}
                  <td className="px-3">{rateOf(bandTotal(f, b))}</td>
                </>
              )}
            </tr>
          ))}
          {!bands.length && (
            <tr className="h-11">
              <td className="px-3 text-muted-foreground" colSpan={3 + Number(f.fuelOn) + Number(f.pumpOn)}>
                No mileage ranges
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

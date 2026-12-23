import * as React from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SheetSection } from "@/components/side-sheet/parts";
import { MODE_LABEL, PARTS, PART_LABEL, type NoticeTemplate, type Part } from "./notices";

/*
  PRICE ARTIFACTS — two versions to choose from (Yash, 2026-12-23), each a
  table, one row per artifact: a Show tick, then how it displays. An
  artifact goes in the base price or shows separately; fees and taxes, made of
  several lines, have Show individually · Show total in place of Show
  separately.

  Unticked, the whole artifact is left out of the notice, its amount included:
  its choices stay on screen, disabled, on Include in base price — where a
  tick puts it back. The tick column is named (UX-63) and left-aligned like
  every column (UX-46).

  · A — the choices are tabs.
  · B — the choices are radios.

  Both are laid out on columns as wide as their longest text, so the choices
  line up down the rows; Show total, the shortest, comes last.

  BOTH STAY for now (Yash, 2026-12-23); the switch goes once one is chosen.
*/

type Fields = Pick<NoticeTemplate, "parts" | "feeColumns" | "taxColumns">;
/** What a tab sets: total and each are both "separate", one column or many. */
type Choice = "include" | "separate" | "total" | "each";
type VersionProps = { d: Fields; set: (p: Part, c: Choice | "hide") => void };

const VERSION_NAMES = ["A", "B"] as const;
type VersionName = (typeof VERSION_NAMES)[number];

/* Kept for the visit, so every rule and template opens on the same version. */
let current: VersionName = "A";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const pickVersion = (v: VersionName) => {
  current = v;
  listeners.forEach((l) => l());
};

/** The parts made of several lines. */
const COLUMNS: Partial<Record<Part, "feeColumns" | "taxColumns">> = { fee: "feeColumns", tax: "taxColumns" };

function choiceOf(d: Fields, p: Part): Choice {
  const col = COLUMNS[p];
  if (d.parts[p] !== "separate") return "include";
  if (!col) return "separate";
  return d[col] === "each" ? "each" : "total";
}

const optionsOf = (p: Part): [Choice, string][] => [
  ["include", MODE_LABEL.include],
  ...((COLUMNS[p]
    ? [
        ["each", "Show individually"],
        ["total", "Show total"],
      ]
    : [["separate", MODE_LABEL.separate]]) as [Choice, string][]),
];

export function PriceParts<D extends Fields>({ d, setD }: { d: D; setD: (f: (x: D) => D) => void }) {
  const version = React.useSyncExternalStore(subscribe, () => current);
  const set = (p: Part, c: Choice | "hide") =>
    setD((x) => {
      const col = COLUMNS[p];
      const shown = c === "total" || c === "each";
      return {
        ...x,
        parts: { ...x.parts, [p]: shown ? "separate" : c },
        ...(col && shown ? { [col]: c === "each" ? "each" : "one" } : {}),
      };
    });
  const Choices = version === "A" ? Tabs : Radios;
  return (
    <SheetSection
      title="Price artifacts"
      flush
      action={
        <ToggleGroup type="single" variant="outline" size="sm" value={version} onValueChange={(v) => v && pickVersion(v as VersionName)} aria-label="Version">
          {VERSION_NAMES.map((v) => (
            <ToggleGroupItem key={v} value={v} aria-label={`Version ${v}`} className="px-3 text-sm font-normal data-[state=on]:font-medium">
              {v}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
    >
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className="w-24 px-4 py-2.5 text-left font-medium">Show</th>
            <th className="w-32 px-4 py-2.5 text-left font-medium">Artifact</th>
            <th className="px-4 py-2.5 text-left font-medium">Price display</th>
          </tr>
        </thead>
        <tbody>
          {PARTS.map((p) => (
            <tr key={p} className="h-12 border-b border-border last:border-b-0">
              <td className="px-4">
                <Checkbox checked={d.parts[p] !== "hide"} onCheckedChange={(v) => set(p, v ? "include" : "hide")} aria-label={`Show ${PART_LABEL[p]}`} className="block" />
              </td>
              <td className={`px-4 ${d.parts[p] === "hide" ? "text-muted-foreground" : ""}`}>{PART_LABEL[p]}</td>
              <td className="px-4">
                <Choices d={d} set={set} p={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SheetSection>
  );
}

type RowProps = VersionProps & { p: Part };

function Tabs({ d, set, p }: RowProps) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" disabled={d.parts[p] === "hide"} value={choiceOf(d, p)} onValueChange={(v) => v && set(p, v as Choice)} aria-label={PART_LABEL[p]} className={`grid w-fit ${COLUMNS[p] ? "grid-cols-[8.5rem_7.5rem_5.25rem]" : "grid-cols-[8.5rem_7.5rem]"}`}>
      {optionsOf(p).map(([v, text]) => (
        <ToggleGroupItem key={v} value={v} className="h-7 w-full px-2 text-xs text-muted-foreground data-[state=on]:text-foreground">
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function Radios({ d, set, p }: RowProps) {
  const off = d.parts[p] === "hide";
  return (
    <RadioGroup disabled={off} value={choiceOf(d, p)} onValueChange={(v) => set(p, v as Choice)} aria-label={PART_LABEL[p]} className="grid grid-cols-[9.75rem_8.5rem_6rem] gap-x-8">
      {optionsOf(p).map(([v, text]) => (
        <label key={v} className="flex items-center gap-2 whitespace-nowrap">
          <RadioGroupItem value={v} />
          <span className={off ? "opacity-50" : ""}>{text}</span>
        </label>
      ))}
    </RadioGroup>
  );
}

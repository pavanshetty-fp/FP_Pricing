import * as React from "react";
import { HangingAdd } from "../HangingAdd";
import { SelectionTabsMultiSelect, type SelectionTabsMultiSelectProps } from "./SelectionTabsMultiSelect";

/*
  THE PLUS THAT TAKES SEVERAL (Yash, 2026-12-23) — on a table whose first
  column is picked from a list, the hanging add opens that list as checkboxes;
  Apply makes each pick a row of its own (DS §10f "Picking several makes
  rows"). What another row holds shows ticked and locked. With nothing left to
  add it is not rendered (UX-65).
*/
export function HangingPick({
  label,
  options,
  taken = [],
  disabled,
  onPick,
  ...list
}: {
  /** "Add customer" — singular (UX-65). */
  label: string;
  options: string[];
  /** On another row already. */
  taken?: string[];
  disabled?: boolean;
  onPick: (picked: string[]) => void;
} & Pick<SelectionTabsMultiSelectProps, "unitLabel" | "allOption" | "about" | "wide" | "emptyText" | "noBulk">) {
  const add = React.useRef<HTMLButtonElement>(null);
  const made = React.useRef(0);
  /* THE CURSOR GOES TO THE FIRST NEW ROW (§10f "Rows") — past the column just
     picked, to the next thing to answer. The cells' own `autoFocus` would open
     on the pick already made. */
  const toNewRow = () => {
    let box = add.current?.parentElement ?? null;
    while (box && !box.querySelector("table")) box = box.parentElement;
    const rows = [...(box?.querySelectorAll<HTMLTableRowElement>("table > tbody > tr") ?? [])];
    const next = rows.at(-made.current)?.querySelector<HTMLElement>("td:nth-child(n + 2) :is(button, input):not(:disabled)");
    (next ?? add.current)?.focus();
  };
  if (options.every((o) => taken.includes(o))) return null;
  return (
    <SelectionTabsMultiSelect
      {...list}
      values={[]}
      options={options}
      unavailable={taken}
      disabled={disabled}
      onChange={(picked) => {
        made.current = picked.length;
        if (picked.length) onPick(picked);
      }}
      focusAfter={toNewRow}
      trigger={<HangingAdd ref={add} label={label} disabled={disabled} />}
    />
  );
}

/** The rows with the picks added; a row nobody filled in gives way to them. */
export const addPicked = <T,>(rows: T[], blank: (r: T) => boolean, picked: T[]): T[] => [...rows.filter((r) => !blank(r)), ...picked];

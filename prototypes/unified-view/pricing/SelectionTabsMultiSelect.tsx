import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/*
  SELECTION TABS — Iteration A (Yash, 2026-12-09; PM feedback from UAT: "we
  can't tell what is selected"). Pricing-only, on Tax setup and Freight setup;
  the shared TableCellMultiSelect is untouched. Built from the DS's own parts —
  the same cell, Popover, Command, Checkbox and Apply — so it reads as that cell.

  · THE CELL names what is picked: one or two names, then "+N" as plain text.
  · THE LIST has tabs — All · Selected · Unselected, with counts — in the DS's
    dropdown-tab style, at the fixed height tabs take (Pavan, 2026-10-29). They
    show only once something is ticked; it always opens on All.
  · A TAB'S ROWS ARE FIXED WHILE IT IS OPEN: unticking on Selected leaves the
    row in place until the tab changes; the counts move at once.
  · SELECT ALL SHOWN acts on the tab and the search together.
  · Ticks are a draft; Apply commits; closing without it changes nothing.
*/

type Tab = "all" | "sel" | "not";

export interface SelectionTabsMultiSelectProps {
  values: string[];
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  /** One option's noun — "ship-to", "county". */
  unitLabel?: string;
  /** "All …" — every option, now and later; ticked alone (as the DS cell). */
  allOption?: string;
  /** Taken on another row (UX-103): listed under All, ticked, not selectable,
   *  and left out of the counts. Vendor pricing's vendors (2026-12-16). */
  unavailable?: string[];
  onChange: (next: string[]) => void;
  autoFocus?: boolean;
  "aria-label"?: string;
  /** A ROW PICKER (picking makes rows, FPDS §10f; Contracts 2026-12-21): the cell
   *  shows its own row's value, not the summary; "" shows the placeholder. */
  display?: string;
}

const plural = (w: string) => (w.endsWith("y") ? `${w.slice(0, -1)}ies` : w.endsWith("s") ? w : `${w}s`);

/** One or two names, then how many more. */
function summarise(values: string[], options: string[], allOption: string | undefined, placeholder: string, unit: string) {
  if (!values.length) return { lead: placeholder, more: 0, empty: true };
  if (allOption && values.includes(allOption)) return { lead: allOption, more: 0 };
  if (values.length === 1) return { lead: values[0], more: 0 };
  if (options.length && values.length === options.length) return { lead: `All ${options.length} ${plural(unit)}`, more: 0 };
  return { lead: values.slice(0, 2).join(", "), more: Math.max(0, values.length - 2) };
}

const TABBED_HEIGHT = "h-[calc(400px*var(--fp-scale))]";

export function SelectionTabsMultiSelect({
  values,
  options,
  placeholder = "Select",
  disabled,
  unitLabel = "option",
  allOption,
  unavailable,
  onChange,
  autoFocus,
  "aria-label": ariaLabel,
  display,
}: SelectionTabsMultiSelectProps) {
  const taken = new Set(unavailable ?? []);
  const free = taken.size ? options.filter((o) => !taken.has(o)) : options;
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<string[]>(values);
  const [tab, setTab] = React.useState<Tab>("all");
  const [view, setView] = React.useState<string[] | null>(null);
  const [q, setQ] = React.useState("");

  const allPicked = (d: string[]) => !!allOption && d.includes(allOption);
  /* "ALL …" STANDS ALONE — ticked, it is the only tick; the rows stay clear. */
  const isOn = (d: string[], o: string) => d.includes(o);
  /** The rows a tab holds, fixed at the moment it opens. */
  /* With "All …" ticked, Selected holds that one row and Unselected is empty. */
  const freeze = (t: Tab, d: string[]) => (t === "all" ? null : allPicked(d) ? [] : free.filter((o) => isOn(d, o) === (t === "sel")));
  const go = (t: Tab, d = draft) => {
    setTab(t);
    setView(freeze(t, d));
    setQ("");
  };

  const selN = allPicked(draft) ? free.length : free.filter((o) => draft.includes(o)).length;
  const tabs: [Tab, string, number][] = [
    ["all", "All", free.length],
    ["sel", "Selected", selN],
    ["not", "Unselected", free.length - selN],
  ];
  /* TABS IN EVERY STATE (Yash, 2026-12-09). */
  const cur: Tab = tab;
  const base = view ?? options;
  const listed = q ? base.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : base;
  /* The bulk row and the ticks act on what can be picked; taken rows sit last. */
  const shown = listed.filter((o) => !taken.has(o));
  const shownTaken = listed.filter((o) => taken.has(o));
  const allShownOn = shown.length > 0 && shown.every((o) => isOn(draft, o));
  const withAllRow = !!allOption && !q && (cur === "all" || (cur === "sel" && allPicked(draft)));
  /* SELECT / UNSELECT ALL SHOWN is the list's first row wherever "All …" is not. */
  const bulkRow = !withAllRow && shown.length > 0;
  /* THE BULK ROW READS LIKE "ALL …" (Yash, 2026-12-10). Selected: "Unselect all
     shown", an action, never ticked. All and Unselected: "Select all shown" —
     with every shown row picked it is the only tick; the rows stay clear. */
  const bulkOff = cur === "sel";
  const bulkOn = bulkRow && !bulkOff && allShownOn;
  const looksOn = (o: string) => !bulkOn && isOn(draft, o);

  const toggle = (opt: string) =>
    setDraft((d) => {
      if (opt === allOption) return d.includes(opt) ? [] : [opt];
      /* A single tick replaces "Select all shown" — it becomes the one picked of those shown. */
      if (bulkOn) return [...d.filter((v) => !shown.includes(v)), opt];
      /* A single tick replaces "All …". */
      const from = allPicked(d) ? [] : d;
      return from.includes(opt) ? from.filter((v) => v !== opt) : [...from, opt];
    });
  const setShown = (on: boolean) =>
    setDraft((d) => {
      const from = allPicked(d) ? [] : d;
      return on ? [...from, ...shown.filter((o) => !from.includes(o))] : from.filter((o) => !shown.includes(o));
    });

  const s = display !== undefined ? { lead: display || placeholder, more: 0, empty: !display } : summarise(values, options, allOption, placeholder, unitLabel);

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setDraft(values);
          go("all", values);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          className={cn(
            "absolute inset-0 flex items-center justify-between gap-2 px-3 text-left transition-colors outline-none",
            "hover:bg-accent focus-visible:bg-fp-surface-1a focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
            disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("truncate text-sm", s.empty ? "text-muted-foreground" : "text-foreground")}>{s.lead}</span>
            {s.more > 0 && <span className="shrink-0 text-sm text-foreground">+{s.more}</span>}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        {/* TABS MEAN A FIXED HEIGHT (Pavan, 2026-10-29) — the list scrolls inside. */}
        <Command
          shouldFilter={false}
          /* Dividers under search and tabs and over the footer — spacing does the rest. */
          className={cn(TABBED_HEIGHT, "[&_[data-slot=command-input-wrapper]]:h-11")}
        >
          <CommandInput placeholder="Search..." value={q} onValueChange={setQ} />
          {(
          <div role="tablist" aria-label="Show" className="flex gap-1 overflow-x-auto border-b border-border px-2">
            {tabs.map(([t, label, n]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => go(t)}
                className={cn(
                  "-mb-px border-b-2 px-2 py-2.5 text-xs whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                  tab === t ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
                <span className="ml-1 font-normal text-muted-foreground">{n}</span>
              </button>
            ))}
          </div>
          )}
          <CommandList className="max-h-none min-h-0 flex-1 px-1 py-1">
            {listed.length === 0 && !withAllRow ? (
              /* An empty list names its cause (IX-68). */
              <p className="py-6 text-center text-sm text-muted-foreground">
                {q ? "No matches." : cur === "sel" ? "Nothing selected." : cur === "not" ? "Everything is selected." : "No options."}
              </p>
            ) : (
              <CommandGroup>
                {withAllRow && (
                  <CommandItem
                    value={allOption}
                    onSelect={() => toggle(allOption!)}
                    aria-checked={allPicked(draft)}
                    className={cn(allPicked(draft) && "bg-muted/50")}
                    icon={<Checkbox checked={allPicked(draft)} className="pointer-events-none" tabIndex={-1} />}
                  >
                    <span className="flex-1 truncate">{allOption}</span>
                  </CommandItem>
                )}
                {bulkRow && (
                  <CommandItem
                    value="__bulk"
                    onSelect={() => setShown(bulkOff ? false : !bulkOn)}
                    aria-checked={bulkOn}
                    className={cn(bulkOn && "bg-muted/50")}
                    icon={<Checkbox checked={bulkOn} className="pointer-events-none" tabIndex={-1} />}
                  >
                    <span className="flex-1 truncate">{bulkOff ? "Unselect all shown" : "Select all shown"}</span>
                  </CommandItem>
                )}
                {shown.map((opt) => (
                  <CommandItem
                    key={opt}
                    value={opt}
                    onSelect={() => toggle(opt)}
                    aria-checked={looksOn(opt)}
                    className={cn(looksOn(opt) && "bg-muted/50")}
                    icon={<Checkbox checked={looksOn(opt)} className="pointer-events-none" tabIndex={-1} />}
                  >
                    <span className="flex-1 truncate">{opt}</span>
                  </CommandItem>
                ))}
                {shownTaken.map((opt) => (
                  <CommandItem
                    key={opt}
                    value={opt}
                    disabled
                    aria-checked
                    icon={<Checkbox checked className="pointer-events-none" tabIndex={-1} />}
                  >
                    <span className="flex-1 truncate">{opt}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5">
          <span className="text-xs text-muted-foreground">
            {selN} of {free.length} selected
          </span>
          <Button
            size="sm"
            onClick={() => {
              onChange(allPicked(draft) ? [allOption!] : free.filter((o) => draft.includes(o)));
              setOpen(false);
            }}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

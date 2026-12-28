import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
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
    dropdown-tab style; the list hugs its options, up to 400px, then scrolls. They
    show only once something is ticked; it always opens on All.
  · WHAT IS PICKED SITS ON TOP of All as it opens (Yash, 2026-12-22), under
    the bulk row; each group keeps the list's own order.
  · A TAB'S ROWS ARE FIXED WHILE IT IS OPEN: unticking on Selected leaves the
    row in place until the tab changes; the counts move at once.
  · SELECT ALL SHOWN acts on the tab and the search together.
  · Ticks are a draft; Apply commits; closing without it changes nothing.
*/

type Tab = "all" | "sel" | "not" | `kind:${number}`;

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
  /** AS MANY NAMES AS FIT, THEN "+N" (Yash, 2026-12-22) — for a wide form
   *  field; table cells keep "one or two names, then +N". */
  fill?: boolean;
  /** WHAT AN OPTION READS AS, when options are ids (Contracts, 2026-12-22): its
   *  name, its value at the right edge (`end`), and the lines under it — a ship-to's address, an asset's ship-to and
   *  equipment. Names can repeat; ids don't. Search covers all of it. */
  about?: Record<string, { label: string; lines?: string[]; end?: string }>;
  /** CUSTOM VALUE, PINNED AT THE BOTTOM (Yash, 2026-12-22): always in sight
   *  while the list scrolls above it. Picking it replaces the rest and closes;
   *  its amount is typed beside the field. Picking it again takes it off. */
  custom?: { on: boolean; onToggle: () => void };
  /** What the pick comes to — "$0.2700" — at the field's right edge. */
  end?: string;
  /** ONE PICK: no ticks or tabs; choosing applies and closes. `clearLabel`
   *  ("No freight") heads the list while something is picked. */
  single?: boolean;
  clearLabel?: string;
  /** ONE PICK FROM SEVERAL KINDS (Yash, 2026-12-28) — a tab per kind after All:
   *  origin groups, terminals, bulk plants. With `single` only. */
  kinds?: { label: string; options: string[] }[];
  /** AN OPTION INSIDE ANOTHER (Yash, 2026-12-28) — a county's state. Ticking
   *  the state unticks its counties; ticking a county unticks its state. */
  parentOf?: (option: string) => string | undefined;
  /** A ROW PICKER (picking makes rows, FPDS §10f): the cell shows its own
   *  row's value, not the summary; "" shows the placeholder. */
  display?: string;
  /** Why the list has nothing to offer. */
  /** A wider list, for options with a second line and a value. */
  wide?: boolean;
  emptyText?: string;
  /** The field that opens the list, when it isn't the cell — chips in a box
   *  (a notice rule's holidays, 2026-12-23). */
  trigger?: React.ReactElement;
  /** No "All …" row: each option is picked by itself (a notice rule's customers, 2026-12-24). */
  noBulk?: boolean;
  /** Takes the cursor once a pick is applied and the list has closed. */
  focusAfter?: () => void;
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

/** THE LIST IS BUILT ONLY WHILE IT IS OPEN (2026-12-23) — a closed cell used to
 *  make every one of its rows on each keystroke in the sheet. */
export const WhileOpen = ({ children }: { children: () => React.ReactElement }) => children();
/** Rows drawn at a time; scrolling near the end draws the next ones. */
const PAGE = 60;

const LIST_HEIGHT = "h-auto max-h-[calc(400px*var(--fp-scale))]";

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
  fill,
  about,
  custom,
  end,
  single,
  clearLabel,
  kinds,
  parentOf,
  display,
  wide,
  emptyText = "No options.",
  trigger,
  focusAfter,
  noBulk,
}: SelectionTabsMultiSelectProps) {
  const nameOf = (o: string) => about?.[o]?.label ?? o;
  const named = values.map(nameOf);
  const hay = (o: string) => [nameOf(o), ...(about?.[o]?.lines ?? []), about?.[o]?.end ?? ""].join(" ").toLowerCase();
  const text = (o: string) =>
    about?.[o] ? (
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate" title={about[o].label}>
            {about[o].label}
          </span>
          {about[o].end && <span className="shrink-0 tabular-nums text-muted-foreground">{about[o].end}</span>}
        </span>
        {/* ONE LINE, PARTED BY DOTS (Yash, 2026-12-22 — an asset's stacked lines). */}
        {!!about[o].lines?.length && (
          <span className="truncate text-xs text-muted-foreground" title={about[o].lines.join(" · ")}>
            {about[o].lines.join(" · ")}
          </span>
        )}
      </span>
    ) : (
      <span className="flex-1 truncate">{o}</span>
    );
  const boxRef = React.useRef<HTMLSpanElement>(null);
  const [fits, setFits] = React.useState(2);
  React.useLayoutEffect(() => {
    const el = boxRef.current;
    if (!fill || !el || named.length < 2) return;
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    const measure = () => {
      ctx.font = getComputedStyle(el).font;
      const room = el.clientWidth;
      let k = named.length;
      for (; k > 1; k--) {
        const more = named.length - k;
        if (ctx.measureText(named.slice(0, k).join(", ")).width + (more ? ctx.measureText(` +${more}`).width + 8 : 0) <= room) break;
      }
      setFits(k);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill, named.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const taken = new Set(unavailable ?? []);
  const free = taken.size ? options.filter((o) => !taken.has(o)) : options;
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<string[]>(values);
  const [tab, setTab] = React.useState<Tab>("all");
  const [view, setView] = React.useState<string[] | null>(null);
  const [q, setQ] = React.useState("");
  const [drawn, setDrawn] = React.useState(PAGE);
  /* HUGS ITS OPTIONS, up to 400px (Yash, 2026-12-22) — a short list leaves no
     empty space; it keeps the height it opened at as tabs and search change. */
  const cmdRef = React.useRef<HTMLDivElement>(null);
  const [minH, setMinH] = React.useState<number | undefined>(undefined);
  const hold = () => setMinH(cmdRef.current?.offsetHeight);
  const toAmount = React.useRef(false);
  const applied = React.useRef(false);

  const allPicked = (d: string[]) => !!allOption && d.includes(allOption);
  /* "ALL …" STANDS ALONE — ticked, it is the only tick; the rows stay clear. */
  const isOn = (d: string[], o: string) => d.includes(o);
  /** The rows a tab holds, fixed at the moment it opens. */
  /* With "All …" ticked, Selected holds that one row and Unselected is empty. */
  const kindOf = (t: Tab) => (t.startsWith("kind:") ? kinds?.[Number(t.slice(5))] : undefined);
  const freeze = (t: Tab, d: string[]) => (kindOf(t) ? options.filter((o) => kindOf(t)!.options.includes(o)) : t === "all" ? [...options.filter((o) => isOn(d, o)), ...options.filter((o) => !isOn(d, o))] : allPicked(d) ? [] : free.filter((o) => isOn(d, o) === (t === "sel")));
  const go = (t: Tab, d = draft) => {
    setTab(t);
    setView(freeze(t, d));
    setQ("");
    setDrawn(PAGE);
  };

  const selN = allPicked(draft) ? free.length : free.filter((o) => draft.includes(o)).length;
  const tabs: [Tab, string, number][] = [
    ["all", "All", free.length],
    ...(kinds
      ? kinds.map((k, i): [Tab, string, number] => [`kind:${i}`, k.label, k.options.length])
      : ([["sel", "Selected", selN], ["not", "Unselected", free.length - selN]] as [Tab, string, number][])),
  ];
  /* TABS IN EVERY STATE (Yash, 2026-12-09). */
  const cur: Tab = tab;
  const base = view ?? options;
  const listed = q ? base.filter((o) => hay(o).includes(q.trim().toLowerCase())) : base;
  /* The bulk row and the ticks act on what can be picked; taken rows sit last. */
  const shown = listed.filter((o) => !taken.has(o));
  const shownTaken = listed.filter((o) => taken.has(o));
  const allShownOn = shown.length > 0 && shown.every((o) => isOn(draft, o));
  const withAllRow = !!allOption && !q && (cur === "all" || (cur === "sel" ? allPicked(draft) : shown.length > 0));
  /* THE BULK ROW is the list's first row wherever "All …" is not. */
  const bulkRow = !single && !withAllRow && shown.length > 0 && (!noBulk || cur === "sel");
  /* THE BULK ROW READS LIKE "ALL …" (Yash, 2026-12-10). It names what
     it picks (Yash, 2026-12-23): "All products", and "All products shown" while
     a search narrows the list. Selected: "Unselect all products", an action,
     never ticked. All and Unselected: with every shown row picked it is the only tick; the rows stay clear. */
  const bulkOff = cur === "sel";
  const bulkOn = bulkRow && !bulkOff && allShownOn;
  const looksOn = (o: string) => !bulkOn && isOn(draft, o);

  const pickOne = (next: string[]) => {
    onChange(next);
    setOpen(false);
  };
  const apply = () => {
    applied.current = draft.length > 0;
    /* Nothing ticked over a custom value leaves it as it is. */
    if (!(custom?.on && !draft.length)) onChange(allPicked(draft) ? [allOption!] : free.filter((o) => draft.includes(o)));
    setOpen(false);
  };
  const toggle = (opt: string) => {
    if (single) return pickOne([opt]);
    setDraft((d) => {
      if (opt === allOption) return d.includes(opt) ? [] : [opt];
      /* A single tick replaces the bulk row — it becomes the one picked of those shown. */
      if (bulkOn) return [...d.filter((v) => !shown.includes(v)), opt];
      /* A single tick replaces "All …". */
      const from = allPicked(d) ? [] : d;
      if (from.includes(opt)) return from.filter((v) => v !== opt);
      return [...(parentOf ? from.filter((v) => v !== parentOf(opt) && parentOf(v) !== opt) : from), opt];
    });
  };
  const setShown = (on: boolean) =>
{
    setDraft((d) => {
      const from = allPicked(d) ? [] : d;
      return on ? [...from, ...shown.filter((o) => !from.includes(o))] : from.filter((o) => !shown.includes(o));
    });
  };

  const sum = display !== undefined ? { lead: display || placeholder, more: 0, empty: !display } : custom?.on ? { lead: "Custom value", more: 0 } : summarise(named, options, allOption, placeholder, unitLabel);
  const s = fill && display === undefined && !custom?.on && named.length > 1 && named.length < options.length && !(allOption && values.includes(allOption)) ? { ...sum, lead: named.slice(0, Math.min(fits, named.length)).join(", "), more: Math.max(0, named.length - fits) } : sum;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setDraft(values);
          setMinH(undefined);
          go("all", values);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        {trigger ?? <button
          type="button"
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          className={cn(
            "absolute inset-0 flex items-center justify-between gap-2 px-3 text-left transition-colors outline-none",
            "hover:bg-accent focus-visible:bg-fp-surface-1a focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
            disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
          )}
        >
          <span ref={boxRef} className={cn("flex min-w-0 items-center gap-2", fill && "flex-1")}>
            <span className={cn("truncate text-sm", s.empty ? "text-muted-foreground" : "text-foreground")}>{s.lead}</span>
            {s.more > 0 && <span className="shrink-0 text-sm text-foreground">+{s.more}</span>}
          </span>
          {end && <span className="ml-auto shrink-0 text-sm tabular-nums text-muted-foreground">{end}</span>}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn("p-0", wide ? "w-96" : "w-80")}
        onCloseAutoFocus={(e) => {
          /* Custom value hands the cursor to its amount, not back to the field. */
          if (applied.current && focusAfter) {
            applied.current = false;
            e.preventDefault();
            focusAfter();
            return;
          }
          if (!toAmount.current) return;
          toAmount.current = false;
          e.preventDefault();
        }}
      >
        <WhileOpen>{() => (<>
        <Command
          ref={cmdRef}
          style={{ minHeight: minH }}
          shouldFilter={false}
          /* ONE PAIR OF EDGES (Yash, 2026-12-22): search, tabs, ticks, values,
             Custom value and footer all start and end 12px in. Short of room,
             only the list gives way — it scrolls; the rest keeps its height. */
          className={cn(LIST_HEIGHT, "[&_[data-slot=command-input-wrapper]]:h-10 [&_[data-slot=command-input-wrapper]]:shrink-0")}
        >
          <CommandInput placeholder="Search..." value={q}
            onValueChange={(v) => {
              hold();
              setQ(v);
              setDrawn(PAGE);
            }}
          />
          {(!single || kinds) && (
          <div role="tablist" aria-label="Show" className="flex shrink-0 gap-1 border-b border-border px-1">
            {tabs.map(([t, label, n]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  hold();
                  go(t);
                }}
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
          <CommandList
            className="max-h-none min-h-0 flex-1 p-1"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (drawn < listed.length && el.scrollTop + el.clientHeight > el.scrollHeight - 400) setDrawn((n) => n + PAGE);
            }}
          >
            {listed.length === 0 && !withAllRow ? (
              /* An empty list names its cause (IX-68). */
              <p className="py-6 text-center text-sm text-muted-foreground">
                {q ? "No matches." : cur === "sel" ? "Nothing selected." : cur === "not" ? "Everything is selected." : emptyText}
              </p>
            ) : (
              <CommandGroup className="p-0">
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
                {single && clearLabel && values.length > 0 && !q && (
                  <CommandItem value="__clear" onSelect={() => pickOne([])}>
                    <span className="flex-1 truncate text-muted-foreground">{clearLabel}</span>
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
                    <span className="flex-1 truncate">{`${bulkOff ? "Unselect all" : "All"} ${plural(unitLabel)}${q ? " shown" : ""}`}</span>
                  </CommandItem>
                )}
                {shown.slice(0, drawn).map((opt) => (
                  <CommandItem
                    key={opt}
                    value={opt}
                    onSelect={() => toggle(opt)}
                    aria-checked={looksOn(opt)}
                    className={cn(looksOn(opt) && "bg-muted/50")}
                    /* One pick: its check stands at the right (FPDS select), so names start at the edge. */
                    selected={single && values.length ? looksOn(opt) : undefined}
                  >
                    {/* Beside the text, not the item's icon slot — that slot holds values 8px off the edge. */}
                    {!single && <Checkbox checked={looksOn(opt)} className="pointer-events-none" tabIndex={-1} />}
                    {text(opt)}
                  </CommandItem>
                ))}
                {shownTaken.slice(0, Math.max(0, drawn - shown.length)).map((opt) => (
                  <CommandItem
                    key={opt}
                    value={opt}
                    disabled
                    aria-checked
                    icon={<Checkbox checked className="pointer-events-none" tabIndex={-1} />}
                  >
                    {text(opt)}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        {custom && (
          <div className="shrink-0 border-t border-border p-1">
            <button
              type="button"
              aria-pressed={custom.on}
              onClick={() => {
                toAmount.current = !custom.on;
                custom.onToggle();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <span className="flex-1 truncate">Add a custom value</span>
              {custom.on && <Check className="size-4 shrink-0 text-foreground" />}
            </button>
          </div>
        )}
        {!single && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {selN} of {free.length} selected
          </span>
          <Button
            size="sm"
            onClick={apply}
          >
            Apply
          </Button>
        </div>
        )}
        </>)}</WhileOpen>
      </PopoverContent>
    </Popover>
  );
}

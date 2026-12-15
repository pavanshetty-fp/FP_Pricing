import * as React from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { TIMES, timeLabel } from "./fees";
import { DAY_PRESETS, WEEKDAY_NAME, WEEK_ORDER, daysLabel } from "./notices";

/*
  A NOTICE RULE'S SCHEDULE CELLS (Yash, 2026-12-15) — the Days and Send
  times cells of When to send. They are the shared table cells
  (`TableCellSelect`, `TableCellMultiSelect`) with one thing each that those
  don't do, built from the same parts and the same trigger:

  - DAYS: Weekdays, Weekends, All days pick and close; Custom opens the
    days of the week in the same list, none ticked, and Apply takes them.
  - SEND TIMES: the half-hour list, and a time of your own under it.

  Shared-cell candidates — raise with Pavan before they move to
  src/components/form-layout.
*/

const TRIGGER =
  "absolute inset-0 flex items-center justify-between gap-2 px-3 text-left transition-colors outline-none hover:bg-accent focus-visible:bg-fp-surface-1a focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";

function Trigger({ label, empty, ...rest }: { label: string; empty: boolean } & React.ComponentPropsWithoutRef<"button">) {
  return (
    <button type="button" className={TRIGGER} {...rest}>
      <span className={cn("truncate text-sm", empty ? "text-muted-foreground" : "text-foreground")}>{label}</span>
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** Which preset a set of days is, if any. */
export const presetOf = (days: number[]) => Object.entries(DAY_PRESETS).find(([, p]) => p.join() === [...days].sort().join())?.[0];

export function DaysCell({
  days,
  custom,
  taken,
  autoFocus,
  "aria-label": ariaLabel,
  onChange,
}: {
  days: number[];
  custom?: boolean;
  /** Days another row has, by day → that row's label. */
  taken: Map<number, string>;
  autoFocus?: boolean;
  "aria-label": string;
  onChange: (days: number[], custom: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<"preset" | "custom">("preset");
  const [draft, setDraft] = React.useState<number[]>([]);
  const [tried, setTried] = React.useState(false);
  const preset = custom ? undefined : presetOf(days);
  const label = !days.length ? "Select days" : (preset ?? daysLabel(days));
  const clash = (p: number[]) => p.find((d) => taken.has(d));

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          const isCustom = !!days.length && !preset;
          setMode(isCustom ? "custom" : "preset");
          setDraft(isCustom ? days : []);
          setTried(false);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Trigger label={label} empty={!days.length} aria-label={ariaLabel} autoFocus={autoFocus} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandList>
            <CommandGroup>
              {Object.entries(DAY_PRESETS).map(([k, p]) => {
                const c = clash(p);
                const item = (
                  <CommandItem
                    key={k}
                    value={k}
                    disabled={c !== undefined}
                    onSelect={() => {
                      onChange(p, false);
                      setOpen(false);
                    }}
                  >
                    <span className="flex-1 truncate">{k}</span>
                    {mode === "preset" && preset === k && <Check aria-hidden className="size-4 shrink-0 text-foreground" />}
                  </CommandItem>
                );
                return c === undefined ? item : (
                  <div key={k} title={`${WEEKDAY_NAME[c]} is in ${taken.get(c)}`}>
                    {item}
                  </div>
                );
              })}
              <CommandItem
                value="Custom"
                onSelect={() => {
                  if (mode !== "custom") setDraft([]);
                  setMode("custom");
                }}
              >
                <span className="flex-1 truncate">Custom</span>
                {mode === "custom" && <Check aria-hidden className="size-4 shrink-0 text-foreground" />}
              </CommandItem>
            </CommandGroup>
            {mode === "custom" && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  {WEEK_ORDER.map((d) => {
                    const on = draft.includes(d);
                    const item = (
                      <CommandItem
                        key={d}
                        value={WEEKDAY_NAME[d]}
                        disabled={taken.has(d)}
                        aria-checked={on}
                        onSelect={() => setDraft((x) => (on ? x.filter((v) => v !== d) : [...x, d]))}
                        icon={<Checkbox checked={on} className="pointer-events-none" tabIndex={-1} />}
                      >
                        <span className="flex-1 truncate">{WEEKDAY_NAME[d]}</span>
                      </CommandItem>
                    );
                    return taken.has(d) ? (
                      <div key={d} title={`In ${taken.get(d)}`}>
                        {item}
                      </div>
                    ) : (
                      item
                    );
                  })}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
        {mode === "custom" && (
          <div className="flex items-center justify-between gap-2 border-t border-border p-2">
            <span className={cn("text-xs", tried && !draft.length ? "text-destructive" : "text-muted-foreground")}>
              {tried && !draft.length ? "Pick at least one day" : `${draft.length} selected`}
            </span>
            <Button
              size="sm"
              onClick={() => {
                setTried(true);
                if (!draft.length) return;
                onChange([...draft].sort(), true);
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function TimesCell({ times, "aria-label": ariaLabel, onChange }: { times: string[]; "aria-label": string; onChange: (times: string[]) => void }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<string[]>(times);
  const [other, setOther] = React.useState("");
  const otherRef = React.useRef<HTMLInputElement>(null);
  const options = [...new Set([...TIMES, ...times, ...draft])].sort();
  const toggle = (t: string) => setDraft((x) => (x.includes(t) ? x.filter((v) => v !== t) : [...x, t]));
  const add = () => {
    if (!other) return otherRef.current?.focus();
    setDraft((x) => (x.includes(other) ? x : [...x, other]));
    setOther("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setDraft(times);
          setOther("");
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Trigger label={times.length ? [...times].sort().map(timeLabel).join(", ") : "Select times"} empty={!times.length} aria-label={ariaLabel} title={times.map(timeLabel).join(", ") || undefined} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Search…" />
          <CommandList>
            <CommandEmpty>No times.</CommandEmpty>
            <CommandGroup>
              {options.map((t) => (
                <CommandItem
                  key={t}
                  value={timeLabel(t)}
                  aria-checked={draft.includes(t)}
                  onSelect={() => toggle(t)}
                  icon={<Checkbox checked={draft.includes(t)} className="pointer-events-none" tabIndex={-1} />}
                >
                  <span className="flex-1 truncate">{timeLabel(t)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        <div className="flex items-center gap-2 border-t border-border p-2">
          <Input
            ref={otherRef}
            type="time"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            aria-label="Other time"
            className="h-8 flex-1"
          />
          <Button variant="outline" size="sm" onClick={add}>
            <Plus />
            Add
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border p-2">
          <span className="text-xs text-muted-foreground">{draft.length} selected</span>
          <Button
            size="sm"
            onClick={() => {
              onChange([...draft].sort());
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

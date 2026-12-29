import * as React from "react";
import { Check, ChevronDown, Link2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Pill } from "@/components/ui/pill";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { cn } from "@/lib/utils";
import {
  NO_MARGIN,
  cleanMargin,
  isPercentMargin,
  isTemplate,
  isUnusualMargin,
  marginOf,
  marginRate,
  marginSaid,
  marginStateOf,
  marginText,
  templateRate,
  type ConfigRow,
  type EntityMap,
} from "./changeLog";
import { metaOf, useChangeLog } from "./changeLogStore";
import { perGal } from "./pricingConfig";
import { VENDOR_RATE_ID } from "./vendorPricing";

/*
  ONE MARGIN CONTROL, EVERYWHERE (PRI-265, Yash 2026-12-29). Typing is the way
  in — $/gal, or % from its unit; a template from Pricing setup › Margin is the
  second act in the same field. A linked template shows its name and rate;
  typing over it unlinks this one only. Emptied is Not set, never $0.00.
  $10 or more a gallon is held until it is confirmed.
*/

const UNITS = ["$/gal", "%"] as const;

function useMargin(value: string, onChange: (v: string) => void) {
  const { entityMap: ents } = useChangeLog();
  const linked = isTemplate(value) ? ents.get(value) : undefined;
  const [held, setHeld] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(false);
  /* What it was before this visit — what an unconfirmed value leaves in place. */
  const start = React.useRef(value);
  /* The unit picked while the field is still empty. */
  const [emptyUnit, setEmptyUnit] = React.useState<string>("$/gal");
  const now = held ?? value;
  const unit = now && !linked ? (isPercentMargin(now) ? "%" : "$/gal") : emptyUnit;
  const put = (v: string, ask = false) => {
    if (isUnusualMargin(v)) {
      onChange(start.current);
      setHeld(v);
      if (ask) setAsking(true);
      return;
    }
    setHeld(null);
    onChange(v);
  };
  return {
    linked,
    unit,
    /** The figure in the field: the typed number, or the template's name. */
    shown: linked && held === null ? linked.name : now.replace("%", ""),
    held,
    asking,
    type: (raw: string) => {
      const n = cleanMargin(raw);
      put(n ? `${n}${unit === "%" ? "%" : ""}` : "");
    },
    setUnit: (u: string) => {
      setEmptyUnit(u);
      const n = linked ? "" : now.replace("%", "");
      if (n) put(`${n}${u === "%" ? "%" : ""}`, true);
    },
    link: (id: string) => {
      setHeld(null);
      onChange(id);
    },
    focus: () => {
      if (held === null) start.current = value;
    },
    settle: () => {
      if (held !== null) setAsking(true);
    },
    confirm: () => {
      if (held !== null) onChange(held);
      start.current = held ?? value;
      setHeld(null);
      setAsking(false);
    },
    drop: () => {
      setHeld(null);
      setAsking(false);
    },
  };
}
type Margin = ReturnType<typeof useMargin>;

/** $10 OR MORE — cents typed as dollars; said with the price it makes. */
function UnusualMargin({ m, priceOf }: { m: Margin; priceOf?: (v: string) => string | null }) {
  const text = marginSaid(marginOf(m.held ?? ""));
  const price = m.held ? priceOf?.(marginOf(m.held)) : null;
  return (
    <AlertDialog open={m.asking} onOpenChange={(o) => !o && m.drop()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Use a margin of {text}?</AlertDialogTitle>
          <AlertDialogDescription>
            {`This is ${text.startsWith("−") ? "lower" : "higher"} than usual.${price ? ` The effective price becomes ${price}/gal.` : ""}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={m.confirm}>Use {text}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** THE TEMPLATES — the active ones, each with its rate. */
function TemplatePicker({ value, onPick, children }: { value: string; onPick: (id: string) => void; children: React.ReactElement }) {
  const log = useChangeLog();
  const [open, setOpen] = React.useState(false);
  const list = log.entities.filter((e) => e.setting === "margin" && (e.id === value || metaOf(e, log.meta).active));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command>
          <CommandInput placeholder="Search margins…" />
          <CommandList>
            <CommandEmpty>No margins found.</CommandEmpty>
            <CommandGroup>
              {list.map((e) => (
                <CommandItem
                  key={e.id}
                  value={e.name}
                  selected={e.id === value}
                  shortcut={templateRate(e).replace(/ /g, "\u00a0")}
                  onSelect={() => {
                    onPick(e.id);
                    setOpen(false);
                  }}
                >
                  {e.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  "aria-label": string;
  /** The effective price a margin makes, for the $10 question. */
  priceOf?: (v: string) => string | null;
  autoFocus?: boolean;
  /** Enter, once nothing is left to confirm. */
  onEnter?: () => void;
  /** A value is waiting to be confirmed, or no longer is. */
  onHold?: (waiting: boolean) => void;
}

const leaves = (e: React.FocusEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null);

/** As a form field. */
export function MarginInput({ value, onChange, priceOf, autoFocus, onEnter, onHold, "aria-label": label }: Props) {
  const m = useMargin(value, onChange);
  const waiting = m.held !== null;
  React.useEffect(() => void onHold?.(waiting), [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <InputGroup onFocus={m.focus} onBlur={(e) => leaves(e) && m.settle()}>
        {m.linked && (
          <InputGroupAddon>
            <Link2 />
          </InputGroupAddon>
        )}
        <InputGroupInput
          inputMode="decimal"
          autoFocus={autoFocus}
          value={m.shown}
          placeholder={NO_MARGIN}
          aria-label={m.linked ? `${label}, linked to ${m.linked.name}` : label}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => m.type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (m.held !== null) m.settle();
            else onEnter?.();
          }}
        />
        <InputGroupAddon align="inline-end">
          {m.linked ? (
            <InputGroupText>{templateRate(m.linked)}</InputGroupText>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <InputGroupButton aria-label={`Unit, ${m.unit}`}>
                  {m.unit}
                  <ChevronDown />
                </InputGroupButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-28">
                {UNITS.map((u) => (
                  <DropdownMenuItem key={u} onSelect={() => m.setUnit(u)}>
                    {u}
                    {u === m.unit && <Check />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <TemplatePicker value={value} onPick={m.link}>
            <InputGroupButton>Template</InputGroupButton>
          </TemplatePicker>
        </InputGroupAddon>
      </InputGroup>
      <UnusualMargin m={m} priceOf={priceOf} />
    </>
  );
}

/** As a table cell; its td is `relative p-0`. `typed` takes a $/gal figure only. */
export function MarginCellInput({ value, onChange, priceOf, typed, "aria-label": label }: Omit<Props, "autoFocus" | "onEnter" | "onHold"> & { typed?: boolean }) {
  const m = useMargin(value, onChange);
  return (
    <>
      <div className="absolute inset-0 flex" onFocus={m.focus} onBlur={(e) => leaves(e) && m.settle()}>
        {/* "$/gal" and its chevron take 80px; the shared cell gives a unit 64. */}
        <div className="relative min-w-0 flex-1 [&_button[aria-label^=Unit]]:w-20">
          <TableCellInput
            numeric={!m.linked}
            prefix={m.unit === "$/gal" && !m.linked && (typed || m.shown) ? "$" : undefined}
            value={m.shown}
            placeholder={typed ? "0.0000" : NO_MARGIN}
            suffix={m.linked ? templateRate(m.linked) : undefined}
            unit={typed || m.linked ? undefined : { value: m.unit, options: UNITS, onChange: m.setUnit }}
            aria-label={m.linked ? `${label}, linked to ${m.linked.name}` : label}
            onChange={m.type}
          />
        </div>
        {!typed && (
          <TemplatePicker value={value} onPick={m.link}>
            <button
              type="button"
              aria-label={`Choose a template, ${label}`}
              className={cn(
                "flex w-10 shrink-0 items-center justify-center border-l border-border outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                m.linked ? "text-foreground" : "text-muted-foreground"
              )}
            >
              <Link2 className="size-4" />
            </button>
          </TemplatePicker>
        )}
      </div>
      <UnusualMargin m={m} priceOf={priceOf} />
    </>
  );
}

/* ------------------------------------------------------------ in a list -- */

/** A MARGIN AT A GLANCE — its rate, then where it comes from: typed says
 *  nothing more, a % its $/gal, a template its name, and "Inherited". */
export function marginLines(row: ConfigRow, ents: EntityMap): string[] {
  const state = marginStateOf(row, ents);
  if (state === "notSet") return [NO_MARGIN];
  const e = isTemplate(row.margin) ? ents.get(row.margin) : undefined;
  const rate = marginRate(row.margin, row, ents) ?? 0;
  /* Tiers and a % read as the template does; one $/gal rate as every price here. */
  const tiered = e && e.margin?.appliesTo !== "specific" && (e.margin?.rateKind === "volume" || e.margin?.unit === "%");
  const head = tiered ? templateRate(e) : isPercentMargin(row.margin) ? marginText(row.margin) : perGal(rate);
  const note = [state === "inherited" && "Inherited", e?.name, head.endsWith("%") && row.rateType !== VENDOR_RATE_ID && `${perGal(rate)}/gal`].filter(Boolean).join(" · ");
  return note ? [head, note] : [head];
}

/** The margin in Configuration — pressed, it is edited right there, with the
 *  price it makes; leaving saves it, Escape puts it back. */
export function MarginListCell({
  lines,
  value,
  label,
  priceOf,
  onSave,
  locked,
}: {
  lines: string[];
  value: string;
  label: string;
  priceOf?: (v: string) => string | null;
  onSave: (v: string) => void;
  locked?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const cancelled = React.useRef(false);
  const waiting = React.useRef(false);
  const body = (
    <span className="flex min-w-0 flex-col items-start">
      {lines[0] === NO_MARGIN ? <Pill kind="caution">{NO_MARGIN}</Pill> : <span className="max-w-full truncate text-sm text-foreground tabular-nums">{lines[0]}</span>}
      {lines[1] && <span className="max-w-full truncate text-xs text-muted-foreground">{lines[1]}</span>}
    </span>
  );
  if (locked) return body;
  const price = priceOf?.(marginOf(draft));
  const change = (next: boolean) => {
    /* The $10 question is answered before this closes. */
    if (!next && waiting.current && !cancelled.current) return;
    if (next) {
      setDraft(value);
      cancelled.current = false;
    } else if (!cancelled.current && marginOf(draft) !== marginOf(value)) onSave(marginOf(draft));
    setOpen(next);
  };
  return (
    <span onClick={(e) => e.stopPropagation()} className="block min-w-0">
      <Popover open={open} onOpenChange={change}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Edit margin, ${label}`} className="block max-w-full rounded-sm text-left outline-none hover:underline hover:decoration-dotted hover:underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring/50">
            {body}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="flex w-80 flex-col gap-3 p-3"
          onEscapeKeyDown={() => {
            cancelled.current = true;
          }}
        >
          <MarginInput value={draft} onChange={setDraft} priceOf={priceOf} autoFocus onEnter={() => change(false)} onHold={(w) => (waiting.current = w)} aria-label={`Margin, ${label}`} />
          {price && (
            <span className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Effective price ($/gal)</span>
              <span className="font-medium tabular-nums">{price}</span>
            </span>
          )}
        </PopoverContent>
      </Popover>
    </span>
  );
}

/** "M" — THE MARGIN IS MISSING, on an order. */
export function MarginMissing() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex" aria-label="Margin missing">
          <Pill kind="caution">M</Pill>
        </span>
      </TooltipTrigger>
      <TooltipContent>Margin missing</TooltipContent>
    </Tooltip>
  );
}

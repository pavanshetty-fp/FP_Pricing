import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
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
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Pill } from "@/components/ui/pill";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TableCellInput } from "@/components/form-layout/table-cells";
import { cn } from "@/lib/utils";
import {
  NO_MARGIN,
  cleanMargin,
  isOrderLevel,
  isPercentMargin,
  isTemplate,
  isUnusualMargin,
  marginOf,
  marginRate,
  marginSaid,
  marginStateOf,
  marginText,
  templateRate,
  templateRates,
  type ConfigRow,
  type Entity,
  type EntityMap,
} from "./changeLog";
import { metaOf, useChangeLog } from "./changeLogStore";
import { perGal } from "./pricingConfig";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { VENDOR_RATE_ID } from "./vendorPricing";

/*
  ONE MARGIN CONTROL, EVERYWHERE (PRI-265, Yash 2026-12-29) — a typed margin,
  $/gal or % of the base price, or a template from Pricing setup › Margin. A
  linked template shows its name and rate. None is Not set, never $0.00.
  $10 or more a gallon is asked about before it is kept.

  THREE VERSIONS TO CHOOSE FROM (Yash, 2026-12-29) — temporary; one stays:
    A  Type and apply: one list. A typed value is offered on top, with the
       templates that have that value under it.
    B  The templates' list, Custom value pinned under it, its amount beside
       (as Contracts' artifacts).
    C  Custom or Template, chosen first; then that one's field.
*/

const FIELD_VERSIONS = ["A", "B", "C"] as const;
type FieldVersion = (typeof FIELD_VERSIONS)[number];
let version: FieldVersion = "A";
const heard = new Set<() => void>();
const useFieldVersion = () =>
  React.useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => version
  );
export function MarginVersionSwitch() {
  const v = useFieldVersion();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={v}
      onValueChange={(x) => {
        if (!x) return;
        version = x as FieldVersion;
        heard.forEach((f) => f());
      }}
      aria-label="Margin field version"
    >
      {FIELD_VERSIONS.map((x) => (
        <ToggleGroupItem key={x} value={x} aria-label={`Version ${x}`} className="px-3 text-sm font-normal data-[state=on]:font-medium">
          {x}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const UNITS = ["$/gal", "%"] as const;

interface Props {
  value: string;
  onChange: (v: string) => void;
  "aria-label": string;
  /** The effective price a margin makes. */
  priceOf?: (v: string) => string | null;
  /** For one product, vendor or hub: order-level templates are not offered. */
  perProduct?: boolean;
  autoFocus?: boolean;
  /** Enter, once nothing is left to confirm. */
  onEnter?: () => void;
  /** A value is waiting to be confirmed, or no longer is. */
  onHold?: (waiting: boolean) => void;
}

/** $10 OR MORE — cents typed as dollars; said with the price it makes. */
function UnusualMargin({ value, priceOf, onConfirm, onDrop }: { value: string | null; priceOf?: (v: string) => string | null; onConfirm: () => void; onDrop: () => void }) {
  const text = marginSaid(marginOf(value ?? ""));
  const price = value ? priceOf?.(marginOf(value)) : null;
  return (
    <AlertDialog open={value !== null} onOpenChange={(o) => !o && onDrop()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Use a margin of {text}?</AlertDialogTitle>
          <AlertDialogDescription>
            {`This is ${text.startsWith("−") ? "lower" : "higher"} than usual.${price ? ` The effective price becomes ${price}/gal.` : ""}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Use {text}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const ORDER_LEVEL = "Order level";
/** THE TEMPLATES — the active ones, and the one in use. */
function useTemplates(value: string, perProduct?: boolean) {
  const log = useChangeLog();
  return log.entities.filter((e) => e.setting === "margin" && (e.id === value || (metaOf(e, log.meta).active && !(perProduct && isOrderLevel(e)))));
}
const aboutOf = (list: Entity[]) => Object.fromEntries(list.map((e) => [e.id, { label: e.name, end: templateRate(e), lines: isOrderLevel(e) ? [ORDER_LEVEL] : [] }]));

/** The typed amount and its unit. */
function AmountField({ value, onChange, priceOf, autoFocus, onEnter, onHold, id, "aria-label": label }: Props & { id?: string }) {
  const own = isTemplate(value) ? "" : value;
  const [held, setHeld] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(false);
  /* What it was before this visit — what an unconfirmed value leaves in place. */
  const start = React.useRef(value);
  /* The unit picked while the field is still empty. */
  const [emptyUnit, setEmptyUnit] = React.useState<string>("$/gal");
  const now = held ?? own;
  const unit = now ? (isPercentMargin(now) ? "%" : "$/gal") : emptyUnit;
  const waiting = held !== null;
  React.useEffect(() => void onHold?.(waiting), [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const drop = () => {
    setHeld(null);
    setAsking(false);
  };
  return (
    <>
      <InputGroup
        onFocus={() => {
          if (!waiting) start.current = value;
        }}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && waiting && setAsking(true)}
      >
        <InputGroupInput
          id={id}
          inputMode="decimal"
          autoFocus={autoFocus}
          value={now.replace("%", "")}
          placeholder={isTemplate(value) ? "0.0000" : NO_MARGIN}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const n = cleanMargin(e.target.value);
            put(n ? `${n}${unit === "%" ? "%" : ""}` : "");
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (waiting) setAsking(true);
            else onEnter?.();
          }}
        />
        <InputGroupAddon align="inline-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <InputGroupButton aria-label={`Unit, ${unit}`}>
                {unit}
                <ChevronDown />
              </InputGroupButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-28">
              {UNITS.map((u) => (
                <DropdownMenuItem
                  key={u}
                  onSelect={() => {
                    setEmptyUnit(u);
                    const n = now.replace("%", "");
                    if (n) put(`${n}${u === "%" ? "%" : ""}`, true);
                  }}
                >
                  {u}
                  {u === unit && <Check />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </InputGroupAddon>
      </InputGroup>
      <UnusualMargin
        value={asking ? held : null}
        priceOf={priceOf}
        onDrop={drop}
        onConfirm={() => {
          if (held !== null) onChange(held);
          start.current = held ?? value;
          drop();
        }}
      />
    </>
  );
}

const Box = ({ children }: { children: React.ReactNode }) => <div className="relative h-9 overflow-hidden rounded-md border border-input bg-fp-surface-1b dark:bg-fp-field-fill">{children}</div>;
/** What a margin reads as in its field: a template's name with its rate at the edge. */
function Shown({ value }: { value: string }) {
  const { entityMap: ents } = useChangeLog();
  const e = isTemplate(value) ? ents.get(value) : undefined;
  return (
    <>
      <span className={cn("min-w-0 flex-1 truncate text-sm tabular-nums", value ? "text-foreground" : "text-muted-foreground")}>{e?.name ?? marginSaid(value)}</span>
      {e && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{templateRate(e)}</span>}
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
    </>
  );
}
const CELL_TRIGGER =
  "absolute inset-0 flex items-center justify-between gap-2 px-3 text-left outline-none transition-colors hover:bg-accent focus-visible:bg-fp-surface-1a focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";

/* ------------------------------------------------- A — type and apply -- */

/** What was typed, as margins: "0.16" is $/gal or %; "5%" only a %. */
function typedMargins(q: string): string[] {
  const t = q.replace(/[−–]/g, "-").replace(/[$\s]/g, "").replace("/gal", "");
  if (!/^-?(\d+\.?\d*|\.\d+)%?$/.test(t)) return [];
  return t.endsWith("%") ? [marginOf(t)] : [marginOf(t), marginOf(`${t}%`)];
}
/** A template with this value: its rate, or one of its tiers' or products'. */
function hasValue(e: Entity, typed: string[]) {
  const pct = e.margin?.unit === "%" && e.margin.rateKind === "fixed" && e.margin.appliesTo === "all";
  const rates = templateRates(e).map((n) => marginOf(pct ? `${n}%` : n));
  return typed.some((v) => rates.includes(v));
}

function MarginCommand({ value, onPick, priceOf, perProduct }: Pick<Props, "value" | "priceOf" | "perProduct"> & { onPick: (v: string) => void }) {
  const list = useTemplates(value, perProduct);
  const [q, setQ] = React.useState("");
  const [at, setAt] = React.useState("");
  const typed = typedMargins(q);
  const shown = !q.trim() ? list : list.filter((e) => (typed.length ? hasValue(e, typed) : e.name.toLowerCase().includes(q.trim().toLowerCase())));
  const first = typed[0] ?? shown[0]?.id ?? "";
  React.useEffect(() => setAt(q.trim() ? first : value), [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const price = at === "none" ? null : priceOf?.(at);
  return (
    <Command shouldFilter={false} value={at} onValueChange={setAt}>
      <CommandInput placeholder="Type a margin or search…" value={q} onValueChange={setQ} />
      <CommandList>
        {!typed.length && !shown.length && <CommandEmpty>No margins found.</CommandEmpty>}
        {typed.length > 0 && (
          <CommandGroup>
            {typed.map((v) => (
              <CommandItem key={v} value={v} selected={v === value} onSelect={() => onPick(v)}>
                Use {marginSaid(v)}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {shown.length > 0 && (
          <CommandGroup heading="Templates">
            {shown.map((e) => (
              <CommandItem key={e.id} value={e.id} selected={e.id === value} shortcut={<span className="whitespace-nowrap">{templateRate(e)}</span>} onSelect={() => onPick(e.id)}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{e.name}</span>
                  {isOrderLevel(e) && <span className="text-xs text-muted-foreground">{ORDER_LEVEL}</span>}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!q.trim() && value && (
          <CommandGroup className="border-t border-border">
            <CommandItem value="none" onSelect={() => onPick("")}>
              Remove margin
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
      {price && <PriceLine price={price} className="border-t border-border px-3 py-2" />}
    </Command>
  );
}
const PriceLine = ({ price, className }: { price: string; className?: string }) => (
  <span className={cn("flex items-center justify-between text-sm", className)}>
    <span className="text-muted-foreground">Effective price ($/gal)</span>
    <span className="font-medium tabular-nums">{price}</span>
  </span>
);

/** The list behind any trigger; a pick applies and closes. */
function TypeAndApply({ value, onChange, priceOf, perProduct, children }: Pick<Props, "value" | "onChange" | "priceOf" | "perProduct"> & { children: React.ReactElement }) {
  const [open, setOpen] = React.useState(false);
  const [ask, setAsk] = React.useState<string | null>(null);
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{children}</PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-0">
          <MarginCommand
            value={value}
            priceOf={priceOf}
            perProduct={perProduct}
            onPick={(v) => {
              setOpen(false);
              if (isUnusualMargin(v)) setAsk(v);
              else if (v !== value) onChange(v);
            }}
          />
        </PopoverContent>
      </Popover>
      <UnusualMargin
        value={ask}
        priceOf={priceOf}
        onDrop={() => setAsk(null)}
        onConfirm={() => {
          onChange(ask!);
          setAsk(null);
        }}
      />
    </>
  );
}

/* --------------------------------- B — templates, custom value beside -- */

function PickOrCustom(p: Props) {
  const { value, onChange, perProduct, "aria-label": label } = p;
  const list = useTemplates(value, perProduct);
  const id = React.useId();
  const typed = !!value && !isTemplate(value);
  /* Custom value chosen, its amount not typed yet — a linked template stays until it is. */
  const [picked, setPicked] = React.useState(false);
  const custom = typed || picked;
  const linked = !custom && isTemplate(value);
  return (
    <div className="flex flex-wrap gap-2">
      <div className="min-w-32 flex-1">
        <Box>
          <SelectionTabsMultiSelect
            single
            values={linked ? [value] : []}
            options={list.map((e) => e.id)}
            about={aboutOf(list)}
            custom={{
              on: custom,
              onToggle: () => {
                setPicked(!custom);
                if (typed) onChange("");
                if (!custom) setTimeout(() => document.getElementById(id)?.focus(), 50);
              },
            }}
            end={linked ? templateRate(list.find((e) => e.id === value)) : undefined}
            clearLabel="Remove margin"
            placeholder={NO_MARGIN}
            aria-label={label}
            onChange={(ids) => {
              setPicked(false);
              onChange(ids[0] ?? "");
            }}
          />
        </Box>
      </div>
      {custom && (
        <div className="w-36 shrink-0">
          <AmountField {...p} id={id} aria-label={`${label}, custom value`} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------ C — custom or template -- */

function CustomOrTemplate(p: Props) {
  const { value, onChange, perProduct, "aria-label": label } = p;
  const list = useTemplates(value, perProduct);
  const [kind, setKind] = React.useState(isTemplate(value) ? "template" : "custom");
  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup type="single" variant="outline" size="sm" value={kind} onValueChange={(k) => k && setKind(k)} aria-label={`${label}, from`} className="w-full">
        {[
          ["custom", "Custom"],
          ["template", "Template"],
        ].map(([k, text]) => (
          <ToggleGroupItem key={k} value={k} className="flex-1 text-sm font-normal data-[state=on]:font-medium">
            {text}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {kind === "custom" ? (
        <AmountField {...p} />
      ) : (
        <Box>
          <SelectionTabsMultiSelect
            single
            values={isTemplate(value) ? [value] : []}
            options={list.map((e) => e.id)}
            about={aboutOf(list)}
            end={isTemplate(value) ? templateRate(list.find((e) => e.id === value)) : undefined}
            clearLabel="Remove margin"
            placeholder="Select template"
            aria-label={`${label}, template`}
            onChange={(ids) => onChange(ids[0] ?? "")}
          />
        </Box>
      )}
    </div>
  );
}

/* ------------------------------------------------------ where it is used -- */

/** As a form field. */
export function MarginInput(p: Props) {
  const v = useFieldVersion();
  if (v === "B") return <PickOrCustom {...p} />;
  if (v === "C") return <CustomOrTemplate {...p} />;
  return (
    <Box>
      <TypeAndApply {...p}>
        <button type="button" aria-label={p["aria-label"]} className={CELL_TRIGGER}>
          <Shown value={p.value} />
        </button>
      </TypeAndApply>
    </Box>
  );
}

/** As a table cell; its td is `relative p-0`. `typed` takes a $/gal figure only. */
export function MarginCellInput({ typed, ...p }: Omit<Props, "autoFocus" | "onEnter" | "onHold"> & { typed?: boolean }) {
  const v = useFieldVersion();
  const [ask, setAsk] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const waiting = React.useRef(false);
  const { value, onChange, priceOf, "aria-label": label } = p;
  if (typed)
    return (
      <>
        <div className="absolute inset-0" onBlur={() => isUnusualMargin(value) && setAsk(value)}>
          <TableCellInput numeric prefix="$" value={value} placeholder="0.0000" aria-label={label} onChange={(x) => onChange(cleanMargin(x))} />
        </div>
        <UnusualMargin
          value={ask}
          priceOf={priceOf}
          onConfirm={() => setAsk(null)}
          onDrop={() => {
            setAsk(null);
            onChange("");
          }}
        />
      </>
    );
  const trigger = (
    <button type="button" aria-label={label} className={CELL_TRIGGER}>
      <Shown value={value} />
    </button>
  );
  if (v === "A") return <TypeAndApply {...p}>{trigger}</TypeAndApply>;
  return (
    <Popover open={open} onOpenChange={(o) => (o || !waiting.current) && setOpen(o)}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <MarginInput {...p} autoFocus onEnter={() => setOpen(false)} onHold={(w) => (waiting.current = w)} />
      </PopoverContent>
    </Popover>
  );
}

/** A template only — a bulk rule's Add and Replace with. */
export function MarginTemplateCell({ value, onChange, perProduct, "aria-label": label }: Pick<Props, "value" | "onChange" | "perProduct" | "aria-label">) {
  const list = useTemplates(value, perProduct);
  return (
    <SelectionTabsMultiSelect
      single
      values={value ? [value] : []}
      options={list.map((e) => e.id)}
      about={aboutOf(list)}
      end={value ? templateRate(list.find((e) => e.id === value)) : undefined}
      placeholder="Select margin"
      aria-label={label}
      onChange={(ids) => onChange(ids[0] ?? "")}
    />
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
  const tiered = e && e.margin?.appliesTo !== "specific" && (e.margin?.rateKind === "volume" || e.margin?.unit === "%" || isOrderLevel(e));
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
  perProduct,
}: {
  lines: string[];
  value: string;
  label: string;
  priceOf?: (v: string) => string | null;
  onSave: (v: string) => void;
  locked?: boolean;
  perProduct?: boolean;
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
  const v = useFieldVersion();
  if (locked) return body;
  const trigger = (
    <button type="button" aria-label={`Edit margin, ${label}`} className="block max-w-full rounded-sm text-left outline-none hover:underline hover:decoration-dotted hover:underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring/50">
      {body}
    </button>
  );
  if (v === "A")
    return (
      <span onClick={(e) => e.stopPropagation()} className="block min-w-0">
        <TypeAndApply value={value} perProduct={perProduct} priceOf={priceOf} onChange={(x) => onSave(marginOf(x))}>
          {trigger}
        </TypeAndApply>
      </span>
    );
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
          {trigger}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="flex w-80 flex-col gap-3 p-3"
          onEscapeKeyDown={() => {
            cancelled.current = true;
          }}
        >
          <MarginInput perProduct={perProduct} value={draft} onChange={setDraft} priceOf={priceOf} autoFocus onEnter={() => change(false)} onHold={(w) => (waiting.current = w)} aria-label={`Margin, ${label}`} />
          {price && <PriceLine price={price} />}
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

import * as React from "react";
import { toast } from "sonner";
import { CalendarDays, PenLine, Plus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import {
  TableCellCombobox,
  TableRowRemove,
} from "@/components/form-layout/table-cells";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { DatePanel, DatePopover } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { BannerInline } from "@/components/ui/banner";
import { Pill } from "@/components/ui/pill";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { DraftStatusChip, RecordSheet } from "../RecordSheet";
import { QUOTE_STATUS_TONE } from "../quotes";
import { PendingStrip, type PendingItem } from "../PendingStrip";
import { ActivityCard, RailRow, SheetRail, SummaryCard } from "../SheetCards";
import {
  QuoteEmailSheet,
  QuoteEmailView,
  QuotePreviewCard,
  bodyOf,
  subjectOf,
} from "./QuoteEmail";
import {
  CUSTOM,
  CUSTOMERS,
  KIND_LABEL,
  ME,
  MONEY,
  PART_LABEL,
  PRODUCTS,
  RATE,
  SHOW_AS,
  TEMPLATE_LABEL,
  addActivity,
  baseFor,
  columnFor,
  contactEmail,
  discardQuote,
  entName,
  libraryOf,
  marketsOf,
  newId,
  priceQuote,
  productName,
  quoteChargesFor,
  quoteFeeLibrary,
  rateTypesOf,
  rowOf,
  salesTaxLibrary,
  shiptoName,
  shiptosOfCustomer,
  unitText,
  updateQuote,
  withBands,
  type Column,
  type DeliveredBy,
  type Item,
  type Kind,
  type MockQuote,
  type Part,
  type PricingCtx,
  type ShowAs,
  type Template,
  type Unit,
} from "./model";

/*
  THE QUOTE SHEET — THE LIVE SALES APP'S, ON THIS DESIGN SYSTEM (Yash,
  2026-12-17). Delivered by and the layout first; customer and delivery;
  then the pricing table — products (or ship-tos) as columns, each priced
  from Pricing the moment it is added — with its price per gallon and the
  quote total under it, as the live app shows them. Price parts say how
  each part reaches the customer. The record saves as it is typed.
*/

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LABEL_W_SWITCH = 260; // room for Include in price | Show separately

const dateOf = (key: string) => {
  if (!key) return undefined;
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fullDate = (key: string) =>
  dateOf(key)?.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }) ?? "";

// ------------------------------------------------------------ choices --

function ChoiceCards<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
  cols,
}: {
  value: T;
  options: { value: T; title: string; desc: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
  cols: 2 | 3;
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as T)}
      disabled={disabled}
      aria-label={label}
      className={`grid gap-6 ${cols === 2 ? "grid-cols-2" : "grid-cols-3"}`}
    >
      {options.map((o) => (
        <label
          key={o.value}
          className="flex items-start gap-3 rounded-md border border-border bg-fp-surface-1a p-4 transition-colors has-[[data-state=checked]]:border-ring has-[[data-state=checked]]:bg-fp-surface-1b has-[:disabled]:opacity-60"
        >
          <RadioGroupItem value={o.value} className="mt-0.5" />
          <span className="flex flex-col">
            <span className="text-sm font-medium">{o.title}</span>
            <span className="text-xs text-muted-foreground">{o.desc}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

/** A rate field that keeps what is typed ("2.", "0.0") while it stores the number. */
function DecimalInput({
  value,
  onValue,
  ...rest
}: { value: number | null; onValue: (n: number) => void } & Omit<
  React.ComponentProps<typeof Input>,
  "value" | "onChange"
>) {
  const [text, setText] = React.useState(value === null ? "" : String(value));
  React.useEffect(() => {
    if (Number(text) !== (value ?? 0)) setText(value === null ? "" : String(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Input
      {...rest}
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.]/g, "");
        setText(t);
        const n = Number(t);
        if (Number.isFinite(n)) onValue(n);
      }}
    />
  );
}

// ------------------------------------------------------- item cells --

/** A tax, fee… as a card: name, what it is, and its remove. A custom one is typed. */
function ItemCard({
  item,
  kind,
  amount,
  onChange,
  onRemove,
  disabled,
}: {
  item: Item;
  kind: Kind;
  amount?: number;
  onChange: (it: Item) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const units: { value: Unit; label: string }[] =
    kind === "quoteFee"
      ? [
          { value: "flat", label: "$" },
          { value: "percent", label: "%" },
        ]
      : kind === "salesTax"
        ? [{ value: "percent", label: "%" }]
        : [
            { value: "perGal", label: "$/gal" },
            { value: "percent", label: "%" },
          ];
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-fp-surface-1a px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {item.source === "custom" ? (
          <>
            <Input
              value={item.name}
              placeholder={`${KIND_LABEL[kind]} name`}
              aria-label={`${KIND_LABEL[kind]} name`}
              disabled={disabled}
              className="h-8"
              onChange={(e) => onChange({ ...item, name: e.target.value })}
            />
            <div className="flex gap-2">
              <DecimalInput
                value={item.value}
                aria-label={`${item.name || KIND_LABEL[kind]} rate`}
                disabled={disabled}
                className="h-8 tabular-nums"
                onValue={(n) => onChange({ ...item, value: n })}
              />
              {units.length > 1 ? (
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={item.unit}
                  disabled={disabled}
                  onValueChange={(v) =>
                    v && onChange({ ...item, unit: v as Unit })
                  }
                  aria-label="Unit"
                >
                  {units.map((u) => (
                    <ToggleGroupItem
                      key={u.value}
                      value={u.value}
                      className="px-2 text-xs"
                    >
                      {u.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              ) : (
                <span className="flex items-center px-1 text-sm text-muted-foreground">
                  %
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-medium">{item.name}</span>
              {item.range && <Pill>Range</Pill>}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {[
                KIND_LABEL[kind],
                unitText(item),
                item.range ? "banded" : "",
                amount !== undefined ? MONEY(amount) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </>
        )}
      </div>
      <TableRowRemove
        aria-label={`Remove ${item.name || KIND_LABEL[kind]}`}
        disabled={disabled}
        onRemove={onRemove}
      />
    </div>
  );
}

/** "+ Add tax" — Pricing's own to pick from, or a custom one for this quote. */
function AddItem({
  kind,
  library,
  taken,
  onAdd,
  disabled,
}: {
  kind: Kind;
  library: Item[];
  taken: string[];
  onAdd: (it: Item) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const word = KIND_LABEL[kind].toLowerCase();
  const left = library.filter((x) => !taken.includes(x.id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="w-fit px-2"
          disabled={disabled}
        >
          <Plus />
          {`Add ${word}`}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={`Search ${word}s in pricing`} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={`custom ${word}`}
                onSelect={() => {
                  onAdd({
                    id: newId(kind),
                    name: "",
                    value: 0,
                    unit:
                      kind === "salesTax"
                        ? "percent"
                        : kind === "quoteFee"
                          ? "flat"
                          : "perGal",
                    source: "custom",
                  });
                  setOpen(false);
                }}
              >
                <PenLine />
                {`Custom ${word} for this quote`}
              </CommandItem>
            </CommandGroup>
            {left.length > 0 && <CommandSeparator />}
            <CommandEmpty>{`No ${word}s found.`}</CommandEmpty>
            {left.length > 0 && (
              <CommandGroup>
                {left.map((x) => (
                  <CommandItem
                    key={x.id}
                    value={x.name}
                    onSelect={() => {
                      onAdd(x);
                      setOpen(false);
                    }}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{x.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{`${unitText(x)}${x.range ? " · banded" : ""}`}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function ItemList({
  kind,
  items,
  library,
  amounts,
  onChange,
  disabled,
}: {
  kind: Kind;
  items: Item[];
  library: Item[];
  amounts?: Map<string, number>;
  onChange: (items: Item[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.length === 0 && (
        <span className="text-sm text-muted-foreground">None from pricing</span>
      )}
      {items.map((it) => (
        <ItemCard
          key={it.id}
          item={it}
          kind={kind}
          amount={amounts?.get(it.id)}
          disabled={disabled}
          onChange={(n) => onChange(items.map((x) => (x.id === it.id ? n : x)))}
          onRemove={() => onChange(items.filter((x) => x.id !== it.id))}
        />
      ))}
      <AddItem
        kind={kind}
        library={library}
        taken={items.map((x) => x.id)}
        onAdd={(x) => onChange([...items, x])}
        disabled={disabled}
      />
    </div>
  );
}

// ------------------------------------------------------ the iteration --

// ------------------------------------------------- pricing table cells --

/** Include / Separate on a part's own row (the "rows" iteration). */
function PartSwitch({
  part,
  value,
  onChange,
  disabled,
}: {
  part: Part;
  value: ShowAs;
  onChange: (v: ShowAs) => void;
  disabled?: boolean;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      disabled={disabled}
      onValueChange={(v) => v && onChange(v as ShowAs)}
      aria-label={`${PART_LABEL[part]}: how it shows`}
      className="mt-2"
    >
      {SHOW_AS.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="h-7 px-2 text-xs"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function Band({ children }: { children: React.ReactNode }) {
  return (
    <div className="col-span-full border-b border-border bg-fp-table-header px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </div>
  );
}
function Label({
  children,
  strong,
}: {
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={`border-b border-r border-border px-3 py-2.5 text-sm ${strong ? "font-semibold" : "text-muted-foreground"}`}
    >
      {children}
    </div>
  );
}
function Cell({
  children,
  end,
  strong,
}: {
  children: React.ReactNode;
  end?: boolean;
  strong?: boolean;
}) {
  return (
    <div
      className={`min-w-0 border-b border-r border-border px-3 py-2 text-sm last:border-r-0 ${end ? "text-right tabular-nums" : ""} ${strong ? "font-semibold" : ""}`}
    >
      {children}
    </div>
  );
}
function Wide({ children }: { children: React.ReactNode }) {
  return (
    <div className="col-[2/-1] min-w-0 border-b border-border px-3 py-2 text-sm">
      {children}
    </div>
  );
}

// --------------------------------------------------------- the sheet --

export function QuoteMockSheet({
  quote: stored,
  ctx,
  creating,
  onClose,
}: {
  quote: MockQuote;
  ctx: PricingCtx;
  creating: boolean;
  onClose: () => void;
}) {
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [pendingShown, setPendingShown] = React.useState(false);
  const blank = React.useRef(creating ? JSON.stringify(stored) : null);

  const q = withBands(ctx, stored);
  const price = priceQuote(q);
  const locked = q.stage !== "Draft";
  const set = (patch: Partial<MockQuote>) => updateQuote(q.id, patch);
  const setCol = (key: string, patch: Partial<Column>) =>
    set({
      columns: q.columns.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    });
  /* A part's row label, with how it reaches the customer under it. */
  const partLabel = (label: string, part: Part) => (
    <Label>
      <span className="flex flex-col items-start">
        {label}
        <PartSwitch
          part={part}
          value={q.parts[part]}
          disabled={locked}
          onChange={(v) => set({ parts: { ...q.parts, [part]: v } })}
        />
      </span>
    </Label>
  );
  const KEY_PART: Record<string, Part> = {
    taxes: "taxes",
    fees: "fees",
    adders: "adders",
    freight: "freight",
  };

  const customer = CUSTOMERS.find((c) => c.id === q.customerId);
  const shiptos = q.customerId ? shiptosOfCustomer(q.customerId) : [];
  const rateTypes = rateTypesOf(ctx);
  const markets = marketsOf(ctx);
  const byShipto = q.template === "multiShipto";

  const close = () => {
    if (blank.current && JSON.stringify(stored) === blank.current)
      discardQuote(q.id);
    onClose();
  };

  /* PICKING RE-PRICES. A new customer starts over; a new ship-to, or how it
     is delivered, prices every column again from Pricing. */
  const pickCustomer = (name: string) => {
    const c = CUSTOMERS.find((x) => x.name === name);
    if (!c) return;
    const sts = shiptosOfCustomer(c.id);
    const shiptoId = sts.length === 1 ? sts[0].id : "";
    set({
      customerId: c.id,
      shiptoId,
      email: contactEmail(c.id),
      columns: [],
      ...(shiptoId
        ? quoteChargesFor(ctx, shiptoId)
        : { quoteFees: [], salesTax: [] }),
    });
  };
  const pickShipto = (id: string) =>
    set({
      shiptoId: id,
      columns: q.columns.map((c) =>
        c.productId
          ? columnFor(ctx, q.deliveredBy, id, c.productId, c.gallons)
          : { ...c, shiptoId: id },
      ),
      ...quoteChargesFor(ctx, id),
    });
  const pickDelivered = (by: DeliveredBy) =>
    set({
      deliveredBy: by,
      columns: q.columns.map((c) =>
        c.productId
          ? columnFor(ctx, by, c.shiptoId, c.productId, c.gallons)
          : c,
      ),
    });
  const pickTemplate = (t: Template) =>
    set({
      template: t,
      columns: q.columns.slice(0, 1).map((c) => ({
        ...c,
        shiptoId: t === "multiShipto" ? c.shiptoId : q.shiptoId,
      })),
    });

  /* ADD OPENS THE NEW COLUMN'S PICKER (the live app's). */
  const [openPick, setOpenPick] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!openPick) return;
    const el = document.getElementById(`qm-pick-${openPick}`);
    if (!el) return; // the column renders on the next commit
    setOpenPick(null);
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    el.querySelector("button")?.click();
  });
  const addColumn = () => {
    const col = byShipto
      ? {
          ...columnFor(ctx, q.deliveredBy, "", ""),
          productId: q.columns[0]?.productId ?? "",
        }
      : columnFor(ctx, q.deliveredBy, q.shiptoId, "");
    set({ columns: [...q.columns, col] });
    setOpenPick(col.key);
  };
  const pickProduct = (c: Column, productId: string) => {
    if (byShipto)
      set({
        columns: q.columns.map((x) =>
          x.shiptoId
            ? columnFor(ctx, q.deliveredBy, x.shiptoId, productId, x.gallons)
            : { ...x, productId },
        ),
      });
    else
      setCol(c.key, {
        ...columnFor(ctx, q.deliveredBy, q.shiptoId, productId, c.gallons),
        key: c.key,
      });
  };
  /* PICKING SEVERAL MAKES COLUMNS (DS ui §10f "Picking several makes rows",
     a column here): this column keeps its own pick or takes the first; each
     other pick is a column of its own. Several products on a Single quote
     make it Multi-product. */
  const applyPicks = (c: Column, names: string[]) => {
    const ids = names
      .map((n) =>
        byShipto
          ? shiptos.find((s) => s.name === n)?.id
          : PRODUCTS.find((p) => p.name === n)?.id,
      )
      .filter((x): x is string => Boolean(x));
    if (!ids.length) return;
    const own = byShipto ? c.shiptoId : c.productId;
    const mine = own && ids.includes(own) ? own : ids[0];
    const fresh = (id: string) =>
      byShipto
        ? columnFor(ctx, q.deliveredBy, id, q.columns[0]?.productId ?? "")
        : columnFor(ctx, q.deliveredBy, q.shiptoId, id);
    const here = byShipto
      ? columnFor(ctx, q.deliveredBy, mine, c.productId, c.gallons)
      : columnFor(ctx, q.deliveredBy, q.shiptoId, mine, c.gallons);
    const columns = [
      ...q.columns.map((x) => (x.key === c.key ? { ...here, key: c.key } : x)),
      ...ids.filter((id) => id !== mine).map(fresh),
    ];
    set({
      columns,
      ...(!byShipto && q.template === "single" && columns.length > 1
        ? { template: "multiProduct" as const }
        : {}),
      ...(byShipto && q.columns[0]?.key === c.key && !q.salesTax.length
        ? quoteChargesFor(ctx, mine)
        : {}),
    });
  };
  const pickRateType = (c: Column, name: string) => {
    if (name === "Custom")
      return setCol(c.key, { rateType: CUSTOM, market: "", base: c.base ?? 0 });
    const rt = rateTypes.find((x) => x.name === name)?.id ?? "";
    const row = rowOf(ctx, q.deliveredBy, c.shiptoId, c.productId);
    setCol(c.key, {
      rateType: rt,
      base: baseFor(ctx, row, rt, c.market, c.productId),
    });
  };
  const pickMarket = (c: Column, name: string) => {
    const mk = markets.find((x) => x.name === name)?.id ?? "";
    const row = rowOf(ctx, q.deliveredBy, c.shiptoId, c.productId);
    setCol(c.key, {
      market: mk,
      base: baseFor(ctx, row, c.rateType, mk, c.productId),
    });
  };

  const ready = Boolean(q.customerId && (byShipto || q.shiptoId));
  /* ADD IS ALWAYS THERE (Yash, 2026-12-17). A press that cannot add says why;
     a second product on a Single quote makes it Multi-product. */
  const pressAdd = () => {
    if (locked)
      return toast(
        `${q.no} is ${q.stage.toLowerCase()}; its products are fixed`,
      );
    if (!q.customerId) return toast("Choose a customer first");
    if (!ready) return toast("Choose a ship-to first");
    if (
      byShipto
        ? shiptos.length <= q.columns.length
        : q.columns.length >= PRODUCTS.length
    )
      return toast(
        byShipto
          ? "Every ship-to of this customer is on the quote"
          : "Every product is on the quote",
      );
    if (q.template === "single" && q.columns.length > 0)
      updateQuote(q.id, { template: "multiProduct" });
    addColumn();
  };
  /* A PRODUCT COLUMN IS ALWAYS THERE once there is somewhere to deliver —
     the live app opens on "Choose a product", not on an Add button. */
  React.useEffect(() => {
    if (ready && !locked && q.columns.length === 0)
      updateQuote(q.id, {
        columns: [
          columnFor(ctx, q.deliveredBy, byShipto ? "" : q.shiptoId, ""),
        ],
      });
  }, [ready, locked, q.columns.length]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Products priced at this ship-to first; the rest of the catalog after. */
  const pricedHere = (productId: string) =>
    Boolean(rowOf(ctx, q.deliveredBy, q.shiptoId, productId)?.configured);
  const unpriced = q.columns.filter((c) => c.productId && c.base === null);
  const noGallons = q.columns.some(
    (c) => c.productId && !c.topOff && !(c.gallons && c.gallons > 0),
  );
  const ranged = q.quoteFees.filter((f) => f.range);

  /* WHAT SEND IS WAITING ON. */
  const pending: PendingItem[] = [
    !q.customerId && {
      key: "customer",
      label: "Choose a customer",
      target: "qm-customer",
    },
    !byShipto &&
      !q.shiptoId && {
        key: "shipto",
        label: "Choose a ship-to",
        target: "qm-customer",
      },
    !EMAIL_RE.test(q.email.trim()) && {
      key: "email",
      label: "Enter the customer's email",
      target: "qm-customer",
    },
    q.columns.length === 0 && {
      key: "product",
      label: "Add a product",
      target: "qm-pricing",
    },
    q.columns.some((c) => !c.productId) && {
      key: "pick",
      label: "Choose a product",
      target: "qm-pricing",
    },
    byShipto &&
      q.columns.some((c) => !c.shiptoId) && {
        key: "pickShipto",
        label: "Choose a ship-to",
        target: "qm-pricing",
      },
    q.columns.some((c) => c.productId && c.base === null) && {
      key: "base",
      label: "Choose a rate type and market, or a custom base price",
      target: "qm-pricing",
    },
    [
      ...q.columns.flatMap((c) => [
        ...c.taxes,
        ...c.fees,
        ...c.adders,
        ...c.freight,
      ]),
      ...q.quoteFees,
      ...q.salesTax,
    ].some((x) => x.source === "custom" && !x.name.trim()) && {
      key: "custom",
      label: "Name every custom charge",
      target: "qm-pricing",
    },
  ].filter(Boolean) as PendingItem[];

  const send = () => {
    updateQuote(q.id, { stage: "Sent" });
    addActivity(q.id, `Quote ${q.no} shared for customer review`);
    toast.success(`${q.no} sent to ${q.email}`);
    blank.current = null;
  };

  const footerPrimary =
    q.stage === "Draft" ? (
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          onClick={() => {
            blank.current = null;
            toast.success(`${q.no} saved as a draft`);
            onClose();
          }}
        >
          Save as draft
        </Button>
        <Button
          onClick={() => {
            if (pending.length) setPendingShown(true);
            else setSendOpen(true);
          }}
        >
          <Send />
          Preview and send
        </Button>
      </div>
    ) : q.stage === "Sent" ? (
      <Button
        onClick={() => {
          updateQuote(q.id, { stage: "Accepted" });
          addActivity(q.id, `Quote ${q.no} accepted`);
          toast.success(`${q.no} accepted`);
        }}
      >
        Mark as accepted
      </Button>
    ) : null;

  // ------------------------------------------------ the pricing table --

  const colW = `minmax(${byShipto ? 220 : 200}px, 1fr)`;
  const grid = {
    gridTemplateColumns: `${LABEL_W_SWITCH}px repeat(${Math.max(1, q.columns.length)}, ${colW})`,
  };
  const perGalRow = (
    label: string,
    pick: (i: number) => number,
    strong?: boolean,
  ) => (
    <React.Fragment key={label}>
      <Label strong={strong}>{label}</Label>
      {q.columns.map((c, i) => (
        <Cell key={c.key} end strong={strong}>
          {price.cols[i].priced ? RATE(pick(i)) : "—"}
        </Cell>
      ))}
    </React.Fragment>
  );

  const pricingTable = (
    <div className="flex flex-col gap-6">
      <div className="overflow-x-auto rounded-lg border border-border">
        <div className="grid min-w-fit" style={grid}>
          {/* WHAT IS QUOTED — a product (or ship-to) per column. */}
          <Label>{byShipto ? "Ship-to" : "Product"}</Label>
          {q.columns.map((c) => (
            <Cell key={c.key}>
              <div className="flex items-center gap-1">
                {/* A BOX ROUND THE SHARED MULTI-PICK CELL, like the grid's
                  other pickers. */}
                <div
                  id={`qm-pick-${c.key}`}
                  className="relative h-9 w-full min-w-0 rounded-md border border-input"
                >
                  <TableCellCombobox
                    aria-label={byShipto ? "Ship-to" : "Product"}
                    value={
                      byShipto
                        ? c.shiptoId
                          ? shiptoName(c.shiptoId)
                          : ""
                        : productName(c.productId)
                    }
                    onChange={(v) => applyPicks(c, [v])}
                    multiple={{ onApply: (picked) => applyPicks(c, picked) }}
                    options={
                      byShipto
                        ? shiptos.map((s) => s.name)
                        : [...PRODUCTS]
                            .sort(
                              (x, y) =>
                                Number(pricedHere(y.id)) -
                                Number(pricedHere(x.id)),
                            )
                            .map((p) => p.name)
                    }
                    taken={q.columns
                      .filter((x) => x.key !== c.key)
                      .map((x) =>
                        byShipto
                          ? x.shiptoId
                            ? shiptoName(x.shiptoId)
                            : ""
                          : productName(x.productId),
                      )
                      .filter(Boolean)}
                    placeholder={
                      byShipto ? "Choose ship-tos" : "Choose products"
                    }
                    disabled={locked}
                  />
                </div>
                {!locked && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove column"
                    onClick={() =>
                      set({ columns: q.columns.filter((x) => x.key !== c.key) })
                    }
                  >
                    <X />
                  </Button>
                )}
              </div>
            </Cell>
          ))}
          {byShipto && (
            <>
              <Label>Product</Label>
              <Wide>
                <Combobox
                  className="w-full"
                  value={productName(q.columns[0]?.productId ?? "")}
                  onValueChange={(v) =>
                    q.columns[0] &&
                    pickProduct(
                      q.columns[0],
                      PRODUCTS.find((p) => p.name === v)?.id ?? "",
                    )
                  }
                  options={PRODUCTS.map((p) => p.name)}
                  placeholder="Choose a product"
                  disabled={locked}
                />
              </Wide>
            </>
          )}
          <Label>Gallons</Label>
          {q.columns.map((c) => (
            <Cell key={c.key}>
              <div className="flex flex-col gap-1.5">
                <Input
                  inputMode="numeric"
                  value={c.gallons ?? ""}
                  placeholder="Enter gallons"
                  aria-label="Gallons"
                  disabled={locked || c.topOff}
                  className="text-right tabular-nums"
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/[^0-9]/g, ""));
                    setCol(c.key, {
                      gallons: e.target.value.trim() === "" ? null : n,
                    });
                  }}
                />
                <label className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  <Checkbox
                    checked={c.topOff}
                    disabled={locked}
                    onCheckedChange={(v) =>
                      setCol(c.key, { topOff: v === true })
                    }
                  />
                  Top-off
                </label>
              </div>
            </Cell>
          ))}

          <Band>Base price</Band>
          <Label>Rate type</Label>
          {q.columns.map((c) => (
            <Cell key={c.key}>
              <Combobox
                className="w-full"
                value={c.rateType ? entName(ctx, c.rateType) : ""}
                onValueChange={(v) => pickRateType(c, v)}
                options={["Custom", ...rateTypes.map((r) => r.name)]}
                placeholder="Choose rate type"
                disabled={locked || !c.productId}
              />
            </Cell>
          ))}
          <Label>Market</Label>
          {q.columns.map((c) => (
            <Cell key={c.key}>
              {c.rateType === CUSTOM ? (
                <span className="flex h-9 items-center text-muted-foreground">
                  Custom base price
                </span>
              ) : (
                <Combobox
                  className="w-full"
                  value={c.market ? entName(ctx, c.market) : ""}
                  onValueChange={(v) => pickMarket(c, v)}
                  options={markets.map((m) => m.name)}
                  placeholder="Choose market"
                  disabled={locked || !c.productId}
                />
              )}
            </Cell>
          ))}
          <Label>Base price ($/gal)</Label>
          {q.columns.map((c) => (
            <Cell key={c.key} end>
              {c.rateType === CUSTOM ? (
                <DecimalInput
                  value={c.base}
                  aria-label="Custom base price"
                  disabled={locked}
                  className="text-right tabular-nums"
                  onValue={(n) => setCol(c.key, { base: n })}
                />
              ) : (
                <span className="flex h-9 items-center justify-end font-medium">
                  {c.base === null ? "—" : RATE(c.base)}
                </span>
              )}
            </Cell>
          ))}

          <Band>Margin & taxes</Band>
          {partLabel("Margin ($/gal)", "margin")}
          {q.columns.map((c) => (
            <Cell key={c.key}>
              <DecimalInput
                value={c.margin}
                placeholder="0.00"
                aria-label="Margin ($/gal)"
                disabled={locked || !c.productId}
                className="text-right tabular-nums"
                onValue={(margin) => setCol(c.key, { margin })}
              />
            </Cell>
          ))}
          {([["Taxes", "tax", "taxes"]] as const).map(([label, kind, key]) => (
            <React.Fragment key={key}>
              {partLabel(label, KEY_PART[key])}
              {q.columns.map((c) => (
                <Cell key={c.key}>
                  <ItemList
                    kind={kind}
                    items={c[key]}
                    library={libraryOf(ctx, kind)}
                    disabled={locked || !c.productId}
                    onChange={(items) => setCol(c.key, { [key]: items })}
                  />
                </Cell>
              ))}
            </React.Fragment>
          ))}

          <Band>Fees, adders & freight</Band>
          {(
            [
              ["Product fees", "fee", "fees"],
              ["Adders", "adder", "adders"],
              ["Freight", "freight", "freight"],
            ] as const
          ).map(([label, kind, key]) => (
            <React.Fragment key={key}>
              {partLabel(label, KEY_PART[key])}
              {q.columns.map((c) => (
                <Cell key={c.key}>
                  <ItemList
                    kind={kind}
                    items={c[key]}
                    library={kind === "freight" ? [] : libraryOf(ctx, kind)}
                    disabled={locked || !c.productId}
                    onChange={(items) => setCol(c.key, { [key]: items })}
                  />
                </Cell>
              ))}
            </React.Fragment>
          ))}

          <Band>Quote-wide charges</Band>
          {partLabel("Fees", "quoteFees")}
          <Wide>
            <ItemList
              kind="quoteFee"
              items={q.quoteFees}
              library={quoteFeeLibrary(ctx, price.gallons)}
              amounts={
                new Map(price.quoteFees.map((f) => [f.item.id, f.amount]))
              }
              disabled={locked}
              onChange={(quoteFees) => set({ quoteFees })}
            />
          </Wide>
          {partLabel("Sales tax", "salesTax")}
          <Wide>
            <ItemList
              kind="salesTax"
              items={q.salesTax}
              library={salesTaxLibrary(
                ctx,
                byShipto ? (q.columns[0]?.shiptoId ?? "") : q.shiptoId,
              )}
              amounts={
                new Map(price.salesTax.map((t) => [t.item.id, t.amount]))
              }
              disabled={locked}
              onChange={(salesTax) => set({ salesTax })}
            />
          </Wide>

          <Band>Price per gallon</Band>
          {perGalRow("Base price", (i) => price.cols[i].base)}
          {perGalRow("Margin", (i) => price.cols[i].margin)}
          {perGalRow("Freight", (i) => price.cols[i].freight)}
          {perGalRow("Adders", (i) => price.cols[i].adders)}
          {perGalRow("Before tax & fees", (i) => price.cols[i].before, true)}
          {perGalRow("Taxes", (i) => price.cols[i].taxes)}
          {perGalRow("Product fees", (i) => price.cols[i].fees)}
          {perGalRow("Net price", (i) => price.cols[i].net, true)}
          <Label strong>Line total</Label>
          {q.columns.map((c, i) => (
            <Cell key={c.key} end strong>
              {!price.cols[i].priced ? (
                "—"
              ) : price.cols[i].galKnown ? (
                MONEY(price.cols[i].total)
              ) : (
                <span className="text-xs font-normal text-muted-foreground">{`Set on the order · ${MONEY(price.cols[i].net)} at 1 gal`}</span>
              )}
            </Cell>
          ))}
        </div>
      </div>
      {/* THE TOTAL STANDS APART from the per-gallon build-up. */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <div className="grid min-w-fit" style={grid}>
          <Band>Quote total</Band>
          <Label>Products (line totals)</Label>
          <Wide>
            <span className="flex justify-end tabular-nums">
              {price.galKnown
                ? MONEY(price.products)
                : `Set on the order · ${MONEY(price.products)} at 1 gal`}
            </span>
          </Wide>
          <Label>Quote-wide fees</Label>
          <Wide>
            <ul className="flex flex-col gap-1">
              {price.quoteFees.length === 0 && (
                <li className="text-muted-foreground">None</li>
              )}
              {price.quoteFees.map((f) => (
                <li
                  key={f.item.id}
                  className="flex justify-between gap-3 tabular-nums"
                >
                  <span className="text-muted-foreground">
                    {f.item.name || "Custom fee"}
                  </span>
                  {MONEY(f.amount)}
                </li>
              ))}
            </ul>
          </Wide>
          <Label>Sales tax</Label>
          <Wide>
            <ul className="flex flex-col gap-1">
              {price.salesTax.length === 0 && (
                <li className="text-muted-foreground">None</li>
              )}
              {price.salesTax.map((t) => (
                <li
                  key={t.item.id}
                  className="flex justify-between gap-3 tabular-nums"
                >
                  <span className="text-muted-foreground">{`${t.item.name || "Custom sales tax"} (${t.item.value}%)`}</span>
                  {MONEY(t.amount)}
                </li>
              ))}
            </ul>
          </Wide>
          <div className="border-r border-border bg-fp-table-header px-3 py-2.5 text-sm font-semibold">
            Total
          </div>
          <div className="col-[2/-1] bg-fp-table-header px-3 py-2.5 text-right text-sm font-semibold tabular-nums">
            {price.galKnown
              ? MONEY(price.total)
              : `Set on the order · ${MONEY(price.total)} at 1 gal`}
          </div>
        </div>
      </div>
    </div>
  );

  // ------------------------------------------------------------- form --

  const form = (
    <fieldset className="flex min-w-0 flex-col gap-10">
      <SheetSection title="Quote type">
        <SheetField label="Delivered by">
          <ChoiceCards<DeliveredBy>
            label="Delivered by"
            cols={2}
            value={q.deliveredBy}
            disabled={locked}
            onChange={pickDelivered}
            options={[
              {
                value: "fleetpanda",
                title: "FleetPanda",
                desc: "Delivered by your fleet in FleetPanda Dispatch",
              },
              {
                value: "3pl",
                title: "3PL",
                desc: "Brokered to a carrier through FleetPanda 3PL",
              },
            ]}
          />
        </SheetField>
        <SheetField label="Layout">
          <ChoiceCards<Template>
            label="Layout"
            cols={3}
            value={q.template}
            disabled={locked}
            onChange={pickTemplate}
            options={[
              {
                value: "single",
                title: TEMPLATE_LABEL.single,
                desc: "1 ship-to · 1 product",
              },
              {
                value: "multiProduct",
                title: TEMPLATE_LABEL.multiProduct,
                desc: "1 ship-to · many products",
              },
              {
                value: "multiShipto",
                title: TEMPLATE_LABEL.multiShipto,
                desc: "1 product · many ship-tos",
              },
            ]}
          />
        </SheetField>
      </SheetSection>

      <SheetSection title="Customer & delivery" id="qm-customer">
        {/* EVERY ROW SPLITS AT THE SAME HALFWAY EDGE (DS ui §10e). */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <SheetField label="Customer" required>
            <Combobox
              className="w-full"
              value={customer?.name ?? ""}
              onValueChange={pickCustomer}
              options={CUSTOMERS.map((c) => c.name)}
              placeholder="Select customer"
              searchPlaceholder="Search customers…"
              disabled={locked}
            />
          </SheetField>
          {!byShipto && (
            <SheetField label="Ship-to address" required>
              <Combobox
                className="w-full"
                value={q.shiptoId ? shiptoName(q.shiptoId) : ""}
                onValueChange={(v) =>
                  pickShipto(shiptos.find((s) => s.name === v)?.id ?? "")
                }
                options={shiptos.map((s) => s.name)}
                placeholder={
                  customer ? "Select ship-to" : "Choose a customer first"
                }
                disabled={locked}
              />
            </SheetField>
          )}
          <SheetField label="Customer email">
            <Input
              type="email"
              value={q.email}
              placeholder="name@customer.com"
              disabled={locked}
              onChange={(e) => set({ email: e.target.value })}
            />
          </SheetField>
          <div
            className={`grid grid-cols-2 gap-x-6 ${byShipto ? "col-span-2" : ""}`}
          >
            {(
              [
                ["Valid through", "validThrough"],
                ["Delivery date", "deliveryDate"],
              ] as const
            ).map(([label, key]) => (
              <SheetField key={key} label={label} required>
                <DatePopover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full justify-start font-normal"
                      disabled={locked}
                    >
                      <CalendarDays />
                      {fullDate(q[key])}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <DatePanel
                      selected={dateOf(q[key])}
                      onSelect={(d) => d && set({ [key]: keyOf(d) })}
                    />
                  </PopoverContent>
                </DatePopover>
              </SheetField>
            ))}
          </div>
        </div>
      </SheetSection>

      <SheetSection
        title="Products & pricing"
        id="qm-pricing"
        action={
          <Button variant="outline" size="sm" onClick={pressAdd}>
            <Plus />
            {byShipto ? "Add ship-to" : "Add product"}
          </Button>
        }
      >
        {q.columns.length === 0 ? (
          <Combobox
            className="w-full"
            value=""
            onValueChange={() => {}}
            options={[]}
            placeholder={byShipto ? "Choose a ship-to" : "Choose a product"}
            disabled
          />
        ) : (
          <div className="flex flex-col gap-3">
            {unpriced.length > 0 && (
              <BannerInline status="caution" title="Cannot finish pricing yet">
                {`${unpriced.map((c) => (byShipto ? shiptoName(c.shiptoId) : productName(c.productId))).join(", ")}: enter a base rate; it has no pricing setup. Incomplete items do not count toward the total.`}
              </BannerInline>
            )}
            {noGallons && (
              <BannerInline status="info">
                No gallons entered. Prices shown are for 1 gallon.
              </BannerInline>
            )}
            {ranged.length > 0 && (
              <BannerInline status="caution" title="Range-based">
                {`${ranged.map((f) => f.name).join(", ")} depend on the gallons delivered; the order's gallons set the final rate.`}
              </BannerInline>
            )}
            {pricingTable}
          </div>
        )}
      </SheetSection>

      <SheetSection title="Customer notes">
        <Textarea
          value={q.notes}
          disabled={locked}
          onChange={(e) => set({ notes: e.target.value })}
          className="min-h-24"
          aria-label="Customer notes"
        />
      </SheetSection>
    </fieldset>
  );

  return (
    <>
      <RecordSheet
        open
        onOpenChange={(o) => !o && close()}
        mode={creating ? "create" : "edit"}
        width={1360}
        editTitle={`Quote #: ${q.no}`}
        createTitle="Create quote"
        createAction="Preview and send"
        showCancel={false}
        headerAside={
          <DraftStatusChip tone={QUOTE_STATUS_TONE[q.stage]} label={q.stage} />
        }
        footerBanner={
          q.stage === "Draft" && pendingShown ? (
            <PendingStrip
              tone="caution"
              pending={pending}
              clearLabel="Everything this quote needs is filled in"
            />
          ) : undefined
        }
        footerPrimary={footerPrimary}
        onSubmit={() => {}}
      >
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {form}
          <SheetRail>
            <SummaryCard title="Quote total">
              <dl className="flex flex-col">
                <RailRow
                  variant="line"
                  label="Products"
                  value={MONEY(price.products)}
                />
                <RailRow
                  variant="line"
                  label="Quote-wide fees"
                  value={MONEY(price.quoteFeesTotal)}
                />
                <RailRow
                  variant="line"
                  label="Sales tax"
                  value={MONEY(price.salesTaxTotal)}
                />
              </dl>
              <div
                aria-hidden
                className="border-t border-dashed border-border"
              />
              <dl className="flex flex-col">
                <RailRow
                  variant="line"
                  label="Gallons"
                  value={
                    price.galKnown ? price.gallons.toLocaleString() : "At 1 gal"
                  }
                />
                <RailRow
                  variant="total"
                  label="Total"
                  value={MONEY(price.total)}
                />
              </dl>
            </SummaryCard>
            <QuotePreviewCard q={q} onExpand={() => setPreviewOpen(true)} />
            <ActivityCard
              entries={q.audit.map((a) => ({
                at: a.at,
                by: a.by,
                changes: [a.text],
              }))}
            />
          </SheetRail>
        </div>
      </RecordSheet>

      <QuoteEmailSheet q={q} open={previewOpen} onOpenChange={setPreviewOpen} />

      {sendOpen && (
        <RecordSheet
          open
          level={2}
          width={1200}
          onOpenChange={(o) => !o && setSendOpen(false)}
          mode="create"
          editTitle=""
          createTitle={`Send quote ${q.no}`}
          createAction="Send"
          showCancel={false}
          onSubmit={() => {}}
          footerPrimary={
            <Button
              disabled={!subjectOf(q).trim()}
              onClick={() => {
                send();
                setSendOpen(false);
              }}
            >
              <Send />
              Send
            </Button>
          }
        >
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <SheetSection title="Email">
              <SheetField label="Subject">
                <Input
                  value={subjectOf(q)}
                  onChange={(e) => set({ emailSubject: e.target.value })}
                />
              </SheetField>
              <SheetField label="Message">
                <Textarea
                  value={bodyOf(q)}
                  onChange={(e) => set({ emailBody: e.target.value })}
                  className="min-h-60"
                />
              </SheetField>
            </SheetSection>
            <QuoteEmailView q={q} />
          </div>
        </RecordSheet>
      )}
    </>
  );
}

export { ME };

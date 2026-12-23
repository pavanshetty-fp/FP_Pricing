import * as React from "react";
import { toast } from "sonner";
import {
  Ban,
  Calculator,
  CheckCheck,
  Download,
  FilePlus2,
  FileSignature,
  FileUp,
  Gauge,
  ListOrdered,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  PencilLine,
  RefreshCw,
  ScrollText,
  Split,
  Trash2,
  Truck,
  Undo2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { AlertBanner, type BannerAlert } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Pill } from "@/components/ui/pill";
import type { CodeDiscTone } from "@/components/ui/code-disc";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import type { ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet } from "../RecordSheet";
import { ActivityCard, RailCard, RailRow, SheetRail, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { kindTone } from "../statusKind";
import { DocumentsCell } from "../masterdata/assetParts";
import { RecordViews, type ViewRow, type ViewTab } from "../masterdata/RecordViews";
import { FIGURE_STRIP, Figure, WORK_AREA, useDockedWorkArea } from "../masterdata/sheetParts";
import { NOW, plural } from "./changeLog";
import { fitColumns } from "./fitColumns";
import { CountList, countText } from "./CountList";
import { ShiptoCount } from "./customerShiptoParts";
import { InfoFigure } from "./ChangeSheet";
import { goPricing } from "./pricingNav";
import { cityOf, customerOf, productOf, shiptoOf, shiptosOfCustomer, stateOf } from "./seed";
import {
  APPLIES_LABEL,
  BASIS_LABEL,
  BLOCK_LABEL,
  benchmarkRate,
  comparisonLabel,
  ENTRY_LABEL,
  FULFILLMENT_LABEL,
  KIND_LABEL,
  OVERAGE_LABEL,
  PAYMENT_LABEL,
  RECON_KIND,
  RECON_LABEL,
  STATUS_KIND,
  STATUS_LABEL,
  STATUS_ORDER,
  STEP_LABEL,
  applyUpdate,
  assetOf,
  reachOf,
  assetsOfCustomer,
  billingOf,
  canDelete,
  contractById,
  deleteContract,
  fmtDay,
  lastPosted,
  pendingOf,
  reconOf,
  restoreContract,
  reviewUpdate,
  sameLine,
  setNotes,
  stepOf,
  termChange,
  useContracts,
  withdrawUpdate,
  type Contract,
  type LedgerEntry,
  type TermKey,
  type Usage,
} from "./contracts";
import { AckSheet, ContractFormSheet, DocumentSheet, OrderSheet, PaymentSheet, ReleaseDialog, SimulateSheet, UpdateSheet, gal, money2, money4, type Opened } from "./ContractForms";

/*
  CONTRACT MANAGEMENT — THE PAGES (Yash, 2026-12-21). A rail item with its
  own sub-nav, as Price notices: Contracts (the shared list, with a board by
  stage), Usage (the ledger — the page to audit and reconcile), Blocked
  orders, Delivery balances, Selection rules and Settings. A contract opens
  in the shared RecordSheet on the 360 layout: figures on top, its tables as
  tabs, the right column's cards.
*/

export const dash = <span className="text-muted-foreground">—</span>;
const productsText = (c: Contract) => c.productIds.map((p) => productOf(p).name).join(", ");
export const scopeText = (c: Contract) =>
  c.appliesTo === "customer"
    ? "All ship-tos"
    : c.appliesTo === "shiptos"
      ? c.shiptoIds.length === 1
        ? shiptoOf(c.shiptoIds[0]).name
        : plural(c.shiptoIds.length, "ship-to")
      : c.assetIds.length === 1
        ? `Asset · ${c.assetIds[0]}`
        : plural(c.assetIds.length, "asset");
const placeText = (c: Contract) => `${c.market || "All markets"} · ${c.county || "All counties"}`;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const validText = (c: Pick<Contract, "start" | "end">) => `${fmtDay(c.start)} – ${fmtDay(c.end)}`;

/** WHO A CONTRACT APPLIES TO — the count opens its ship-tos (with address) or its assets. */
export function AppliesTo({ c, level }: { c: Contract; level: 1 | 2 }) {
  if (c.appliesTo === "assets")
    return <CountList one="asset" title={`${c.code} assets`} items={c.assetIds.map((a) => ({ name: a, below: [shiptoOf(assetOf(a)?.shiptoId ?? "")?.name, assetOf(a)?.equipment].filter(Boolean).join(" · ") }))} />;
  return <ShiptoCount inCell level={level} shiptoIds={reachOf(c)} label={scopeText(c)} title={`${c.code} ship-tos`} />;
}

/** A page to land on with its filter on — read once by the page. */
let landing: { key: string; facets: string[]; open?: string } | null = null;
/** Go to a contract page — with its filter on, or with one contract open. */
export function go(key: string, facets: string[] = [], open?: string) {
  landing = { key, facets, open };
  goPricing(key);
}
export function useLanding(key: string) {
  const [apply] = React.useState(() => {
    if (landing?.key !== key) return undefined;
    const ids = landing.facets;
    const open = landing.open;
    landing = null;
    return { ids, n: Date.now(), open };
  });
  return apply;
}

/** What a contract needs looked at, worst first. */
export function alertOf(c: Contract, u: Usage) {
  if (u.status === "exhausted") return { kind: "critical" as const, text: "Allocation exhausted" };
  if (u.blocked) return { kind: "critical" as const, text: `${plural(u.blocked, "order")} blocked` };
  if (pendingOf(c)) return { kind: "info" as const, text: "Update pending" };
  if (u.status === "active" && u.used * 100 >= c.alertAt) return { kind: "caution" as const, text: "Allocation running low" };
  if (u.overage) return { kind: "caution" as const, text: `${gal(u.overage)} gal overage` };
  return null;
}

/** The invoices of the orders a contract drew on. */
const invoicesFor = (c: Contract, s: ReturnType<typeof useContracts>) =>
  [...new Set(s.ledger.filter((e) => e.contractId === c.id && e.kind !== "reserved").map((e) => e.line.id))].map((id) => s.invoices.get(id)).filter((i): i is NonNullable<typeof i> => !!i);

// ----------------------------------------------------------------- the host --

/** The sheets every contract page opens — one place, so every page agrees. */
export function ContractSheets({ open, setOpen }: { open: Opened | null; setOpen: React.Dispatch<React.SetStateAction<Opened | null>> }) {
  const [over, setOver] = React.useState<Opened | null>(null);
  const base = open?.sheet === "contract" ? open : null;
  const top = base ? over : open;
  React.useEffect(() => setOver(null), [base?.id]);
  const level = base ? 2 : 1;
  const close = () => (base ? setOver(null) : setOpen(null));
  return (
    <>
      {base && <ContractSheet key={base.id} id={base.id} tab={base.tab} picked={base.picked} onClose={() => setOpen(null)} onAct={(o) => (o.sheet === "contract" ? setOpen(o) : setOver(o))} />}
      {top?.sheet === "form" && (
        <ContractFormSheet
          key={`${top.kind}:${top.fromId ?? "new"}`}
          kind={top.kind}
          fromId={top.fromId}
          level={level}
          onClose={close}
          onCreated={(id) => {
            setOver(null);
            setOpen({ sheet: "contract", id });
          }}
        />
      )}
      {top?.sheet === "update" && <UpdateSheet key={`update:${top.id}`} id={top.id} split={top.split} level={level} onClose={close} />}
      {top?.sheet === "order" && (top.simulate ? <SimulateSheet key={`simulate:${top.id}`} id={top.id} level={level} onClose={close} /> : <OrderSheet key={`order:${top.id}`} id={top.id} level={level} onClose={close} />)}
            {top?.sheet === "payment" && <PaymentSheet id={top.id} level={level} onClose={close} />}
      {top?.sheet === "document" && <DocumentSheet id={top.id} level={level} onClose={close} />}
      {top?.sheet === "release" && <ReleaseDialog key={`release:${top.id}`} id={top.id} onClose={close} />}
      {top?.sheet === "ack" && <AckSheet id={top.id} level={level} onClose={close} />}
    </>
  );
}

// ---------------------------------------------------------------- contracts --

type CKey = "contract" | "customer" | "products" | "price" | "used" | "available" | "valid" | "status" | "alert" | "blocked" | "overage" | "appliesTo" | "owner" | "actions";
const CONTRACT_COLUMNS: ListColumn<CKey>[] = [
  { key: "contract", label: "Contract", width: 150, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "products", label: "Fuel products", width: 200, sortable: true },
  { key: "price", label: "Contract price ($/gal)", width: 120, sortable: true },
  { key: "used", label: "Consumption (gal)", width: 170, sortable: true },
  { key: "available", label: "Available (gal)", width: 130, sortable: true },
  { key: "valid", label: "Valid through", width: 140, sortable: true },
  { key: "status", label: "Status", width: 120, sortable: true },
  { key: "alert", label: "Allocation alert", width: 170, sortable: true },
  { key: "blocked", label: "Blocked orders", width: 130, sortable: true },
  { key: "overage", label: "Overage", width: 190, sortable: true },
  { key: "appliesTo", label: "Applies to", width: 160, sortable: true },
  { key: "owner", label: "Owner", width: 140, sortable: true },
  { key: "actions", label: "", width: 44 },
];

/* THE CONTRACT'S KIND AS ITS CODE DISC (the board's type disc): New, Renewal, Additional volume. */
const KIND_CODE: Record<Contract["kind"], string> = { new: "N", renewal: "R", volume: "V" };
const KIND_TONE: Record<Contract["kind"], CodeDiscTone> = { new: "pastel-blue", renewal: "pastel-violet", volume: "pastel-amber" };
const LANE_COLOR = { upcoming: "blue", queued: "cyan", active: "green", exhausted: "orange", expired: "grey", terminated: "grey" } as const;

export function ContractsScreen() {
  const s = useContracts();
  const landed = useLanding("pricing-contracts-list");
  const [open, setOpen] = React.useState<Opened | null>(landed?.open ? { sheet: "contract", id: landed.open } : null);
  const [hiddenAlerts, setHiddenAlerts] = React.useState<Set<string>>(new Set());
  const [apply, setApply] = React.useState<{ ids: string[]; n: number } | undefined>(landed);
  const u = (c: Contract) => s.usage.get(c.id)!;

  const text = (c: Contract, key: CKey): string => {
    const x = u(c);
    switch (key) {
      case "contract":
        return c.code;
      case "customer":
        return customerOf(c.customerId).name;
      case "products":
        return productsText(c);
      case "price":
        return c.split ? `${money4(Math.min(...c.productTerms.map((p) => p.price)))} – ${money4(Math.max(...c.productTerms.map((p) => p.price)))}` : money4(c.price);
      case "used":
        return `${gal(x.delivered)} / ${gal(c.gallons)}`;
      case "available":
        return gal(x.available);
      case "valid":
        return fmtDay(c.end);
      case "status":
        return STATUS_LABEL[x.status];
      case "alert":
        return alertOf(c, x)?.text ?? "—";
      case "blocked":
        return x.blocked ? plural(x.blocked, "order") : "—";
      case "overage":
        return OVERAGE_LABEL[c.overage];
      case "appliesTo":
        return scopeText(c);
      case "owner":
        return c.owner;
      default:
        return "";
    }
  };
  const linesOf = (c: Contract, k: CKey) =>
    k === "contract" ? [c.code, KIND_LABEL[c.kind]] : k === "customer" ? [text(c, k), scopeText(c)] : k === "used" ? [text(c, k), "100% used"] : k === "products" ? [countText(c.productIds.map((p) => productOf(p).name), "product")] : [text(c, k)];
  const columns = React.useMemo(() => fitColumns(CONTRACT_COLUMNS, s.contracts, linesOf, ["status", "alert"]), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const byAlert = (t: string) => () => setApply({ ids: [`alert:${t}`], n: Date.now() });

  const exhausted = s.contracts.filter((c) => u(c).status === "exhausted");
  const low = s.contracts.filter((c) => alertOf(c, u(c))?.text === "Allocation running low");
  const pending = s.contracts.filter((c) => pendingOf(c));
  const alerts = (
    [
      s.blocked.length > 0 && {
        id: "blocked",
        status: "warning" as const,
        tag: "Needs action",
        title: `${plural(s.blocked.length, "order")} blocked`,
        count: s.blocked.length,
        onApply: () => go("pricing-contracts-blocked"),
        items: s.blocked.map((b) => {
          const c = contractById(b.contractId)!;
          return {
            id: b.line.id,
            title: `${b.line.orderId} · ${gal(b.line.gallons)} gal ${productOf(b.line.productId).name}`,
            detail: `${c.code} · ${BLOCK_LABEL[b.reason]}`,
            action: (
              <Button variant="outline" size="xs" onClick={() => setOpen({ sheet: "contract", id: c.id, tab: "orders" })}>
                Review contract
              </Button>
            ),
          };
        }),
      },
      exhausted.length > 0 && { id: "exhausted", status: "warning" as const, tag: "Needs action", title: `${plural(exhausted.length, "contract")} exhausted`, onApply: byAlert("Allocation exhausted") },
      low.length > 0 && { id: "low", status: "caution" as const, tag: "Caution", title: `${plural(low.length, "contract")} running low`, onApply: byAlert("Allocation running low") },
      pending.length > 0 && { id: "pending", status: "info" as const, tag: "Review", title: `${plural(pending.length, "update")} pending`, onApply: byAlert("Update pending") },
    ] as (BannerAlert | false)[]
  ).filter((a): a is BannerAlert => !!a && !hiddenAlerts.has(a.id));
  const hide = (id: string) => setHiddenAlerts((d) => new Set(d).add(id));

  const active = s.contracts.filter((c) => u(c).status === "active");
  const facets: ListFacet[] = [
    { key: "customer", label: "Customer", options: [...new Set(s.contracts.map((c) => text(c, "customer")))].sort() },
    { key: "product", label: "Fuel product", options: [...new Set(s.contracts.flatMap((c) => c.productIds.map((p) => productOf(p).name)))].sort() },
    { key: "status", label: "Status", options: STATUS_ORDER.map((k) => STATUS_LABEL[k]) },
    { key: "alert", label: "Allocation alert", options: [...new Set(s.contracts.map((c) => text(c, "alert")).filter((t) => t !== "—"))].sort() },
    { key: "overage", label: "Overage", options: Object.values(OVERAGE_LABEL) },
    { key: "kind", label: "Kind", options: Object.values(KIND_LABEL) },
    { key: "appliesTo", label: "Applies to", options: Object.values(APPLIES_LABEL) },
  ];

  return (
    <>
      <StandardList<Contract, CKey>
        rows={s.contracts}
        columns={columns}
        defaultHidden={["overage", "appliesTo", "owner"]}
        rowId={(c) => c.id}
        text={text}
        sortValue={(c, key) =>
          key === "price"
            ? c.price
            : key === "used"
              ? u(c).delivered
              : key === "available"
                ? u(c).available
                : key === "valid"
                  ? c.end
                  : key === "contract"
                    ? c.code
                    : key === "blocked"
                      ? u(c).blocked
                      : key === "status"
                        ? STATUS_ORDER.indexOf(u(c).status)
                        : undefined
        }
        renderCell={(c, key) => {
          const x = u(c);
          if (key === "contract")
            return (
              <span className="flex flex-col">
                <span className="font-medium">{c.code}</span>
                <span className="text-xs text-muted-foreground">{KIND_LABEL[c.kind]}</span>
              </span>
            );
          if (key === "customer")
            return (
              <span className="flex min-w-0 flex-col">
                <span className="truncate" title={text(c, key)}>
                  {text(c, key)}
                </span>
                <span className="text-xs text-muted-foreground">{scopeText(c)}</span>
              </span>
            );
          if (key === "products")
            return <CountList one="product" title={`${c.code} products`} items={c.productIds.map((p) => productOf(p).name)} />;
          if (key === "appliesTo") return <AppliesTo c={c} level={1} />;
          if (key === "used")
            return (
              <span className="flex flex-col">
                <span className="tabular-nums">{text(c, key)}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{`${Math.round((x.delivered / c.gallons) * 100)}% used`}</span>
              </span>
            );
          if (key === "status") return <Pill kind={STATUS_KIND[x.status]}>{STATUS_LABEL[x.status]}</Pill>;
          if (key === "alert") {
            const a = alertOf(c, x);
            return a ? <Pill kind={a.kind}>{a.text}</Pill> : dash;
          }
          if (key === "blocked")
            return x.blocked ? (
              <Button
                variant="link"
                size="xs"
                className="h-auto p-0"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen({ sheet: "contract", id: c.id, tab: "orders", picked: ["status:Blocked"] });
                }}
              >
                {text(c, key)}
              </Button>
            ) : (
              dash
            );
          const t = text(c, key);
          return (
            <span className="block truncate tabular-nums" title={t}>
              {t}
            </span>
          );
        }}
        rowMenu={(c) => <ContractMenu c={c} onAct={setOpen} />}
        facets={facets}
        facetValues={(c, f) => (f === "product" ? c.productIds.map((p) => productOf(p).name) : f === "kind" ? [KIND_LABEL[c.kind]] : f === "appliesTo" ? [APPLIES_LABEL[c.appliesTo]] : [text(c, f as CKey)])}
        above={
          /* THE ACTIVITY FEED'S STRIP (Yash, 2026-12-21): one bordered strip of InfoFigures, the definition behind ⓘ.
             Three since Remaining gallons left (Yash, 2026-12-22), so three equal columns. */
          <div className={cn(FIGURE_STRIP, "grid-cols-3 divide-x lg:grid-cols-3")}>
            <InfoFigure
              label="Active contracts"
              info={<p>Contracts drawing gallons today. Upcoming, next-in-line, exhausted and ended contracts are not counted.</p>}
              value={String(active.length)}
              note={`of ${s.contracts.length}`}
              onOpen={() => setApply({ ids: ["status:Active"], n: Date.now() })}
              openLabel="View active contracts"
            />
            <InfoFigure
              label="Near exhaustion"
              info={<p>Active contracts past their allocation alert, and contracts with no gallons left.</p>}
              value={String(low.length + exhausted.length)}
              note={`${exhausted.length} exhausted`}
              onOpen={() => setApply({ ids: ["alert:Allocation running low", "alert:Allocation exhausted"], n: Date.now() })}
              openLabel="View contracts"
            />
            <InfoFigure
              label="Pending updates"
              info={<p>Proposed updates not yet applied — waiting for review, for the customer's acknowledgement, or for their effective date.</p>}
              value={String(pending.length)}
              note={pending.length ? STEP_LABEL[stepOf(pendingOf(pending[0])!)] : "None"}
              onOpen={pending.length ? byAlert("Update pending") : undefined}
              openLabel="View contracts"
            />
          </div>
        }
        banner={
          alerts.length ? (
            <AlertBanner
              alerts={alerts}
              onDismiss={hide}
              onSnooze={(id) => {
                hide(id);
                toast.message("Snoozed");
              }}
            />
          ) : undefined
        }
        applyFacets={apply}
        groupDims={[
          { key: "customer", label: "Customer", hides: "customer", valuesOf: (c: Contract) => [text(c, "customer")] },
          { key: "status", label: "Status", hides: "status", order: STATUS_ORDER.map((k) => STATUS_LABEL[k]), valuesOf: (c: Contract) => [text(c, "status")] },
          { key: "product", label: "Fuel product", valuesOf: (c: Contract) => c.productIds.map((p) => productOf(p).name) },
          { key: "alert", label: "Allocation alert", hides: "alert", valuesOf: (c: Contract) => [text(c, "alert")] },
          { key: "valid", label: "Valid through", valuesOf: (c: Contract) => [new Date(c.end).toLocaleDateString("en-US", { month: "long", year: "numeric" })] },
        ]}
        board={{
          lanes: STATUS_ORDER.map((k) => ({ key: STATUS_LABEL[k], color: LANE_COLOR[k] })),
          laneOf: (c) => STATUS_LABEL[u(c).status],
          card: (c) => {
            const x = u(c);
            const a = alertOf(c, x);
            return {
              id: c.id,
              title: c.code,
              code: { text: KIND_CODE[c.kind], label: KIND_LABEL[c.kind], tone: KIND_TONE[c.kind] },
              badges: a ? [{ label: a.text, tone: a.kind }] : [],
              /* AS SERVICE'S WORK ORDER CARD (Yash, 2026-12-21): each line leads
                 with its icon and shows one fact; the rest is on the icon's
                 hover. Who, what, how much is left, then when. */
              units: [
                {
                  kind: "stack" as const,
                  key: "customer",
                  heading: "Customer",
                  lines: [
                    { text: customerOf(c.customerId).name, level: 1 as const },
                    { text: scopeText(c), level: 2 as const },
                    { text: placeText(c), level: 3 as const },
                  ],
                },
                {
                  kind: "stack" as const,
                  key: "fuel",
                  heading: "Fuel products",
                  lines: [
                    { text: countText(c.productIds.map((p) => productOf(p).name), "product"), level: 1 as const },
                    { text: c.split ? "Rates by product" : `${money4(c.price)}/gal`, level: 2 as const },
                    ...(c.split
                      ? c.productTerms.map((p) => ({ text: `${productOf(p.productId).name} · ${money4(p.price)}/gal · ${gal(p.gallons)} gal`, level: 2 as const }))
                      : c.productIds.map((p) => ({ text: productOf(p).name, level: 2 as const }))),
                    { text: BASIS_LABEL[c.basis], level: 3 as const },
                  ],
                },
                {
                  kind: "stack" as const,
                  key: "allocation",
                  heading: "Allocation",
                  lines: [
                    { text: `${gal(x.available)} of ${gal(c.gallons)} gal available`, level: 1 as const },
                    { text: `${gal(x.delivered)} gal delivered`, level: 2 as const },
                    { text: `${gal(x.reserved)} gal reserved`, level: 2 as const },
                    ...(x.overage ? [{ text: `${gal(x.overage)} gal overage`, level: 2 as const }] : []),
                  ],
                },
                { kind: "stack" as const, key: "validity", heading: "Valid", lines: [{ text: validText(c), level: 1 as const }] },
              ],
            };
          },
        }}
        storageKey="pricing-contracts"
        noun="contracts"
        nounOne="contract"
        searchPlaceholder="Search contracts…"
        ctaLabel="Create contract"
        onCreate={() => setOpen({ sheet: "form", kind: "new", fromId: null })}
        onOpen={(c) => setOpen({ sheet: "contract", id: c.id })}
        openLabel={(c) => `Open ${c.code}`}
        emptyIcon={<FileSignature />}
      />
      <ContractSheets open={open} setOpen={setOpen} />
    </>
  );
}

/** The acts on a contract — its row ⋯ and its sheet's ⋯ say the same. */
/** A waiting update's next step — review, acknowledgement, then apply. */
function StepItem({ c, onAct }: { c: Contract; onAct: (o: Opened) => void }) {
  const pending = pendingOf(c)!;
  const step = stepOf(pending);
  if (step === "review")
    return (
      <DropdownMenuItem
        onSelect={() => {
          reviewUpdate(c.id);
          toast.success(`Review recorded · ${pending.reviewRole}`);
        }}
      >
        <CheckCheck />
        Record review
      </DropdownMenuItem>
    );
  if (step === "acknowledge")
    return (
      <DropdownMenuItem onSelect={() => onAct({ sheet: "ack", id: c.id })}>
        <UserCheck />
        Record acknowledgement
      </DropdownMenuItem>
    );
  return (
    <DropdownMenuItem
      onSelect={() => {
        if (pending.effective > NOW) return void toast.message(`This update applies from ${fmtDay(pending.effective)}`);
        applyUpdate(c.id);
        toast.success(pending.type === "terminate" ? `${c.code} terminated` : `${c.code} updated to version ${c.version + 1}`);
      }}
    >
      {pending.type === "terminate" ? <Ban /> : <PencilLine />}
      {pending.type === "terminate" ? "Terminate contract" : "Apply update"}
    </DropdownMenuItem>
  );
}

function ContractMenuItems({ c, onAct, inSheet = false }: { c: Contract; onAct: (o: Opened) => void; inSheet?: boolean }) {
  const s = useContracts();
  const st = s.usage.get(c.id)!.status;
  const ended = st === "terminated" || st === "expired";
  const pending = pendingOf(c);
  const say = (m: string) => () => toast.message(m);
  return (
    <>
      {!inSheet && (
        <DropdownMenuItem onSelect={() => onAct({ sheet: "contract", id: c.id })}>
          <ScrollText />
          Open
        </DropdownMenuItem>
      )}
      {pending && <StepItem c={c} onAct={onAct} />}
      <DropdownMenuItem
        onSelect={
          ended
            ? say(`${c.code} has ended. Renew it instead.`)
            : st === "exhausted"
              ? say(`${c.code} is exhausted. Renew it or add volume instead.`)
              : pending
                ? say(`${c.code} already has an update pending. Apply or withdraw it first.`)
                : () => onAct({ sheet: "update", id: c.id })
        }
      >
        <PencilLine />
        Propose update
      </DropdownMenuItem>
      {inSheet && pending && (
        <DropdownMenuItem
          onSelect={() => {
            withdrawUpdate(c.id);
            toast.success("Update withdrawn");
          }}
        >
          <Undo2 />
          Withdraw update
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => onAct({ sheet: "form", kind: "renewal", fromId: c.id })}>
        <RefreshCw />
        Renew contract
      </DropdownMenuItem>
      {/* In the record, what the footer shows is not repeated here. */}
      {(!inSheet || ended) && (
        <DropdownMenuItem onSelect={ended ? say(`${c.code} has ended. Renew it instead.`) : () => onAct({ sheet: "form", kind: "volume", fromId: c.id })}>
          <FilePlus2 />
          Additional volume contract
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      {!(inSheet && st === "active") && (
        <DropdownMenuItem onSelect={ended ? say(`${c.code} has ended. New orders need a live contract.`) : () => onAct({ sheet: "order", id: c.id })}>
          <Truck />
          Create order
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={ended ? say(`${c.code} has ended. There is nothing left to simulate.`) : () => onAct({ sheet: "order", id: c.id, simulate: true })}>
        <Calculator />
        Simulate order
      </DropdownMenuItem>
      {inSheet && (
        <>
          {c.productIds.length > 1 && !c.split && (
            <DropdownMenuItem onSelect={ended || pending ? say(ended ? `${c.code} has ended.` : "Apply or withdraw the pending update first.") : () => onAct({ sheet: "update", id: c.id, split: true })}>
              <Split />
              Split product terms
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => onAct({ sheet: "payment", id: c.id })}>
            <Wallet />
            Record payment
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAct({ sheet: "document", id: c.id })}>
            <FileUp />
            Add document
          </DropdownMenuItem>
        </>
      )}
      <DropdownMenuSeparator />
      {!inSheet && (
        <DropdownMenuItem onSelect={() => onAct({ sheet: "contract", id: c.id, tab: "usage" })}>
          <ListOrdered />
          View allocation
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => toast.success(`Exporting ${c.code} allocation as .csv`)}>
        <Download />
        Export allocation
      </DropdownMenuItem>
      <DropdownMenuItem
        variant="destructive"
        onSelect={() => {
          if (!canDelete(c)) return void toast.message(`${c.code} has orders or has started. Terminate it with Propose update instead.`);
          const gone = deleteContract(c.id);
          toast.success(`${c.code} deleted`, { action: gone ? { label: "Undo", onClick: () => restoreContract(gone) } : undefined });
        }}
      >
        <Trash2 />
        Delete contract
      </DropdownMenuItem>
    </>
  );
}

function ContractMenu({ c, onAct }: { c: Contract; onAct: (o: Opened) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.code}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <ContractMenuItems c={c} onAct={onAct} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ------------------------------------------------------------ the ledger --

export type UKey =
  | "date" | "order" | "contract" | "customer" | "shipto" | "product" | "fulfillment" | "carrier" | "bol" | "entry" | "gallons" | "price" | "amount" | "balance" | "split" | "invoice" | "recon";
export const USAGE_COLUMNS: ListColumn<UKey>[] = [
  { key: "date", label: "Date", width: 130, sortable: true },
  { key: "order", label: "Order", width: 120, sortable: true },
  { key: "contract", label: "Contract", width: 130, sortable: true },
  { key: "customer", label: "Customer", width: 220, sortable: true },
  { key: "shipto", label: "Ship-to", width: 200, sortable: true },
  { key: "product", label: "Product", width: 180, sortable: true },
  { key: "fulfillment", label: "Fulfillment", width: 140, sortable: true },
  { key: "carrier", label: "Driver / carrier", width: 180, sortable: true },
  { key: "bol", label: "BOL number", width: 130, sortable: true },
  { key: "entry", label: "Entry", width: 110, sortable: true },
  { key: "gallons", label: "Gallons", width: 100, sortable: true },
  { key: "price", label: "Price ($/gal)", width: 120, sortable: true },
  { key: "amount", label: "Amount", width: 120, sortable: true },
  { key: "balance", label: "Balance (gal)", width: 120, sortable: true },
  { key: "split", label: "Split", width: 170, sortable: true },
  { key: "invoice", label: "Invoice", width: 130, sortable: true },
  { key: "recon", label: "Reconciliation", width: 150, sortable: true },
];
export const entryKind = { delivered: "success", reserved: "info", overage: "caution" } as const;
const codeOf = (id: string) => contractById(id)?.code ?? id;
/** Where the rest of a split line went, or where it came from. */
const splitText = (e: LedgerEntry) =>
  e.kind === "overage"
    ? e.overagePrice === "standard"
      ? "At standard price"
      : "At overage price"
    : e.to === e.contractId
      ? "Rest as overage"
      : e.to
        ? `Rest to ${codeOf(e.to)}`
        : e.from
          ? `From ${codeOf(e.from)}`
          : "—";

const OPENING = "Opening balance";
export function usageText(e: LedgerEntry, key: UKey, s: ReturnType<typeof useContracts>): string {
  const inv = s.invoices.get(e.line.id);
  switch (key) {
    case "date":
      return fmtDay(e.line.at);
    case "order":
      return e.line.orderId;
    case "contract":
      return codeOf(e.contractId);
    case "customer":
      return customerOf(e.line.customerId).name;
    case "shipto":
      /* OPENING DELIVERED — before FleetPanda, so no ship-to, carrier, BOL or invoice. */
      if (!e.line.shiptoId) return "—";
      return e.line.assetId ? `${shiptoOf(e.line.shiptoId).name} · ${e.line.assetId}` : shiptoOf(e.line.shiptoId).name;
    case "product":
      return productOf(e.line.productId).name;
    case "fulfillment":
      return FULFILLMENT_LABEL[e.line.fulfillment];
    case "carrier":
      return e.line.carrier;
    case "bol":
      return e.line.orderId === OPENING ? "—" : (e.line.bol ?? "Awaiting pickup");
    case "entry":
      return ENTRY_LABEL[e.kind];
    case "gallons":
      return gal(e.gallons);
    case "price":
      return money4(e.price);
    case "amount":
      return money2(e.gallons * e.price);
    case "balance":
      return e.kind === "overage" ? "—" : gal(e.balance);
    case "split":
      return splitText(e);
    case "invoice":
      return e.kind === "reserved" || e.line.orderId === OPENING ? "—" : (inv?.id ?? "Not invoiced");
    case "recon":
      return e.kind === "reserved" || e.line.orderId === OPENING ? "—" : RECON_LABEL[reconOf(e.line, inv, s.ledger)];
    default:
      return "";
  }
}
export function usageCell(e: LedgerEntry, key: UKey, s: ReturnType<typeof useContracts>) {
  if (key === "entry") return <Pill kind={entryKind[e.kind]}>{ENTRY_LABEL[e.kind]}</Pill>;
  if (key === "recon" && e.kind !== "reserved" && e.line.orderId !== OPENING) {
    const r = reconOf(e.line, s.invoices.get(e.line.id), s.ledger);
    return <Pill kind={RECON_KIND[r]}>{RECON_LABEL[r]}</Pill>;
  }
  const t = usageText(e, key, s);
  return t === "—" ? (
    dash
  ) : (
    <span className="block truncate tabular-nums" title={t}>
      {t}
    </span>
  );
}

// ------------------------------------------------------------ the contract --

function ContractSheet({ id, tab, picked, onClose, onAct }: { id: string; tab?: string; picked?: string[]; onClose: () => void; onAct: (o: Opened) => void }) {
  const s = useContracts();
  const work = useDockedWorkArea();
  const c = s.contracts.find((x) => x.id === id);
  const [apply, setApply] = React.useState<{ tab: string; picked: string[]; n: number } | null>(tab ? { tab, picked: picked ?? [], n: Date.now() } : null);
  const [notes, setNotesText] = React.useState(c?.notes ?? "");
  const [editNotes, setEditNotes] = React.useState(false);
  const tabs = React.useMemo<ViewTab[]>(() => (c ? contractTabs(c, s, onAct) : []), [c, s, onAct]);
  if (!c) return null;
  const x = s.usage.get(c.id)!;
  const pending = pendingOf(c);
  const step = pending ? stepOf(pending) : null;
  const peers = s.contracts.filter((p) => sameLine(p, c) && p.terminatedAt === null).sort((a, b) => a.start - b.start || a.createdAt - b.createdAt);
  const follows = c.followsId ? contractById(c.followsId) : null;
  const entries: TimelineEntry[] = c.audit.map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: [a.change] }));
  const view = (t: string, p: string[] = []) => setApply({ tab: t, picked: p, n: Date.now() });

  /* Margin and the shared artifacts, and each product's own margin when split. */
  const artVal = (a: { value: number | null }) => (a.value === null ? "By program" : `${money4(a.value)}/gal`);
  const artRows = [
    ...(c.split ? c.productTerms.flatMap((p) => (p.artifacts ?? []).map((a) => ({ label: `${productOf(p.productId).name} · ${a.name}`, value: artVal(a) }))) : []),
    ...c.artifacts.map((a) => ({ label: a.name, value: artVal(a) })),
  ];
  return (
    <RecordSheet
      size="full"
      open
      onOpenChange={(o) => !o && onClose()}
      mode="edit"
      editTitle={c.code}
      createTitle=""
      createAction=""
      showCancel={false}
      stepNav={false}
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${customerOf(c.customerId).name} · ${productsText(c)} · version ${c.version}`}</span>}
      headerAside={
        <span className="flex items-center gap-1.5">
          <StatusChip tone={kindTone(STATUS_KIND[x.status])} variant="soft">
            {STATUS_LABEL[x.status]}
          </StatusChip>
          {pending && <Pill kind="info">{STEP_LABEL[step!]}</Pill>}
        </span>
      }
      headerMenu={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More contract actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <ContractMenuItems c={c} onAct={onAct} inSheet />
          </DropdownMenuContent>
        </DropdownMenu>
      }
      /* THE TWO ACTS ON TOP, beside ··· (Yash, 2026-12-24, from the PM; UX-76
         puts one primary in the footer, to raise with Pavan), both outline: neither
         leads. Create order shows only while the contract is active. An
         ended contract can take neither. */
      noFooter
      headerActions={
        x.status !== "expired" &&
        x.status !== "terminated" && (
        <span className="mr-1 flex items-center gap-2">
          {x.status === "active" && (
            <Button variant="outline" size="sm" onClick={() => onAct({ sheet: "order", id: c.id })}>
              Create order
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => onAct({ sheet: "form", kind: "volume", fromId: c.id })}>Additional volume contract</Button>
        </span>
        )
      }
      onSubmit={() => {}}
    >
      <div className={FIGURE_STRIP}>
        <Figure label="Contracted" value={gal(c.gallons)} note={plural(c.productIds.length, "fuel product")} onOpen={() => view("products")} openLabel="View products" />
        <Figure label="Delivered" value={gal(x.delivered)} note={`${Math.round((x.delivered / c.gallons) * 100)}% used`} onOpen={() => view("usage", [`entry:${ENTRY_LABEL.delivered}`])} openLabel="View deliveries" />
        <Figure label="Remaining" value={gal(x.remaining)} note="Before reservations" />
        <Figure
          label="Available"
          value={gal(x.available)}
          note={x.blocked ? `${plural(x.blocked, "order")} blocked` : x.reserved ? `${gal(x.reserved)} gal reserved` : x.overage ? `${gal(x.overage)} gal overage` : `Alert at ${c.alertAt}%`}
          onOpen={x.blocked ? () => view("orders", ["status:Blocked"]) : x.reserved ? () => view("usage", [`entry:${ENTRY_LABEL.reserved}`]) : x.overage ? () => view("usage", [`entry:${ENTRY_LABEL.overage}`]) : undefined}
          openLabel={x.blocked ? "View blocked orders" : x.reserved ? "View open orders" : "View overage"}
        />
      </div>
      <div ref={work} className={WORK_AREA}>
        <RecordViews resetKey={c.id} tabs={tabs} searchPlaceholder="Search this contract" historyKey="pricing-contract" apply={apply} />
        <SheetRail>
          <RailCard title="Contract details" icon={<FileSignature />}>
            <dl className="flex flex-col py-1">
              <RailRow label="Customer" value={customerOf(c.customerId).name} />
              <RailRow
                label="Fuel products"
                value={c.productIds.length === 1 ? productOf(c.productIds[0]).name : plural(c.productIds.length, "product")}
                breakdown={c.productIds.length > 1 ? c.productIds.map((p) => ({ label: productOf(p).name, value: "" })) : undefined}
              />
              <RailRow label="Applies to" value={scopeText(c)} />
              <RailRow label="Valid from" value={fmtDay(c.start)} />
              <RailRow label="Valid through" value={fmtDay(c.end)} />
              <RailRow label="Market / county" value={placeText(c)} />
              <RailRow label="Commitment" value={c.commitment.at ? `${fmtDay(c.commitment.at)} · ${c.commitment.contact}${c.commitment.recorded ? "" : " · not recorded"}` : "Not recorded"} />
              <RailRow label="Payment terms" value={PAYMENT_LABEL[c.payment.type]} />
              <RailRow label="Owner" value={c.owner} />
              <RailRow label="Kind" value={follows ? `${KIND_LABEL[c.kind]} of ${follows.code}` : KIND_LABEL[c.kind]} />
              <RailRow label="Version" value={String(c.version)} />
            </dl>
          </RailCard>
          <RailCard title="Pricing and allocation terms" icon={<Gauge />}>
            <dl className="flex flex-col py-1">
              <RailRow label="Price basis" value={BASIS_LABEL[c.basis]} />
              {c.basis === "index" && (
                <>
                  <RailRow label="Benchmark" value={c.benchmark} />
                  <RailRow
                    label={!c.split && lastPosted(c.benchmark, c.productIds[0]) ? "Last posted benchmark" : "Today's benchmark"}
                    value={c.split ? "By product" : [`${money4(benchmarkRate(c.benchmark, c.productIds[0], NOW))}/gal`, lastPosted(c.benchmark, c.productIds[0]) && fmtDay(lastPosted(c.benchmark, c.productIds[0])!)].filter(Boolean).join(" · ")}
                  />
                  <RailRow label="Index adjustment" value={c.split ? "By product" : `${money4(c.adjustment)}/gal`} />
                  <RailRow label="Price comparison" value={comparisonLabel(c.comparison, c.benchmark)} />
                </>
              )}
              {(c.basis === "firm" || c.comparison !== "none") && <RailRow label="Contract price" value={c.split ? "By product" : `${money4(c.price)}/gal`} />}
              <RailRow
                label="Pricing artifacts"
                value={artRows.length ? plural(artRows.length, "artifact") : "None"}
                breakdown={artRows.length ? artRows : undefined}
              />
              {c.opening > 0 && <RailRow label="Opening delivered" value={`${gal(c.opening)} gal`} />}
              <RailRow label="Monthly limit" value={c.monthlyLimit ? `${gal(x.thisMonth)} of ${gal(c.monthlyLimit)} gal this month` : "No monthly limit"} />
              <RailRow label="Rollover" value={c.rollover ? "Enabled" : "Disabled"} />
              <RailRow label="Overage" value={c.overage === "set" ? `${OVERAGE_LABEL.set} · ${money4(c.overagePrice)}` : OVERAGE_LABEL[c.overage]} />
              <RailRow label="Allocation used" value={`${(x.used * 100).toFixed(1)}% · alert at ${c.alertAt}%`} />
            </dl>
          </RailCard>
          {peers.length > 1 && (
            <RailCard title="In line" icon={<ListOrdered />}>
              <ol className="flex flex-col py-1">
                {peers.map((p) => {
                  const pu = s.usage.get(p.id)!;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-accent/50"
                        onClick={() => p.id !== c.id && onAct({ sheet: "contract", id: p.id })}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className={p.id === c.id ? "text-sm font-medium text-foreground" : "text-sm text-foreground"}>{p.code}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{`${gal(pu.available)} of ${gal(p.gallons)} gal`}</span>
                        </span>
                        <Pill kind={STATUS_KIND[pu.status]}>{STATUS_LABEL[pu.status]}</Pill>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </RailCard>
          )}
          <RailCard
            title="Notes"
            icon={<NotebookPen />}
            action={
              !editNotes && (
                <Button variant="ghost" size="icon-sm" aria-label="Edit notes" onClick={() => setEditNotes(true)}>
                  <Pencil />
                </Button>
              )
            }
          >
            <div className="p-3">
              {editNotes ? (
                <Textarea
                  rows={3}
                  autoFocus
                  onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
                  value={notes}
                  placeholder="Enter notes"
                  aria-label="Notes"
                  onChange={(e) => setNotesText(e.target.value)}
                  onBlur={() => {
                    if (notes.trim() !== c.notes) setNotes(c.id, notes.trim());
                    setEditNotes(false);
                  }}
                />
              ) : (
                <p className="whitespace-pre-wrap text-sm text-foreground">{c.notes || <span className="text-muted-foreground">No notes</span>}</p>
              )}
            </div>
          </RailCard>
          <ActivityCard title="History" entries={entries} />
        </SheetRail>
      </div>
    </RecordSheet>
  );
}

/** The contract's tables — its ledger, orders, products, places, updates, money and papers. */
function contractTabs(c: Contract, s: ReturnType<typeof useContracts>, onAct: (o: Opened) => void): ViewTab[] {
  const x = s.usage.get(c.id)!;
  const mine = s.ledger.filter((e) => e.contractId === c.id).sort((a, b) => a.line.at - b.line.at || (a.kind === "overage" ? 1 : -1));
  const usageCols = USAGE_COLUMNS.filter((k) => k.key !== "contract" && k.key !== "customer");
  /* ALLOCATION (Yash, 2026-12-22 — the mock's tab): the usage ledger, the
     driver / carrier split above it, Simulate order beside the gear. */
  const fl = x.byFulfillment;
  const usage: ViewTab = {
    key: "usage",
    label: "Allocation",
    action: (
      <Button variant="outline" size="sm" onClick={() => (x.status === "expired" || x.status === "terminated" ? toast.message(`${c.code} has ended. There is nothing left to simulate.`) : onAct({ sheet: "order", id: c.id, simulate: true }))}>
        <Calculator />
        Simulate order
      </Button>
    ),
    above: () => (
      <div className={FIGURE_STRIP}>
        <Figure label="Own driver" value={`${gal(fl.own.delivered)} gal`} note={`${gal(fl.own.pulled)} pulled · ${gal(fl.own.reserved)} reserved`} />
        <Figure label="Common carrier" value={`${gal(fl.carrier.delivered)} gal`} note={`${gal(fl.carrier.pulled)} pulled · ${gal(fl.carrier.reserved)} reserved`} />
        <Figure label="Opening delivered" value={`${gal(c.opening)} gal`} note={`As of ${fmtDay(c.start)}`} />
        <Figure label="Overage delivered" value={`${gal(x.overage)} gal`} note={OVERAGE_LABEL[c.overage]} />
      </div>
    ),
    noun: "usage entries",
    one: "usage entry",
    columns: fitColumns(usageCols as ListColumn<string>[], mine, (e, k) => [usageText(e, k as UKey, s)], ["entry", "recon"]),
    rows: mine.map(
      (e): ViewRow => ({
        id: e.id,
        text: Object.fromEntries(usageCols.map((k) => [k.key, usageText(e, k.key, s)])),
        sort: { date: e.line.at, gallons: e.gallons, price: e.price, amount: e.gallons * e.price, balance: e.balance },
        status: ENTRY_LABEL[e.kind],
        values: {
          entry: ENTRY_LABEL[e.kind],
          shipto: usageText(e, "shipto", s),
          product: usageText(e, "product", s),
          fulfillment: usageText(e, "fulfillment", s),
          split: e.from || e.to ? "Split" : "Not split",
          recon: usageText(e, "recon", s),
        },
      })
    ),
    facets: [
      { key: "entry", label: "Entry", order: Object.values(ENTRY_LABEL) },
      { key: "shipto", label: "Ship-to", searchable: true },
      { key: "product", label: "Product", searchable: true },
      { key: "fulfillment", label: "Fulfillment" },
      { key: "split", label: "Split" },
      { key: "recon", label: "Reconciliation" },
    ],
    noOpen: true,
    renderCell: (r, key) => {
      const e = mine.find((y) => y.id === r.id)!;
      return key === "entry" || key === "recon" ? usageCell(e, key as UKey, s) : undefined;
    },
  };

  /* ORDERS — every order on the contract, and the ones it blocks. */
  type O = { id: string; line: LedgerEntry["line"]; delivered: number; reserved: number; status: string; reason: string };
  const byLine = new Map<string, O>();
  for (const e of mine) {
    /* The opening balance is gallons from before FleetPanda, not an order. */
    if (e.line.id.startsWith("open-")) continue;
    const o = byLine.get(e.line.id) ?? { id: e.line.id, line: e.line, delivered: 0, reserved: 0, status: "", reason: "—" };
    if (e.kind === "delivered") o.delivered += e.gallons;
    else if (e.kind === "reserved") o.reserved += e.gallons;
    o.status = e.line.status === "delivered" ? "Delivered" : "Reserved";
    byLine.set(e.line.id, o);
  }
  for (const b of s.blocked.filter((y) => y.contractId === c.id)) {
    byLine.set(b.line.id, { id: b.line.id, line: b.line, delivered: 0, reserved: 0, status: "Blocked", reason: BLOCK_LABEL[b.reason] });
  }
  const orders = [...byLine.values()].sort((a, b) => b.line.at - a.line.at);
  const orderTab: ViewTab = {
    key: "orders",
    label: "Orders",
    noun: "orders",
    one: "order",
    columns: [
      { key: "order", label: "Order", width: 120, sortable: true },
      { key: "status", label: "Allocation status", width: orders.some((o) => o.line.creditHold && o.status !== "Delivered") ? 200 : 140, sortable: true },
      { key: "fulfillment", label: "Fulfillment", width: 140, sortable: true },
      { key: "carrier", label: "Driver / carrier", width: 180, sortable: true },
      { key: "product", label: "Product", width: 170, sortable: true },
      { key: "shipto", label: "Ship-to", width: 200, sortable: true },
      { key: "date", label: "Delivery date", width: 130, sortable: true },
      { key: "window", label: "Window", width: 130, sortable: true },
      { key: "ordered", label: "Ordered (gal)", width: 120, sortable: true },
      { key: "pulled", label: "Pulled (gal)", width: 110, sortable: true },
      { key: "reserved", label: "Reserved (gal)", width: 120, sortable: true },
      { key: "delivered", label: "Delivered (gal)", width: 120, sortable: true },
      { key: "bol", label: "BOL number", width: 130, sortable: true },
      { key: "reason", label: "Blocked reason", width: orders.some((o) => o.status === "Blocked") ? 290 : 150, sortable: true },
      { key: "documents", label: "Documents", width: 130 },
    ],
    rows: orders.map(
      (o): ViewRow => ({
        id: o.id,
        text: {
          order: o.line.orderId,
          fulfillment: FULFILLMENT_LABEL[o.line.fulfillment],
          carrier: o.line.carrier,
          product: productOf(o.line.productId).name,
          shipto: shiptoOf(o.line.shiptoId).name,
          date: fmtDay(o.line.at),
          window: o.line.window,
          ordered: gal(o.line.gallons),
          pulled: o.line.pulled ? gal(o.line.pulled) : "—",
          reserved: o.reserved ? gal(o.reserved) : "—",
          delivered: o.delivered ? gal(o.delivered) : "—",
          bol: o.line.bol ?? "Awaiting pickup",
          status: o.line.creditHold && o.status !== "Delivered" ? `${o.status} · Credit hold` : o.status,
          reason: o.reason,
          documents: o.line.bol ? "1 document" : "—",
        },
        sort: { date: o.line.at, ordered: o.line.gallons, pulled: o.line.pulled ?? 0, reserved: o.reserved, delivered: o.delivered },
        status: o.status,
        values: { status: o.status, fulfillment: FULFILLMENT_LABEL[o.line.fulfillment], product: productOf(o.line.productId).name },
      })
    ),
    facets: [
      { key: "status", label: "Allocation status", order: ["Delivered", "Reserved", "Blocked"] },
      { key: "fulfillment", label: "Fulfillment" },
      { key: "product", label: "Product" },
    ],
    noOpen: true,
    renderCell: (r, key) => {
      if (key === "status")
        return (
          <span className="flex items-center gap-1">
            <Pill kind={r.status === "Blocked" ? "critical" : r.status === "Reserved" ? "info" : "success"}>{r.status}</Pill>
            {/* On credit hold an order keeps its gallons. */}
            {byLine.get(r.id)!.line.creditHold && r.status !== "Delivered" && <Pill kind="caution">Credit hold</Pill>}
          </span>
        );
      if (key === "reason" && r.status === "Blocked")
        return (
          <span className="flex items-center justify-between gap-2">
            <span className="truncate">{r.text.reason}</span>
            <Button variant="outline" size="xs" onClick={() => onAct({ sheet: "release", id: r.id })}>
              Release order
            </Button>
          </span>
        );
      if (key === "documents") {
        const o = byLine.get(r.id)!;
        return o.line.bol ? <DocumentsCell owner={o.line.orderId} files={[{ name: `BOL ${o.line.bol}.pdf`, kind: "BOL" }]} /> : dash;
      }
      return undefined;
    },
  };

  const products: ViewTab = {
    key: "products",
    label: "Products",
    noun: "products",
    one: "product",
    columns: [
      { key: "product", label: "Product", width: 200, sortable: true },
      { key: "price", label: "Price ($/gal)", width: 120, sortable: true },
      { key: "basis", label: "Allocation", width: 150, sortable: true },
      { key: "allocated", label: "Allocated (gal)", width: 140, sortable: true },
      { key: "delivered", label: "Delivered (gal)", width: 130, sortable: true },
      { key: "reserved", label: "Reserved (gal)", width: 130, sortable: true },
      { key: "available", label: "Available (gal)", width: 130, sortable: true },
    ],
    rows: c.productIds.map((p): ViewRow => {
      const pu = x.byProduct.get(p)!;
      const pt = c.productTerms.find((y) => y.productId === p);
      return {
        id: p,
        text: {
          product: productOf(p).name,
          price: money4(c.split ? (pt?.price ?? c.price) : c.price),
          basis: c.split ? "Own allocation" : "Shared allocation",
          allocated: c.split ? gal(pu.allocated) : `${gal(pu.allocated)} shared`,
          delivered: gal(pu.delivered),
          reserved: gal(pu.reserved),
          available: gal(pu.available),
        },
        sort: { allocated: pu.allocated, delivered: pu.delivered, reserved: pu.reserved, available: pu.available },
        status: c.split ? "Own allocation" : "Shared allocation",
      };
    }),
    facets: [],
    noOpen: true,
  };

  const sts =
    c.appliesTo === "shiptos"
      ? c.shiptoIds.map(shiptoOf)
      : c.appliesTo === "assets"
        ? [...new Set(c.assetIds.map((a) => assetOf(a)?.shiptoId).filter(Boolean) as string[])].map(shiptoOf)
        : shiptosOfCustomer(c.customerId);
  const shiptos: ViewTab = {
    key: "shiptos",
    label: "Ship-tos",
    noun: "ship-tos",
    one: "ship-to",
    columns: [
      { key: "shipto", label: "Ship-to", width: 220, sortable: true },
      { key: "account", label: "Account", width: 120, sortable: true },
      { key: "location", label: "Location", width: 160, sortable: true },
      { key: "address", label: "Address", width: 280, sortable: true },
      { key: "contact", label: "Contact", width: 160, sortable: true },
      { key: "status", label: "Status", width: 110, sortable: true },
    ],
    rows: sts.map(
      (st): ViewRow => ({
        id: st.id,
        text: { shipto: st.name, account: st.account, location: `${cityOf(st)}, ${stateOf(st)}`, address: st.address, contact: customerOf(c.customerId).salesperson.name, status: "Active" },
        status: "Active",
      })
    ),
    facets: [],
    noOpen: true,
  };

  const assets = c.appliesTo === "assets" ? c.assetIds.map((a) => assetOf(a)!).filter(Boolean) : assetsOfCustomer(c.customerId);
  const assetTab: ViewTab = {
    key: "assets",
    label: "Assets",
    noun: "assets",
    one: "asset",
    columns: [
      { key: "asset", label: "Asset", width: 120, sortable: true },
      { key: "equipment", label: "Equipment", width: 200, sortable: true },
      { key: "location", label: "Location", width: 220, sortable: true },
      { key: "covered", label: "On this contract", width: 140, sortable: true },
      { key: "status", label: "Status", width: 110, sortable: true },
    ],
    rows: assets.map(
      (a): ViewRow => ({
        id: a.id,
        text: { asset: a.id, equipment: a.equipment, location: shiptoOf(a.shiptoId).name, covered: c.appliesTo === "shiptos" ? (c.shiptoIds.includes(a.shiptoId) ? "Yes" : "No") : "Yes", status: a.status },
        status: a.status,
      })
    ),
    facets: [],
    noOpen: true,
  };

  const STATUS_WORD = { pending: "Pending", applied: "Applied", withdrawn: "Withdrawn" } as const;
  const changeOf = (u: Contract["updates"][number]) =>
    u.type === "terminate"
      ? `Terminate from ${fmtDay(u.effective)}`
      : cap((Object.keys(u.terms) as TermKey[]).map((k) => termChange(k, u.before?.[k] ?? (u.status === "pending" ? c[k] : undefined), u.terms[k])).join(" · "));
  const updates: ViewTab = {
    key: "updates",
    label: "Updates",
    noun: "updates",
    one: "update",
    columns: [
      { key: "proposed", label: "Recorded at", width: 130, sortable: true },
      { key: "change", label: "Change", width: 320, sortable: true },
      { key: "effective", label: "Effective", width: 130, sortable: true },
      { key: "reason", label: "Reason", width: 260, sortable: true },
      { key: "status", label: "Status", width: 120, sortable: true },
      { key: "step", label: "Step", width: 210, sortable: true },
      { key: "priorPrice", label: "Prior price ($/gal)", width: 140, sortable: true },
      { key: "priorEnd", label: "Prior valid through", width: 150, sortable: true },
      { key: "version", label: "Version", width: 90, sortable: true },
      { key: "by", label: "Proposed by", width: 150, sortable: true },
      { key: "review", label: "Reviewed", width: 220, sortable: true },
      { key: "ack", label: "Acknowledged", width: 220, sortable: true },
      { key: "done", label: "Applied by", width: 150, sortable: true },
    ],
    rows: [...c.updates].reverse().map(
      (u): ViewRow => ({
        id: u.id,
        text: {
          proposed: fmtDay(u.proposedAt),
          change: changeOf(u),
          effective: fmtDay(u.effective),
          reason: u.reason || "—",
          status: STATUS_WORD[u.status],
          step: u.status === "pending" ? STEP_LABEL[stepOf(u)] : "—",
          priorPrice: money4((u.before?.price as number | undefined) ?? c.price),
          priorEnd: fmtDay((u.before?.end as number | undefined) ?? c.end),
          version: u.version ? String(u.version) : "—",
          by: u.proposedBy,
          review: u.needsReview ? (u.reviewedAt ? `${u.reviewedBy} · ${u.reviewRole}` : `Waiting · ${u.reviewRole}`) : "Not required",
          ack: u.needsAck ? (u.acknowledgedAt ? `${u.acknowledgedBy} · ${fmtDay(u.acknowledgedAt)}` : "Waiting") : "Not required",
          done: u.status === "applied" ? (u.doneBy ?? "—") : "—",
        },
        sort: { proposed: u.proposedAt, effective: u.effective },
        status: STATUS_WORD[u.status],
      })
    ),
    facets: [{ key: "status", label: "Status", order: Object.values(STATUS_WORD) }],
    noOpen: true,
    renderCell: (r, key) => (key === "status" ? <Pill kind={r.status === "Pending" ? "info" : r.status === "Applied" ? "success" : "neutral"}>{r.status}</Pill> : undefined),
  };

  const invs = invoicesFor(c, s);
  const bill = billingOf(c, invs);
  type P = { id: string; at: number; type: string; amount: number; reference: string; status: string };
  const pays: P[] = [
    ...bill.schedule.map((d) => ({ id: `due-${d.id}`, at: d.due, type: d.type, amount: d.amount, reference: "—", status: d.due <= NOW ? "Due" : "Upcoming" })),
    ...c.payments.map((p) => ({ id: p.id, at: p.at, type: "Reference payment", amount: p.amount, reference: p.reference, status: "Recorded" })),
  ].sort((a, b) => a.at - b.at);
  const payments: ViewTab = {
    key: "payments",
    label: "Payments and billing",
    action: (
      <Button variant="outline" size="sm" onClick={() => onAct({ sheet: "payment", id: c.id })}>
        <Wallet />
        Record payment
      </Button>
    ),
    above: () => (
      <div>
        <div className={FIGURE_STRIP}>
          <Figure label="Agreement estimate" value={money2(bill.estimate)} note={PAYMENT_LABEL[c.payment.type]} />
          <Figure label="Recorded payments" value={bill.recorded ? money2(bill.recorded) : "None"} note={plural(c.payments.length, "payment")} />
          <Figure label="Outstanding" value={money2(bill.outstanding)} note={`${bill.estimate ? Math.round((bill.recorded / bill.estimate) * 100) : 0}% paid`} />
          <Figure label="Due now" value={money2(bill.dueNow)} note={plural(bill.schedule.filter((d) => d.due <= NOW).length, "instalment")} />
        </div>
      </div>
    ),
    noun: "payments",
    one: "payment",
    columns: [
      { key: "date", label: "Date", width: 130, sortable: true },
      { key: "type", label: "Type", width: 200, sortable: true },
      { key: "amount", label: "Amount", width: 140, sortable: true },
      { key: "reference", label: "Reference", width: 160, sortable: true },
      { key: "status", label: "Status", width: 120, sortable: true },
    ],
    rows: pays.map((p): ViewRow => ({ id: p.id, text: { date: fmtDay(p.at), type: p.type, amount: money2(p.amount), reference: p.reference, status: p.status }, sort: { date: p.at, amount: p.amount }, status: p.status })),
    facets: [{ key: "status", label: "Status", order: ["Due", "Upcoming", "Recorded"] }],
    noOpen: true,
    renderCell: (r, key) => (key === "status" ? <Pill kind={r.status === "Recorded" ? "success" : r.status === "Due" ? "caution" : "neutral"}>{r.status}</Pill> : undefined),
  };

  const invoices: ViewTab = {
    key: "invoices",
    label: "Invoices",
    noun: "invoices",
    one: "invoice",
    columns: [
      { key: "order", label: "Order", width: 120, sortable: true },
      { key: "invoice", label: "Invoice", width: 130, sortable: true },
      { key: "date", label: "Invoiced", width: 130, sortable: true },
      { key: "delivered", label: "Delivered (gal)", width: 130, sortable: true },
      { key: "billedGal", label: "Billed (gal)", width: 120, sortable: true },
      { key: "contract", label: "Contract amount", width: 150, sortable: true },
      { key: "billed", label: "Billed amount", width: 150, sortable: true },
      { key: "recon", label: "Reconciliation", width: 150, sortable: true },
    ],
    rows: invs.map((i): ViewRow => {
      const line = s.lines.find((l) => l.id === i.lineId)!;
      const expected = s.ledger.filter((e) => e.line.id === i.lineId).reduce((n, e) => n + e.gallons * e.price, 0);
      const r = RECON_LABEL[reconOf(line, i, s.ledger)];
      return {
        id: i.id,
        text: { order: line.orderId, invoice: i.id, date: fmtDay(i.at), delivered: gal(line.gallons), billedGal: gal(i.gallons), contract: money2(expected), billed: money2(i.amount), recon: r },
        sort: { date: i.at, delivered: line.gallons, billedGal: i.gallons, contract: expected, billed: i.amount },
        status: r,
      };
    }),
    facets: [{ key: "status", label: "Reconciliation", order: Object.values(RECON_LABEL) }],
    noOpen: true,
    renderCell: (r, key) => (key === "recon" ? <Pill kind={r.status === "Matched" ? "success" : "critical"}>{r.status}</Pill> : undefined),
  };

  const documents: ViewTab = {
    key: "documents",
    label: "Documents",
    noun: "documents",
    one: "document",
    columns: [
      { key: "name", label: "Document", width: 280, sortable: true },
      { key: "kind", label: "Type", width: 160, sortable: true },
      { key: "at", label: "Added", width: 130, sortable: true },
      { key: "by", label: "Added by", width: 160, sortable: true },
    ],
    rows: c.documents.map((d): ViewRow => ({ id: d.id, text: { name: d.name, kind: d.kind, at: fmtDay(d.at), by: d.by }, sort: { at: d.at }, status: d.kind })),
    facets: [{ key: "status", label: "Type" }],
    noOpen: true,
  };

  /* Every tab's columns sized to what they print (UX-45). */
  const sized = (v: ViewTab): ViewTab => (v.key === "usage" ? v : { ...v, columns: fitColumns(v.columns, v.rows, (r, k) => [r.text[k] ?? ""], ["status", "recon"]) });
  /* Ship-to is 170 wide (FPDS UX-45): a longer name ends in "…", full on hover. */
  const fit = (v: ViewTab): ViewTab => ({
    ...sized(v),
    renderCell: (r, key) =>
      key === "shipto" && r.text[key] ? (
        <span className="block truncate text-sm text-foreground" title={r.text[key]}>
          {r.text[key]}
        </span>
      ) : (
        v.renderCell?.(r, key)
      ),
  });
  const t = [usage, orderTab, products, shiptos];
  if (assets.length) t.push(assetTab);
  t.push(updates, payments, invoices, documents);
  return t.map(fit);
}

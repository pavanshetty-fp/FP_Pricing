import * as React from "react";
import { toast } from "sonner";
import {
  Boxes,
  Database,
  FileText,
  Fuel,
  Package,
  ReceiptText,
  SearchX,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import {
  NavigationDrawer,
  type NavGroup,
} from "@/components/navigation-drawer";
import { TopBar } from "@/components/top-bar";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { StatusChip } from "@/components/ui/status-chip";
import { TablePagination } from "@/components/tables-layout/TablePagination";
import { FuelOrdersViewBar } from "../FuelOrdersViewBar";
import { HeadFold, displayViewsFor, useHeadFold } from "../HeadFold";
import {
  ListToolbar,
  ColumnSearchChip,
  FilterChips,
  type ListView,
  useViewBar,
  ViewStatement,
} from "../ListToolbar";
import { ListFilters, type ListFacet } from "../ListFilters";
import { ExportSheet } from "../ExportSheet";
import {
  ListTable,
  OverflowList,
  TwoLineCell,
  type ListColumn,
} from "../ListTable";
import { useSavedViews } from "../useSavedViews";
import { QUOTE_STATUS_TONE } from "../quotes";
import { dateIn, timeIn, useSalesSettings } from "../salesSettings";
import { useChangeLog } from "../pricing/changeLogStore";
import { useFees } from "../pricing/fees";
import { useTaxes } from "../pricing/taxes";
import { QuoteMockSheet } from "./QuoteMockSheet";
import {
  ME,
  MONEY,
  RATE,
  TEMPLATE_LABEL,
  createQuote,
  customerName,
  entName,
  printDate,
  priceQuote,
  productName,
  shiptoName,
  useMockQuotes,
  withBands,
  type MockQuote,
  type PricingCtx,
} from "./model";

/*
  THE QUOTES LIST (Yash, 2026-12-17) — the Sales list, built from the same
  shared parts as every list in the app: saved views as tabs with the CTA,
  the toolbar (search, filters, Settings gear, fold chevron), the shared
  table, pagination. Inside the Sales app's own shell and nav.
*/

/* THE SALES APP'S NAV (the live app's Workspace and Directory). Only Quotes
   is in the mock; the rest say so on press. */
const SALES_NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { key: "fuel-orders", label: "Fuel orders", icon: <Fuel /> },
      { key: "asset-orders", label: "Asset orders", icon: <Package /> },
      { key: "quotes", label: "Quotes", icon: <FileText /> },
    ],
  },
  {
    label: "Directory",
    items: [
      { key: "customers", label: "Customers", icon: <Users /> },
      { key: "assets", label: "Assets", icon: <Database /> },
    ],
  },
];
const USER = { name: ME, email: "sales@fleetpanda.example", fallback: "YJ" };

type ColKey =
  | "quoteNo"
  | "customer"
  | "shipTo"
  | "layout"
  | "deliveredBy"
  | "products"
  | "gallons"
  | "market"
  | "net"
  | "total"
  | "email"
  | "validThrough"
  | "status"
  | "updated"
  | "actions";

const COLUMNS: ListColumn<ColKey>[] = [
  { key: "quoteNo", label: "Quote #", width: 100, sortable: true },
  { key: "customer", label: "Customer", width: 210, sortable: true },
  { key: "shipTo", label: "Ship-to", width: 200, sortable: true },
  { key: "layout", label: "Layout", width: 130, sortable: true },
  { key: "deliveredBy", label: "Delivered by", width: 120, sortable: true },
  { key: "products", label: "Product", width: 240, sortable: true },
  {
    key: "gallons",
    label: "Gallons",
    width: 90,
    sortable: true,
  },
  { key: "market", label: "Market", width: 140, sortable: true },
  {
    key: "net",
    label: "Net $/gal",
    width: 100,
    sortable: true,
  },
  {
    key: "total",
    label: "Quote total",
    width: 120,
    sortable: true,
  },
  { key: "email", label: "Customer email", width: 230, sortable: true },
  { key: "validThrough", label: "Valid through", width: 120, sortable: true },
  { key: "status", label: "Status", width: 110, sortable: true },
  { key: "updated", label: "Updated", width: 110, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const TOGGLE_COLUMNS = COLUMNS.filter((c) => c.label).map((c) => ({
  key: c.key,
  label: c.label,
}));
const STATUSES = ["Draft", "Sent", "Accepted"];

interface Row {
  q: MockQuote;
  shipTos: string[];
  products: string[];
  markets: string[];
  gallons: number | null;
  net: number | null;
  total: number | null;
}

function rowOf(ctx: PricingCtx, raw: MockQuote): Row {
  const q = withBands(ctx, raw);
  const p = priceQuote(q);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  return {
    q,
    shipTos:
      q.template === "multiShipto"
        ? uniq(q.columns.map((c) => shiptoName(c.shiptoId)))
        : uniq([shiptoName(q.shiptoId)]),
    products: uniq(q.columns.map((c) => productName(c.productId))),
    markets: uniq(q.columns.map((c) => entName(ctx, c.market))),
    gallons: p.galKnown ? p.gallons : null,
    net: p.galKnown && p.gallons > 0 ? p.products / p.gallons : null,
    total: q.columns.length ? p.total : null,
  };
}

/** What a column prints — what search, column filters and sort all read. */
function textOf(r: Row, key: ColKey): string {
  const { q } = r;
  switch (key) {
    case "quoteNo":
      return q.no;
    case "customer":
      return customerName(q.customerId);
    case "shipTo":
      return r.shipTos.join(", ");
    case "layout":
      return TEMPLATE_LABEL[q.template];
    case "deliveredBy":
      return q.deliveredBy === "3pl" ? "3PL" : "FleetPanda";
    case "products":
      return r.products.join(", ");
    case "gallons":
      return r.gallons === null ? "" : r.gallons.toLocaleString();
    case "market":
      return r.markets.join(", ");
    case "net":
      return r.net === null ? "" : RATE(r.net);
    case "total":
      return r.total === null ? "" : MONEY(r.total);
    case "email":
      return q.email;
    case "validThrough":
      return printDate(q.validThrough);
    case "status":
      return q.stage;
    default:
      return "";
  }
}

const NUMERIC: Partial<Record<ColKey, (r: Row) => number>> = {
  gallons: (r) => r.gallons ?? -1,
  net: (r) => r.net ?? -1,
  total: (r) => r.total ?? -1,
  validThrough: (r) => Date.parse(r.q.validThrough) || 0,
  updated: (r) => Date.parse(r.q.updatedAt) || 0,
};

interface ViewState {
  mode?: ListView;
  search: string;
  sortKey: string | null;
  sortDir: "asc" | "desc" | null;
  hidden: string[];
  pageSize: number;
  colScope: string;
  colQuery: string;
  colFilters: Record<string, string>;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  facets: string[];
}
const DEFAULT_STATE: ViewState = {
  mode: "table",
  search: "",
  sortKey: null,
  sortDir: null,
  hidden: [],
  pageSize: 25,
  colScope: "customer",
  colQuery: "",
  colFilters: {},
  columnOrder: [],
  columnWidths: {},
  facets: [],
};
const keyOf = (s: ViewState) =>
  JSON.stringify({
    ...s,
    mode: s.mode ?? "table",
    hidden: [...s.hidden].sort(),
    facets: [...s.facets].sort(),
    colFilters: Object.fromEntries(
      Object.entries(s.colFilters)
        .filter(([, v]) => v.trim() !== "")
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  });

export function QuotesMockScreen() {
  const log = useChangeLog();
  const { fees } = useFees();
  const { taxes } = useTaxes();
  const ctx: PricingCtx = React.useMemo(
    () => ({
      rows: log.rows,
      tplRows: log.tplRows,
      ents: log.entityMap,
      fees,
      taxes,
    }),
    [log.rows, log.tplRows, log.entityMap, fees, taxes],
  );
  const quotes = useMockQuotes(ctx);
  const rows = React.useMemo(
    () => quotes.map((q) => rowOf(ctx, q)),
    [quotes, ctx],
  );
  const { timeZone } = useSalesSettings();

  const [open, setOpen] = React.useState<{
    id: string;
    creating: boolean;
  } | null>(null);
  const [search, setSearch] = React.useState("");
  const [sort, setSort] = React.useState<{
    key: ColKey;
    dir: "asc" | "desc";
  } | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [hidden, setHidden] = React.useState<Set<ColKey>>(new Set());
  const [colScope, setColScope] = React.useState("customer");
  const [colQuery, setColQuery] = React.useState("");
  const [view, setView] = React.useState<ListView>("table");
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const [columnWidths, setColumnWidths] = React.useState<
    Record<string, number>
  >({});
  const [colFilters, setColFilters] = React.useState<Record<string, string>>(
    {},
  );
  const [colFiltersOpen, setColFiltersOpen] = React.useState(false);
  const [facetSel, setFacetSel] = React.useState<ReadonlySet<string>>(
    new Set(),
  );
  const [exporting, setExporting] = React.useState(false);
  const activeColFilters = React.useMemo(
    () => Object.entries(colFilters).filter(([, v]) => v.trim() !== ""),
    [colFilters],
  );

  const current: ViewState = {
    mode: view,
    search,
    sortKey: sort?.key ?? null,
    sortDir: sort?.dir ?? null,
    hidden: [...hidden],
    pageSize,
    colScope,
    colQuery,
    colFilters,
    columnOrder,
    columnWidths,
    facets: [...facetSel],
  };
  const savedViews = useSavedViews({
    current,
    defaultState: DEFAULT_STATE,
    keyOf,
    apply: (s: ViewState) => {
      setView(s.mode ?? "table");
      setSearch(s.search);
      setSort(
        s.sortKey && s.sortDir
          ? { key: s.sortKey as ColKey, dir: s.sortDir }
          : null,
      );
      setHidden(new Set(s.hidden as ColKey[]));
      setPageSize(s.pageSize);
      setColScope(s.colScope);
      setColQuery(s.colQuery);
      setColFilters(s.colFilters);
      setColFiltersOpen(
        Object.values(s.colFilters).some((v) => v.trim() !== ""),
      );
      setColumnOrder(s.columnOrder);
      setColumnWidths(s.columnWidths);
      setFacetSel(new Set(s.facets));
      setPage(1);
    },
    storageKey: "quotes-mock",
  });

  const startCreate = () => {
    setOpen({ id: createQuote().id, creating: true });
    setPage(1);
  };

  const sq = search.trim().toLowerCase();
  const cq = colQuery.trim().toLowerCase();
  const searched = React.useMemo(
    () =>
      rows.filter(
        (r) =>
          (!sq ||
            TOGGLE_COLUMNS.some((c) =>
              textOf(r, c.key).toLowerCase().includes(sq),
            )) &&
          (!cq ||
            textOf(r, colScope as ColKey)
              .toLowerCase()
              .includes(cq)) &&
          activeColFilters.every(([key, value]) =>
            textOf(r, key as ColKey)
              .toLowerCase()
              .includes(value.trim().toLowerCase()),
          ),
      ),
    [rows, sq, cq, colScope, activeColFilters],
  );
  /* Facets AND across, OR within one. */
  const narrowFacets = React.useCallback(
    (sel: ReadonlySet<string>) => {
      if (sel.size === 0) return searched;
      const pass = (facet: string, values: string[]) =>
        ![...sel].some((id) => id.startsWith(`${facet}:`)) ||
        values.some((v) => sel.has(`${facet}:${v}`));
      return searched.filter(
        (r) =>
          pass("status", [r.q.stage]) &&
          pass("customer", [customerName(r.q.customerId)]) &&
          pass("deliveredBy", [textOf(r, "deliveredBy")]) &&
          pass("market", r.markets),
      );
    },
    [searched],
  );
  const filtered = React.useMemo(
    () => narrowFacets(facetSel),
    [narrowFacets, facetSel],
  );
  const sorted = React.useMemo(() => {
    if (!sort) return filtered;
    const num = NUMERIC[sort.key];
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort(
      (a, b) =>
        dir *
        (num
          ? num(a) - num(b)
          : textOf(a, sort.key).localeCompare(textOf(b, sort.key))),
    );
  }, [filtered, sort]);
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const bar = useViewBar();

  const facets: ListFacet[] = React.useMemo(
    () => [
      { key: "status", label: "Status", options: STATUSES },
      {
        key: "customer",
        label: "Customer",
        options: [
          ...new Set(
            rows.map((r) => customerName(r.q.customerId)).filter(Boolean),
          ),
        ],
        searchable: true,
      },
      {
        key: "deliveredBy",
        label: "Delivered by",
        options: ["FleetPanda", "3PL"],
      },
      {
        key: "market",
        label: "Market",
        options: [...new Set(rows.flatMap((r) => r.markets))],
      },
    ],
    [rows],
  );

  const onSort = (key: ColKey) => {
    setSort((prev) =>
      prev?.key !== key
        ? { key, dir: "asc" }
        : prev.dir === "asc"
          ? { key, dir: "desc" }
          : null,
    );
    setPage(1);
  };

  const renderCell = (r: Row, key: ColKey) => {
    const muted = <span className="text-sm text-muted-foreground">—</span>;
    const text = (s: string, cls = "") =>
      s ? <span className={`truncate text-sm ${cls}`}>{s}</span> : muted;
    switch (key) {
      case "quoteNo":
        return (
          <span className="text-sm font-medium text-foreground">{r.q.no}</span>
        );
      case "shipTo":
        return r.shipTos.length > 1 ? (
          <OverflowList values={r.shipTos} label="ship-tos" />
        ) : (
          text(r.shipTos[0] ?? "")
        );
      case "products":
        return r.products.length ? (
          <OverflowList values={r.products} label="products" />
        ) : (
          muted
        );
      case "gallons":
      case "net":
      case "total":
        return text(textOf(r, key), "tabular-nums text-foreground");
      case "status":
        return (
          <StatusChip tone={QUOTE_STATUS_TONE[r.q.stage]} variant="text">
            {r.q.stage}
          </StatusChip>
        );
      case "updated": {
        const d = new Date(r.q.updatedAt);
        return (
          <TwoLineCell
            title={dateIn(d, timeZone)}
            description={timeIn(d, timeZone)}
          />
        );
      }
      case "actions":
        return null;
      default:
        return text(textOf(r, key));
    }
  };

  const nothing = sorted.length === 0 && !colFiltersOpen;
  const fold = useHeadFold();
  const openQuote = open ? quotes.find((q) => q.id === open.id) : undefined;

  return (
    <AppShell
      className="bg-fp-shell-ground"
      flushTop
      title="Quotes"
      headerCollapsed={fold.collapsed}
      headerDivider={false}
      topBar={<TopBar user={USER} divider={false} searchPlaceholder="Search" />}
      sidebar={
        <NavigationDrawer
          className="rounded-lg bg-sidebar"
          brand={{ name: "Sales", icon: <Boxes />, iconClassName: "bg-brand" }}
          groups={SALES_NAV}
          activeKey="quotes"
          onNavigate={(key) =>
            key !== "quotes" && toast("Only Quotes is part of this mock")
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <HeadFold collapsed={fold.collapsed}>
          <FuelOrdersViewBar
            {...savedViews}
            {...displayViewsFor({ board: false, map: false }, view, setView)}
            ctaLabel="Create quote"
            onCreateOrder={startCreate}
            onExport={() => setExporting(true)}
          />
        </HeadFold>

        <div className={fold.gap}>
          <ListToolbar
            viewSwitch={false}
            headCollapse={fold.headCollapse}
            viewToolsInto={bar.into}
            viewStatement={
              <ViewStatement count={sorted.length} one="quote" many="quotes" />
            }
            searchValue={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Search quotes, customers, ship-tos…"
            filters={
              <ListFilters
                facets={facets}
                value={facetSel}
                countFor={(sel) => narrowFacets(sel).length}
                onApply={(sel) => {
                  setFacetSel(sel);
                  setPage(1);
                }}
              />
            }
            columns={TOGGLE_COLUMNS}
            hiddenColumns={hidden}
            columnOrder={columnOrder}
            onReorderColumns={setColumnOrder}
            onToggleColumn={(k) =>
              setHidden((prev) => {
                const next = new Set(prev);
                if (next.has(k as ColKey)) next.delete(k as ColKey);
                else next.add(k as ColKey);
                return next;
              })
            }
            onShowAllColumns={() => setHidden(new Set())}
            searchFields={TOGGLE_COLUMNS}
            colScope={colScope}
            onColScopeChange={(v) => {
              setColScope(v);
              setPage(1);
            }}
            colQuery={colQuery}
            onColQueryChange={(v) => {
              setColQuery(v);
              setPage(1);
            }}
            columnFiltersOpen={colFiltersOpen}
            settings
            columnFilterCount={activeColFilters.length}
            view={view}
            onViewChange={setView}
            showGroupBy={false}
          />
          <FilterChips
            facets={facets}
            selected={facetSel}
            onChange={(next) => {
              setFacetSel(next);
              setPage(1);
            }}
          >
            <ColumnSearchChip
              className={facetSel.size > 0 ? "" : undefined}
              searchFields={TOGGLE_COLUMNS}
              colScope={colScope}
              colQuery={colQuery}
              onClear={() => {
                setColQuery("");
                setPage(1);
              }}
            />
          </FilterChips>
        </div>

        <div className="relative mt-4 min-h-0 flex-1">
          <div className="h-full min-h-0">
            {nothing ? (
              <Empty className="h-full">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    {sq ? <SearchX /> : <ReceiptText />}
                  </EmptyMedia>
                  <EmptyTitle>
                    {sq ? "No matching quotes" : "No quotes"}
                  </EmptyTitle>
                  {sq && (
                    <EmptyDescription>{`No quotes match “${search.trim()}”.`}</EmptyDescription>
                  )}
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (sq) setSearch("");
                      else startCreate();
                      setPage(1);
                    }}
                  >
                    {sq ? "Clear search" : "Create quote"}
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <ListTable
                topBar={bar.slot}
                rows={pageRows}
                columns={COLUMNS}
                hidden={hidden}
                sort={sort}
                onSort={onSort}
                rowId={(r) => r.q.id}
                renderCell={renderCell}
                actionsKey="actions"
                columnOrder={columnOrder}
                onReorderColumns={setColumnOrder}
                columnWidths={columnWidths}
                onResizeColumns={setColumnWidths}
                openLabel={(r) => `Open quote ${r.q.no}`}
                onOpenRow={(r) => setOpen({ id: r.q.id, creating: false })}
                showColumnFilters={colFiltersOpen}
                onToggleColumnFilters={() =>
                  setColFiltersOpen((o) => {
                    if (o) {
                      setColFilters({});
                      setPage(1);
                    }
                    return !o;
                  })
                }
                columnFilters={colFilters}
                onColumnFilterChange={(key, value) => {
                  setColFilters((prev) => ({ ...prev, [key]: value }));
                  setPage(1);
                }}
              />
            )}
          </div>
        </div>

        <div className="mt-4 shrink-0">
          <TablePagination
            page={page}
            pageSize={pageSize}
            total={sorted.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>

        <ExportSheet
          open={exporting}
          onOpenChange={setExporting}
          title="Export quotes"
          noun="quotes"
          nounOne="quote"
          count={sorted.length}
          filtersControl={
            <ListFilters
              facets={facets}
              value={facetSel}
              countFor={(sel) => narrowFacets(sel).length}
              onApply={(sel) => {
                setFacetSel(sel);
                setPage(1);
              }}
              fullWidth
            />
          }
          filters={[]}
          onExport={(format) => {
            setExporting(false);
            toast.success(
              `Exporting ${sorted.length} ${sorted.length === 1 ? "quote" : "quotes"} as .${format}`,
            );
          }}
        />

        {openQuote && (
          <QuoteMockSheet
            key={openQuote.id}
            quote={openQuote}
            ctx={ctx}
            creating={open!.creating}
            onClose={() => setOpen(null)}
          />
        )}
      </div>
    </AppShell>
  );
}

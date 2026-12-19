import * as React from "react";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { TablePagination } from "@/components/tables-layout/TablePagination";
import { BulkActionBar, type BulkAction } from "@/components/tables-layout/BulkActionBar";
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
import { ListTable, type ListColumn } from "../ListTable";
import { useSavedViews } from "../useSavedViews";

/*
  THE SHARED LIST, for the Team Access mock (Yash, 2026-12-18) — the same
  parts as Quotes: views as tabs with the CTA, the toolbar (search, Filters,
  Settings gear, fold chevron), the chip shelf, the table, pagination. One
  thing on top of the Quotes list: row ticks with the bulk bar. No preset
  view tabs (view-row Rule 2) — a role is a facet in Filters.
*/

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

export interface TeamListProps<R, K extends string> {
  rows: R[];
  columns: ListColumn<K>[];
  rowId: (r: R) => string;
  text: (r: R, key: K) => string;
  sortValue?: (r: R, key: K) => number | undefined;
  renderCell: (r: R, key: K) => React.ReactNode;
  facets: ListFacet[];
  facetValues: (r: R, facet: string) => string[];
  storageKey: string;
  noun: string;
  nounOne: string;
  searchPlaceholder: string;
  /** Omit both for a list nobody creates in here (Team access › Customers). */
  ctaLabel?: string;
  onCreate?: () => void;
  onOpen?: (r: R) => void;
  openLabel: (r: R) => string;
  rowMenu?: (r: R) => React.ReactNode;
  emptyIcon: React.ReactNode;
  /** Row ticks and what the bar does with them. */
  bulk?: (ids: string[], clear: () => void) => BulkAction[];
  /** A date window beside search (the Activity feed) — the caller narrows
   *  `rows` to it. */
  dateControl?: React.ReactNode;
}

export function TeamList<R, K extends string>(p: TeamListProps<R, K>) {
  const labelled = p.columns.filter((c) => c.label);
  const toggleColumns = labelled.map((c) => ({ key: c.key, label: c.label }));
  const firstKey = labelled[0]?.key ?? "";
  const DEFAULT: ViewState = {
    mode: "table",
    search: "",
    sortKey: null,
    sortDir: null,
    hidden: [],
    pageSize: 25,
    colScope: firstKey,
    colQuery: "",
    colFilters: {},
    columnOrder: [],
    columnWidths: {},
    facets: [],
  };

  const [search, setSearch] = React.useState("");
  const [sort, setSort] = React.useState<{ key: K; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [hidden, setHidden] = React.useState<Set<K>>(new Set());
  const [colScope, setColScope] = React.useState<string>(firstKey);
  const [colQuery, setColQuery] = React.useState("");
  const [view, setView] = React.useState<ListView>("table");
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const [columnWidths, setColumnWidths] = React.useState<Record<string, number>>({});
  const [colFilters, setColFilters] = React.useState<Record<string, string>>({});
  const [colFiltersOpen, setColFiltersOpen] = React.useState(false);
  const [facetSel, setFacetSel] = React.useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const activeColFilters = Object.entries(colFilters).filter(([, v]) => v.trim() !== "");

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
    defaultState: DEFAULT,
    keyOf,
    apply: (s: ViewState) => {
      setView(s.mode ?? "table");
      setSearch(s.search);
      setSort(s.sortKey && s.sortDir ? { key: s.sortKey as K, dir: s.sortDir } : null);
      setHidden(new Set(s.hidden as K[]));
      setPageSize(s.pageSize);
      setColScope(s.colScope);
      setColQuery(s.colQuery);
      setColFilters(s.colFilters);
      setColFiltersOpen(Object.values(s.colFilters).some((v) => v.trim() !== ""));
      setColumnOrder(s.columnOrder);
      setColumnWidths(s.columnWidths);
      setFacetSel(new Set(s.facets));
      setPage(1);
    },
    storageKey: p.storageKey,
  });

  const sq = search.trim().toLowerCase();
  const cq = colQuery.trim().toLowerCase();
  const searched = p.rows.filter(
    (r) =>
      (!sq || toggleColumns.some((c) => p.text(r, c.key).toLowerCase().includes(sq))) &&
      (!cq || p.text(r, colScope as K).toLowerCase().includes(cq)) &&
      activeColFilters.every(([key, value]) =>
        p.text(r, key as K).toLowerCase().includes(value.trim().toLowerCase()),
      ),
  );
  /* Facets AND across, OR within one. */
  const narrow = (sel: ReadonlySet<string>) =>
    sel.size === 0
      ? searched
      : searched.filter((r) =>
          p.facets.every((f) => {
            const ids = [...sel].filter((id) => id.startsWith(`${f.key}:`));
            return ids.length === 0 || p.facetValues(r, f.key).some((v) => sel.has(`${f.key}:${v}`));
          }),
        );
  const filtered = narrow(facetSel);
  const sorted = !sort
    ? filtered
    : [...filtered].sort((a, b) => {
        const dir = sort.dir === "asc" ? 1 : -1;
        const na = p.sortValue?.(a, sort.key);
        const nb = p.sortValue?.(b, sort.key);
        return dir * (na !== undefined && nb !== undefined ? na - nb : p.text(a, sort.key).localeCompare(p.text(b, sort.key)));
      });
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const pageIds = pageRows.map(p.rowId);
  const bar = useViewBar();
  const fold = useHeadFold();
  const nothing = sorted.length === 0 && !colFiltersOpen;
  const clear = () => setSelected(new Set());
  const actions = p.bulk && selected.size > 0 ? p.bulk([...selected], clear) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <HeadFold collapsed={fold.collapsed}>
        <FuelOrdersViewBar
          {...savedViews}
          {...displayViewsFor({ board: false, map: false }, view, setView)}
          ctaLabel={p.ctaLabel}
          onCreateOrder={p.onCreate}
        />
      </HeadFold>

      <div className={fold.gap}>
        <ListToolbar
          viewSwitch={false}
          headCollapse={fold.headCollapse}
          viewToolsInto={bar.into}
          viewStatement={<ViewStatement count={sorted.length} one={p.nounOne} many={p.noun} />}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder={p.searchPlaceholder}
          dateControl={p.dateControl}
          filters={
            <ListFilters
              facets={p.facets}
              value={facetSel}
              countFor={(sel) => narrow(sel).length}
              onApply={(sel) => {
                setFacetSel(sel);
                setPage(1);
              }}
            />
          }
          columns={toggleColumns}
          hiddenColumns={hidden}
          columnOrder={columnOrder}
          onReorderColumns={setColumnOrder}
          onToggleColumn={(k) =>
            setHidden((prev) => {
              const next = new Set(prev);
              if (next.has(k as K)) next.delete(k as K);
              else next.add(k as K);
              return next;
            })
          }
          onShowAllColumns={() => setHidden(new Set())}
          searchFields={toggleColumns}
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
          facets={p.facets}
          selected={facetSel}
          onChange={(next) => {
            setFacetSel(next);
            setPage(1);
          }}
        >
          <ColumnSearchChip
            className={facetSel.size > 0 ? "" : undefined}
            searchFields={toggleColumns}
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
                <EmptyMedia variant="icon">{sq ? <SearchX /> : p.emptyIcon}</EmptyMedia>
                <EmptyTitle>{sq ? `No matching ${p.noun}` : `No ${p.noun}`}</EmptyTitle>
                {sq && <EmptyDescription>{`No ${p.noun} match “${search.trim()}”.`}</EmptyDescription>}
              </EmptyHeader>
              {(sq || p.ctaLabel) && (
              <EmptyContent>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (sq) setSearch("");
                    else p.onCreate?.();
                    setPage(1);
                  }}
                >
                  {sq ? "Clear search" : p.ctaLabel}
                </Button>
              </EmptyContent>
              )}
            </Empty>
          ) : (
            <ListTable
              topBar={bar.slot}
              rows={pageRows}
              columns={p.columns}
              hidden={hidden}
              sort={sort}
              onSort={(key: K) => {
                setSort((prev) =>
                  prev?.key !== key ? { key, dir: "asc" } : prev.dir === "asc" ? { key, dir: "desc" } : null,
                );
                setPage(1);
              }}
              rowId={p.rowId}
              renderCell={p.renderCell}
              actionsKey={"actions" as K}
              rowMenu={p.rowMenu}
              columnOrder={columnOrder}
              onReorderColumns={setColumnOrder}
              columnWidths={columnWidths}
              onResizeColumns={setColumnWidths}
              openLabel={p.openLabel}
              onOpenRow={p.onOpen}
              selectedIds={p.bulk ? selected : undefined}
              onToggleRow={
                p.bulk
                  ? (id) =>
                      setSelected((prev) => {
                        const out = new Set(prev);
                        if (out.has(id)) out.delete(id);
                        else out.add(id);
                        return out;
                      })
                  : undefined
              }
              onToggleAll={
                p.bulk
                  ? (next) =>
                      setSelected((prev) => {
                        const out = new Set(prev);
                        pageIds.forEach((id) => (next ? out.add(id) : out.delete(id)));
                        return out;
                      })
                  : undefined
              }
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

        {actions.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
            <div className="pointer-events-auto">
              <BulkActionBar count={selected.size} noun={p.nounOne} actions={actions} tools={false} onClear={clear} />
            </div>
          </div>
        )}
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
    </div>
  );
}

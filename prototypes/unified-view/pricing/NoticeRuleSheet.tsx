import * as React from "react";
import { useA11y } from "@/components/theme";
import { ScrollXBar, useScrollX } from "@/components/ui/scroll-x";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { toast } from "sonner";
import { MoreHorizontal, Power, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Pill } from "@/components/ui/pill";
import { GroupedListFooter, useGrouping, type GroupDim } from "@/components/tables-layout";
import { GroupByMenu } from "@/components/tables-layout/GroupByMenu";
import { TablePagination } from "@/components/tables-layout/TablePagination";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableCellSelect, TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { HangingPick, addPicked } from "./HangingPick";
import { ListFilters, type ListFacet } from "../ListFilters";
import { ListTable, type ListColumn, type ListSort } from "../ListTable";
import { useViewBar } from "../ListToolbar";
import { fitColumns } from "./fitColumns";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, SheetRail, type TimelineEntry } from "../SheetCards";
import { NOW, plural } from "./changeLog";
import { useChangeLog } from "./changeLogStore";
import { timeLabel } from "./fees";
import { EmailSheet, PreviewCard, SendNowDialog, ShiptoCell } from "./NoticeParts";
import { DaysCell, HolidaysField, TimesCell, presetOf } from "./ScheduleCells";
import { RuleQuantity, unconfigured } from "./NoticeQuantitySheet";
import { ASSUMED_GALLONS, galOf } from "./noticeQuantity";
import { TemplateFields, draftOf, type TemplateDraft } from "./NoticeTemplateSheet";
import { CATEGORIES, CURRENT_USER, CUSTOMERS, PRODUCTS, categoryOf, customerOf, shiptoOf, shiptosOfCustomer } from "./seed";
import {
  ALL_DAYS,
  BLANK_QUANTITY,
  WEEKDAYS,
  TENANT_TIME_ZONE,
  recipientOf,
  daysLabel,
  createRule,
  createTemplate,
  datedTemplateName,
  emailsOf,
  freeTemplateName,
  impactOf,
  noticesNow,
  pricedProducts,
  quantityTemplateOf,
  repOf,
  ruleOf,
  runRule,
  scopeShiptos,
  NOTICE_SOURCES,
  sendNow,
  setRuleActive,
  templateOf,
  updateRule,
  updateTemplate,
  useNotices,
  useTenantCustomers,
  type SendSlot,
  type Impact,
  type NoticeEmail,
  type NoticeRule,
  type NoticeTemplate,
  type ScopeRow,
} from "./notices";

/*
  PRICE NOTICES › NOTICE RULE (Yash, 2026-12-15) — the mock's form, on the
  shared RecordSheet:

  · Details — name.
  · Scope — a customer (pick several, a row each), its ship-tos (all,
    including new ones, or a pick), product categories, products, and the
    sales reps and recipients the emails carry, each read in a sheet over
    the rule. A customer with ship-tos left can have another row, for other
    products; a ship-to sits in one row.
  · When to send — the days and their send times (tenant's time zone); then the
    holidays left out.
  · Quantity — a quantity template, read here and edited on its own page, or
    Custom: one quantity for the rule.
  · Email template — picked, with its fields under it (the mock), or Custom to
    start fresh. Editing a picked template turns it into this rule's own
    dated copy, named beside the picker; the library's never changes here.

  THE PREVIEW sits in the right column — the email's head and first
  location, every column the template shows; the expand opens the whole
  email over the rule.

  AUTOSAVE (UV interactions §1): an existing rule saves 600ms after an edit
  settles — no Save, no Cancel. Its footer's act is Send now, which asks first
  with its impact. A new rule is created by its footer, then the same sheet
  becomes the rule.
*/

type Draft = Omit<NoticeRule, "id" | "code" | "createdAt" | "audit">;

const ALL_SHIPTOS = "All ship-tos, including new ones";
const ALL_PRODUCTS = "All products";
const ALL_CATEGORIES = "All product categories";
const CUSTOM = "Custom";
const HOLIDAYS = ["New Year's Day", "Martin Luther King Jr. Day", "Presidents' Day", "Memorial Day", "Juneteenth", "Independence Day", "Labor Day", "Columbus Day", "Veterans Day", "Thanksgiving Day", "Christmas Day"];
const BLANK_ROW: ScopeRow = { customerId: "", shiptoIds: null, categoryIds: [], productIds: null };

const blank = (templateId: string): Draft => ({
  name: "",
  active: true,
  scope: [BLANK_ROW],
  schedule: [{ days: WEEKDAYS, times: ["06:00"] }],
  holidays: ["Thanksgiving Day", "Christmas Day"],
  templateId,
  quantityTemplateId: null,
  quantity: BLANK_QUANTITY,
});

/** The rows with a customer and at least one ship-to. */
const readyScope = (scope: ScopeRow[]) => scope.filter((s) => s.customerId && s.shiptoIds?.length !== 0);
/** The ship-tos of a customer that rows already have. */
const takenShiptos = (rows: ScopeRow[], customerId: string) => new Set(rows.filter((s) => s.customerId === customerId).flatMap(scopeShiptos));
/** A customer with no ship-to left can't be added again. */
const usedUp = (rows: ScopeRow[], customerId: string) => {
  const taken = takenShiptos(rows, customerId);
  return taken.size > 0 && shiptosOfCustomer(customerId).every((x) => taken.has(x.id));
};
const TAKEN = "Already selected";

const loadText = (d: Draft) => galOf(d.quantity.gallons);
/** "Tank wagon loads", or a rule's own "Custom, 1,000 gal". */
const quantityText = (d: Draft) =>
  (d.quantityTemplateId && quantityTemplateOf(d.quantityTemplateId)?.name) || `Custom, ${loadText(d)}`;

/** What an edit changed, as the rule's history says it. */
function diffOf(a: Draft, b: Draft): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push(`Name: ${a.name} → ${b.name}`);
  if (JSON.stringify(a.scope) !== JSON.stringify(b.scope)) out.push("Scope changed");
  if (JSON.stringify(a.schedule) !== JSON.stringify(b.schedule)) out.push(`Schedule: ${b.schedule.map((x) => `${daysLabel(x.days)} ${x.times.map(timeLabel).join(", ")}`).join("; ")}`);
  if (a.holidays.join() !== b.holidays.join()) out.push(`Exclude holidays: ${b.holidays.join(", ") || "None"}`);
  if (quantityText(a) !== quantityText(b)) out.push(`Quantity template: ${quantityText(b)}`);
  if (b.quantityTemplateId)
    for (const [id, gal] of Object.entries(b.defaults ?? {})) {
      const was = a.defaults?.[id] ?? ASSUMED_GALLONS;
      if (gal && was !== gal) out.push(`Default quantity, ${categoryOf(id).name}: ${galOf(was)} → ${galOf(gal)}`);
    }
  if (a.templateId !== b.templateId) out.push(`Email template: ${templateOf(b.templateId).name}`);
  return out;
}

export function NoticeRuleSheet({ id, from, onClose, onOpen }: { id: string | null; from?: Draft; onClose: () => void; onOpen: (id: string) => void }) {
  const n = useNotices();
  const tenantCustomers = useTenantCustomers();
  const log = useChangeLog();
  const creating = id === null;
  const rule = n.rules.find((r) => r.id === id);
  const [start] = React.useState<Draft>(() => {
    if (rule) {
      const { id: _i, code: _c, createdAt: _a, audit: _u, ...rest } = rule;
      return rest;
    }
    return from ?? blank(n.templates.find((t) => t.isDefault)?.id ?? n.templates[0].id);
  });
  const [d, setD] = React.useState<Draft>(start);
  /* THE TEMPLATE AS THIS SHEET HOLDS IT — reset when another is picked. */
  const [tpl, setTpl] = React.useState<TemplateDraft>(() => draftOf(templateOf(start.templateId)));
  const watched = React.useMemo(() => ({ d, tpl }), [d, tpl]);
  const saveState = useDraftSaveState(watched, !creating);
  const session = React.useRef(`rule-${Date.now()}`);
  /* FIRST PARTY AND 3PL — each scope row reads its own source's rows. */
  const ctx = React.useMemo(() => ({ rows: [...log.rows, ...log.tplRows], ents: log.entityMap }), [log.rows, log.tplRows, log.entityMap]);

  /* CUSTOM (Yash, 2026-12-23) — the rule's own template: started fresh, or a
     dated copy the moment a library template is edited here. `pending` until
     it is first saved; after that it is a template only this rule uses. */
  const [pending, setPending] = React.useState(false);
  const ownTemplate = (): boolean => !!templateOf(d.templateId).custom && !noticesNow().rules.some((r) => r.templateId === d.templateId && r.id !== id);
  const isCustom = pending || ownTemplate();
  const editTemplate = (f: (x: TemplateDraft) => TemplateDraft) => {
    const next = f(tpl);
    if (JSON.stringify(next) === JSON.stringify(tpl)) return;
    if (isCustom) return setTpl(next);
    setPending(true);
    setTpl({ ...next, isDefault: false, custom: true, name: datedTemplateName(tpl.name) });
  };

  /** Saves the rule's own template and returns the id to keep; a library
   *  template is never changed from here. */
  const keepTemplate = (): string => {
    if (pending) {
      const made = createTemplate({ ...tpl, name: freeTemplateName(tpl.name.trim() || datedTemplateName(CUSTOM)) }, CURRENT_USER);
      setPending(false);
      return made.id;
    }
    const stored = templateOf(d.templateId);
    if (ownTemplate() && JSON.stringify(tpl) !== JSON.stringify(draftOf(stored)))
      updateTemplate({ ...tpl, name: tpl.name.trim() ? freeTemplateName(tpl.name, stored.id) : stored.name, id: stored.id, editedAt: NOW, editedBy: CURRENT_USER }, CURRENT_USER);
    return d.templateId;
  };

  /* CLOSING KEEPS THE LAST EDIT — one made inside the 600ms is saved on the way out. */
  const unsaved = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => unsaved.current?.(), []);
  React.useEffect(() => {
    if (creating) return;
    const save = () => {
      unsaved.current = null;
      const live = ruleOf(id!);
      if (!live || !d.name.trim()) return;
      const templateId = keepTemplate();
      /* Active is the header menu's, not the draft's. */
      /* A scope row still being filled in waits; the rest saves. */
      const next = { ...d, scope: scope.length ? scope : live.scope, templateId, active: live.active, name: d.name.trim() };
      if (templateId !== d.templateId) setD((x) => ({ ...x, templateId }));
      const merged = { ...live, ...next };
      if (JSON.stringify(merged) === JSON.stringify(live)) return;
      updateRule(merged, diffOf(start, next), session.current, CURRENT_USER);
    };
    unsaved.current = save;
    const t = window.setTimeout(save, 600);
    return () => window.clearTimeout(t);
  }, [d, tpl]); // eslint-disable-line react-hooks/exhaustive-deps

  const scope = readyScope(d.scope);
  /* THE PREVIEW FOLLOWS, NEVER HOLDS UP TYPING — priced again only when what
     it prices changes, after the field has shown the edit. */
  const live = React.useMemo(
    () => ({ scope: readyScope(d.scope), quantityTemplateId: d.quantityTemplateId, quantity: d.quantity, defaults: d.defaults, templateId: d.templateId, tpl }),
    [d.scope, d.quantityTemplateId, d.quantity, d.defaults, d.templateId, tpl],
  );
  const shown = React.useDeferredValue(live);
  const run = React.useMemo(
    () => (shown.scope.length ? runRule(shown, ctx.rows, log.entityMap, n.holds, NOW) : null),
    [shown.scope, shown.quantityTemplateId, shown.quantity, shown.defaults, ctx.rows, log.entityMap, n.holds, n.quantityTemplates], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const emails = React.useMemo(() => {
    if (!run) return [];
    const draftRule = { ...d, scope: shown.scope, id: id ?? "draft", code: "", createdAt: NOW, audit: [] } as NoticeRule;
    const template: NoticeTemplate = { ...shown.tpl, id: shown.templateId, editedAt: NOW, editedBy: CURRENT_USER };
    return emailsOf(draftRule, run, { recipients: n.recipients, template, overrides: n.reps, sendId: "preview", t: NOW }).filter((e) => e.status !== "noRecipient");
  }, [run, shown, n.recipients, n.reps]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = React.useMemo(() => pricedProducts({ scope }, ctx.rows), [d.scope, ctx.rows]); // eslint-disable-line react-hooks/exhaustive-deps

  /* A product category the picked template is not configured for needs its default. */
  const picked = d.quantityTemplateId ? quantityTemplateOf(d.quantityTemplateId) : undefined;
  const noDefault = picked ? unconfigured(picked.rows, products).some((x) => d.defaults?.[x.category.id] === 0) : !d.quantity.gallons;

  const [expanded, setExpanded] = React.useState<number | null>(null);
  const [repsFor, setRepsFor] = React.useState<ScopeRow | null>(null);
  const [recipsFor, setRecipsFor] = React.useState<ScopeRow | null>(null);
  const [impact, setImpact] = React.useState<Impact | null>(null);

  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "rule-details" },
    !d.scope.some((s) => s.customerId) && { key: "scope", label: "Add a customer", target: "rule-scope" },
    d.scope.some((s) => s.customerId && s.shiptoIds?.length === 0) && { key: "shiptos", label: "Select ship-tos", target: "rule-scope" },
    d.schedule.some((x) => !x.days.length) && { key: "days", label: "Pick the days", target: "rule-when" },
    d.schedule.some((x) => !x.times.length) && { key: "times", label: "Add a send time", target: "rule-when" },
    noDefault && { key: "quantity", label: "Enter a quantity", target: "rule-quantity" },
    isCustom && !tpl.name.trim() && { key: "template", label: "Enter a template name", target: "rule-template" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const create = () => {
    if (missing.length) return;
    const templateId = keepTemplate();
    const r = createRule({ ...d, templateId, scope, name: d.name.trim() }, CURRENT_USER);
    toast.success(`${r.name} created`);
    onOpen(r.id);
  };

  const setScope = (i: number, patch: Partial<ScopeRow>) => setD((x) => ({ ...x, scope: x.scope.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  /* A CUSTOMER CAN BE ADDED AGAIN while it has ship-tos left (PM, 2026-12-24).
     The new row takes only those, so its ship-tos start unpicked. */
  const newRow = (customerId: string, others: ScopeRow[]): ScopeRow => ({ ...BLANK_ROW, customerId, shiptoIds: others.some((s) => s.customerId === customerId) ? [] : null });
  const idsOf = (names: string[]) => names.map((nm) => CUSTOMERS.find((c) => c.name === nm)?.id).filter((v): v is string => !!v);
  /* PICK SEVERAL CUSTOMERS, A ROW EACH — the first fills this row. */
  const pickCustomers = (i: number, names: string[]) =>
    setD((x) => {
      const ids = idsOf(names);
      const own = x.scope[i].customerId;
      const mine = ids.includes(own) ? own : (ids[0] ?? "");
      const others = x.scope.filter((_, j) => j !== i);
      const rows = x.scope.map((s, j) => (j !== i || mine === own ? s : { ...s, shiptoIds: newRow(mine, others).shiptoIds, customerId: mine }));
      return { ...x, scope: [...rows, ...ids.filter((c) => c !== mine).map((c) => newRow(c, others))] };
    });
  const pickTemplate = (name: string) => {
    if (name === CUSTOM) {
      if (isCustom) return;
      setPending(true);
      setTpl({ ...draftOf(undefined), custom: true, name: datedTemplateName(CUSTOM) });
      return;
    }
    const t = n.templates.find((x) => x.name === name);
    if (!t) return;
    setPending(false);
    setD((x) => ({ ...x, templateId: t.id }));
    setTpl(draftOf(t));
  };
  const usedNames = (rows: ScopeRow[]) => tenantCustomers.filter((c) => usedUp(rows, c.id)).map((c) => c.name);
  const customerAbout = (taken: string[]) => Object.fromEntries(taken.map((name) => [name, { label: name, end: TAKEN }]));
  const [addedSlot, setAddedSlot] = React.useState<number | null>(null);
  const setSlot = (i: number, patch: Partial<SendSlot>) => setD((x) => ({ ...x, schedule: x.schedule.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));
  const freeDays = ALL_DAYS.filter((day) => !d.schedule.some((x) => x.days.includes(day)));

  const entries: TimelineEntry[] = (rule?.audit ?? []).map((a) => ({ at: new Date(a.at).toISOString(), by: a.by, changes: a.changes })).reverse();

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      fit={{ tables: [[220, 200, 170, 170, 110, 110, 52]], rail: true }}
      createTitle="Create notice rule"
      editTitle={d.name || "Notice rule"}
      createAction="Create notice rule"
      editAction=""
      showCancel={false}
      pending={creating ? missing : undefined}
      headerAside={
        creating ? undefined : (
          <span className="flex items-center gap-1.5">
            {rule?.active ? <Pill kind="success">Active</Pill> : <Pill>Inactive</Pill>}
            <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />
          </span>
        )
      }
      headerSubtitle={<span className="text-sm text-muted-foreground">{rule ? `Price notices · ${rule.code}` : "Price notices"}</span>}
      headerMenu={
        rule ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                variant={rule.active ? "destructive" : "default"}
                onSelect={() => {
                  setRuleActive(rule.id, !rule.active, CURRENT_USER);
                  toast.success(`${rule.name} ${rule.active ? "deactivated" : "activated"}`);
                }}
              >
                <Power />
                {rule.active ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : undefined
      }
      footerPrimary={
        creating ? undefined : (
          <Button disabled={!rule?.active} onClick={() => rule && setImpact(impactOf({ ...rule, ...d, scope }, ctx, n.holds))}>
            Send now
          </Button>
        )
      }
      onSubmit={create}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
        <div className="flex min-w-0 flex-col gap-10">
          <SheetSection title="Details" id="rule-details">
            <SheetField label="Name" required>
              <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder="Enter rule name" />
            </SheetField>
          </SheetSection>

          <SheetSection
            title="Scope"
            id="rule-scope"
            flush
            hanging={
              <HangingPick
                label="Add customer"
                unitLabel="customer"
                noBulk
                options={tenantCustomers.map((c) => c.name)}
                taken={usedNames(d.scope)}
                about={customerAbout(usedNames(d.scope))}
                onPick={(names) => setD((x) => ({ ...x, scope: addPicked(x.scope, (s) => !s.customerId, idsOf(names).map((c) => newRow(c, x.scope))) }))}
              />
            }
          >
            {/* THE SCOPE TABLE (Yash, 2026-12-17) — tabbed pickers in every
                multi-select cell (All · Selected · Unselected), one "All
                ship-tos" row, a Pricing source per customer. Each column
                keeps the width its header and values need; wider than the
                sheet, the table scrolls sideways under the app's own bar
                (IX-97) with Customer pinned (ui §sheet width — "the name
                pinned"), the remove column pinned on the right: the other
                columns visibly slide under both edges. */}
            <PeekScroll widths={SCOPE_WIDTHS} pinned={52}>
              {(cols) => (
            <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: cols.reduce((a, b) => a + b, 52) }}>
              <colgroup>
                {cols.map((w, k) => (
                  <col key={k} style={{ width: w }} />
                ))}
                <col style={{ width: 52 }} />
              </colgroup>
              <thead>
                <tr className="bg-fp-table-header text-left [&>th]:border-b [&>th]:border-border">
                  <th className="sticky left-0 z-10 border-r border-border bg-fp-table-header px-3 py-2.5 text-left">
                    <TableRequiredLabel required>Customer</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left">
                    <TableRequiredLabel>Ship-tos</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left">
                    <TableRequiredLabel>Pricing source</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left">
                    <TableRequiredLabel>Product categories</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left">
                    <TableRequiredLabel>Products</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left font-medium">Sales reps</th>
                  <th className="px-3 py-2.5 text-left font-medium">Recipients</th>
                  <th aria-hidden className="sticky right-0 z-10 border-l border-border bg-fp-table-header text-left" />
                </tr>
              </thead>
              <tbody>
                {d.scope.map((s, i) => {
                  const sts = s.customerId ? shiptosOfCustomer(s.customerId) : [];
                  const cats = CATEGORIES.filter((c) => s.categoryIds.includes(c.id));
                  const prods = PRODUCTS.filter((p) => !s.categoryIds.length || s.categoryIds.includes(p.categoryId));
                  const mine = s.customerId ? scopeShiptos(s) : [];
                  const recipients = new Set(mine.map((sid) => recipientOf(sid, n.recipients)?.email).filter(Boolean)).size;
                  const reps = new Set(mine.map((sid) => repOf(sid, n.reps).name)).size;
                  const others = d.scope.filter((_, j) => j !== i);
                  const taken = usedNames(others);
                  /* Ship-tos another row has stay in the list, locked, and say so. */
                  const elsewhere = takenShiptos(others, s.customerId);
                  const split = others.some((x) => x.customerId === s.customerId);
                  return (
                    <tr key={i} className="group/row h-11 [&>td]:border-b [&>td]:border-border [&:last-child>td]:border-b-0">
                      <td className="sticky left-0 z-10 border-r border-border bg-popover p-0">
                        <SelectionTabsMultiSelect
                          values={s.customerId ? [customerOf(s.customerId).name] : []}
                          options={tenantCustomers.map((c) => c.name)}
                          noBulk
                          unavailable={taken}
                          about={customerAbout(taken)}
                          unitLabel="customer"
                          placeholder="Select customers"
                          aria-label={`Customer, row ${i + 1}`}
                          onChange={(picked) => pickCustomers(i, picked)}
                        />
                      </td>
                      <td className="relative p-0">
                        <SelectionTabsMultiSelect
                          disabled={!s.customerId}
                          wide
                          values={s.shiptoIds === null ? [ALL_SHIPTOS] : s.shiptoIds}
                          options={sts.map((x) => x.id)}
                          about={Object.fromEntries(sts.map((x) => [x.id, { label: x.name, lines: [x.address], end: elsewhere.has(x.id) ? TAKEN : undefined }]))}
                          unavailable={[...elsewhere]}
                          allOption={split ? undefined : ALL_SHIPTOS}
                          unitLabel="ship-to"
                          placeholder="Select ship-tos"
                          aria-label={`Ship-tos, row ${i + 1}`}
                          onChange={(v) => setScope(i, { shiptoIds: !split && (!v.length || v.includes(ALL_SHIPTOS)) ? null : v })}
                        />
                      </td>
                      <td className="relative p-0">
                        {/* ONE VALUE — a customer's email carries first-party or 3PL prices, never both. */}
                        <TableCellSelect
                          value={NOTICE_SOURCES.find((o) => o.key === (s.source ?? "first"))!.label}
                          options={NOTICE_SOURCES.map((o) => o.label)}
                          aria-label={`Pricing source, row ${i + 1}`}
                          onChange={(label) => setScope(i, { source: NOTICE_SOURCES.find((o) => o.label === label)?.key ?? "first" })}
                        />
                      </td>
                      <td className="relative p-0">
                        <SelectionTabsMultiSelect
                          values={cats.length ? cats.map((c) => c.name) : [ALL_CATEGORIES]}
                          options={CATEGORIES.map((c) => c.name)}
                          allOption={ALL_CATEGORIES}
                          unitLabel="product category"
                          placeholder="Select product categories"
                          aria-label={`Product categories, row ${i + 1}`}
                          onChange={(v) => setScope(i, { categoryIds: CATEGORIES.filter((c) => v.includes(c.name)).map((c) => c.id), productIds: null })}
                        />
                      </td>
                      <td className="relative p-0">
                        <SelectionTabsMultiSelect
                          values={s.productIds === null ? [ALL_PRODUCTS] : PRODUCTS.filter((p) => s.productIds!.includes(p.id)).map((p) => p.name)}
                          options={prods.map((p) => p.name)}
                          allOption={ALL_PRODUCTS}
                          unitLabel="product"
                          placeholder="Select products"
                          aria-label={`Products, row ${i + 1}`}
                          onChange={(v) => setScope(i, { productIds: !v.length || v.includes(ALL_PRODUCTS) ? null : prods.filter((p) => v.includes(p.name)).map((p) => p.id) })}
                        />
                      </td>
                      <td className="px-2">
                        <Button variant="ghost" size="xs" disabled={!mine.length} onClick={() => setRepsFor(s)}>
                          {plural(reps, "rep")}
                        </Button>
                      </td>
                      <td className="px-2">
                        <Button variant="ghost" size="xs" disabled={!mine.length} onClick={() => setRecipsFor(s)}>
                          {plural(recipients, "recipient")}
                        </Button>
                      </td>
                      <td className="sticky right-0 z-10 border-l border-border bg-popover p-0 text-center">
                        {d.scope.length > 1 && (
                          <TableRowRemove aria-label={`Remove ${s.customerId ? customerOf(s.customerId).name : `customer ${i + 1}`}`} onRemove={() => setD((x) => ({ ...x, scope: x.scope.filter((_, j) => j !== i) }))} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
              )}
            </PeekScroll>
          </SheetSection>

          <SheetSection
            title="When to send"
            id="rule-when"
            flush
            hanging={
              freeDays.length > 0 && (
                <HangingAdd
                  label="Add days"
                  onClick={() => {
                    setAddedSlot(d.schedule.length);
                    setD((x) => ({ ...x, schedule: [...x.schedule, { days: freeDays, times: ["08:00"], custom: !presetOf(freeDays) }] }));
                  }}
                />
              )
            }
          >
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-fp-table-header">
                  <th className="w-[34%] px-3 py-2.5 text-left">
                    <TableRequiredLabel required>Days</TableRequiredLabel>
                  </th>
                  <th className="px-3 py-2.5 text-left">
                    <TableRequiredLabel required>{`Send times (${TENANT_TIME_ZONE})`}</TableRequiredLabel>
                  </th>
                  <th aria-hidden className="w-[52px] border-l border-border text-left" />
                </tr>
              </thead>
              <tbody>
                {d.schedule.map((slot, i) => {
                  const taken = new Map(d.schedule.flatMap((x, j) => (j === i ? [] : x.days.map((day) => [day, daysLabel(x.days)] as const))));
                  return (
                    <React.Fragment key={i}>
                      <tr className="group/row h-11 border-b border-border last:border-b-0">
                        <td className="relative p-0">
                          <DaysCell
                            autoFocus={addedSlot === i}
                            days={slot.days}
                            custom={slot.custom}
                            taken={taken}
                            aria-label={`Days, row ${i + 1}`}
                            onChange={(days, custom) => setSlot(i, { days, custom })}
                          />
                        </td>
                        <td className="relative p-0">
                          <TimesCell times={slot.times} aria-label={`Send times, row ${i + 1}`} onChange={(times) => setSlot(i, { times })} />
                        </td>
                        <td className="relative border-l border-border p-0 text-center">
                          {d.schedule.length > 1 && (
                            <TableRowRemove aria-label={`Remove ${daysLabel(slot.days)}`} onRemove={() => setD((x) => ({ ...x, schedule: x.schedule.filter((_, j) => j !== i) }))} />
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </SheetSection>

          <SheetSection title="Exclude holidays">
            <HolidaysField options={HOLIDAYS} value={d.holidays} onChange={(holidays) => setD((x) => ({ ...x, holidays }))} />
          </SheetSection>

          <RuleQuantity templateId={d.quantityTemplateId} quantity={d.quantity} defaults={d.defaults} products={products} onChange={(patch) => setD((x) => ({ ...x, ...patch }))} />

          <SheetSection title="Email template" id="rule-template">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5">
              <SheetField label="Template">
                <Combobox
                  className="w-full"
                  value={isCustom ? CUSTOM : templateOf(d.templateId).name}
                  options={[CUSTOM, ...n.templates.filter((t) => !isCustom || pending || t.id !== d.templateId).map((t) => t.name)]}
                  onValueChange={pickTemplate}
                  aria-label="Email template"
                />
              </SheetField>
              {isCustom && (
                <SheetField label="Template name" required>
                  <Input
                    value={tpl.name}
                    onChange={(e) => setTpl((x) => ({ ...x, name: e.target.value }))}
                    onBlur={() => tpl.name.trim() && setTpl((x) => ({ ...x, name: freeTemplateName(x.name, pending ? undefined : d.templateId) }))}
                    placeholder="Enter template name"
                    aria-label="Template name"
                  />
                </SheetField>
              )}
            </div>
          </SheetSection>
          <TemplateFields d={tpl} setD={editTemplate} idPrefix="rule" />
        </div>
        <SheetRail>
          <PreviewCard emails={emails} onExpand={setExpanded} />
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>

      {expanded !== null && <EmailSheet emails={emails} start={expanded} onClose={() => setExpanded(null)} />}
      {repsFor && <PeopleSheet kind="rep" scope={repsFor} onClose={() => setRepsFor(null)} />}
      {recipsFor && <PeopleSheet kind="recipient" scope={recipsFor} emails={emails} onClose={() => setRecipsFor(null)} />}
      {rule && (
        <SendNowDialog
          title={`Send ${rule.name} now?`}
          impact={impact}
          action={impact ? `Send ${plural(impact.emails, "email")}` : "Send"}
          onClose={() => setImpact(null)}
          onConfirm={() => {
            const s = sendNow(rule.id, ctx, CURRENT_USER);
            setImpact(null);
            toast.success(`${rule.name}: ${plural(s.emails.filter((e) => e.status === "delivered").length, "email")} sent`);
          }}
        />
      )}
    </RecordSheet>
  );
}

// ------------------------------------------------- the list in a sheet --

/*
  A TABLE PEOPLE SEARCH AND FILTER IS A LIST (misses M-039) — the full list
  unit: search, Filters, the list table, pagination at its foot. The sales
  reps and recipients sheets over a rule.
*/
function SheetList<R, K extends string>({
  rows,
  columns,
  rowId,
  text,
  renderCell,
  facets,
  facetValues,
  groupDims,
  nounOne,
  searchPlaceholder,
  action,
  rowMenu,
  openLabel,
}: {
  rows: R[];
  columns: ListColumn<K>[];
  rowId: (r: R) => string;
  text: (r: R, k: K) => string;
  renderCell: (r: R, k: K) => React.ReactNode;
  facets: ListFacet[];
  facetValues: (r: R, f: string) => string[];
  groupDims: GroupDim<R>[];
  /** What one row is called, in a group's count. */
  nounOne: string;
  searchPlaceholder: string;
  action?: React.ReactNode;
  rowMenu?: (r: R) => React.ReactNode;
  openLabel: (r: R) => string;
}) {
  const [search, setSearch] = React.useState("");
  const [sel, setSel] = React.useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = React.useState<ListSort<K> | null>(null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const [columnWidths, setColumnWidths] = React.useState<Record<string, number>>({});
  const [colFiltersOpen, setColFiltersOpen] = React.useState(false);
  const [colFilters, setColFilters] = React.useState<Record<string, string>>({});
  const bar = useViewBar();
  const q = search.trim().toLowerCase();
  const narrow = (s: ReadonlySet<string>) =>
    rows.filter(
      (r) =>
        (!q || columns.some((c) => c.label && text(r, c.key).toLowerCase().includes(q))) &&
        Object.entries(colFilters).every(([k, v]) => !v.trim() || text(r, k as K).toLowerCase().includes(v.trim().toLowerCase())) &&
        facets.every((f) => {
          const mine = [...s].filter((x) => x.startsWith(`${f.key}:`));
          return !mine.length || facetValues(r, f.key).some((v) => s.has(`${f.key}:${v}`));
        })
    );
  const shown = narrow(sel);
  const sorted = sort ? [...shown].sort((a, b) => text(a, sort.key).localeCompare(text(b, sort.key)) * (sort.dir === "asc" ? 1 : -1)) : shown;
  const g = useGrouping<R, K>({ dimensions: groupDims, rows: sorted, rowId, hiddenColumns: NO_HIDDEN as Set<K>, page, pageSize });
  return (
    <div className="flex min-h-80 flex-1 flex-col gap-3">
      <div className="flex items-center gap-2">
        <InputGroup className="w-[280px]">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={search}
            placeholder={searchPlaceholder}
            aria-label="Search"
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </InputGroup>
        <ListFilters
          facets={facets}
          value={sel}
          countFor={(s) => narrow(s).length}
          onApply={(s) => {
            setSel(s);
            setPage(1);
          }}
        />
        <GroupByMenu
          dimensions={g.menuDimensions}
          value={g.groupBy}
          onChange={(next) => {
            g.setGrouping(next);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        {action}
      </div>
      <div className="relative min-h-0 flex-1">
        <ListTable
          rows={g.visibleRows}
          nodes={g.grouped ? g.groups.nodes : undefined}
          collapsedGroups={g.collapsed}
          onToggleGroupCollapse={g.toggleGroupCollapse}
          groupNoun={nounOne}
          hidden={g.effectiveHidden}
          columns={columns}
          sort={sort}
          onSort={(key) => setSort((p) => (p?.key !== key ? { key, dir: "asc" } : p.dir === "asc" ? { key, dir: "desc" } : null))}
          rowId={rowId}
          renderCell={renderCell}
          actionsKey={"actions" as K}
          rowMenu={rowMenu}
          openLabel={openLabel}
          topBar={bar.slot}
          columnOrder={columnOrder}
          onReorderColumns={setColumnOrder}
          columnWidths={columnWidths}
          onResizeColumns={setColumnWidths}
          showColumnFilters={colFiltersOpen}
          onToggleColumnFilters={() =>
            setColFiltersOpen((open) => {
              if (open) setColFilters({});
              return !open;
            })
          }
          columnFilters={colFilters}
          onColumnFilterChange={(key, value) => {
            setColFilters((prev) => ({ ...prev, [key]: value }));
            setPage(1);
          }}
        />
      </div>
      {g.grouped ? (
        <GroupedListFooter
          groupCount={g.groups.groupCount}
          rowCount={g.groups.rowCount}
          noun={nounOne}
          overCounts={g.groups.overCounts}
          allCollapsed={g.allCollapsed}
          onExpandAll={g.expandAll}
          onCollapseAll={g.collapseAll}
        />
      ) : (
        <TablePagination
          page={page}
          pageSize={pageSize}
          total={sorted.length}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
const NO_HIDDEN: Set<string> = new Set();

// ------------------------------------------------- sales reps, recipients --

type PersonRow = { shiptoId: string; name: string; email: string; phone: string; note?: string };
/** Under a recipient's email when this rule has no price for any of their
 *  ship-tos, so no email goes to them (Yash, 2026-12-25). */
const NO_PRICE = "No price to send";
/** What a second-level sheet keeps clear: its 112 gap, padding and rims. */
const SHEET_EDGES = 112 + 36;
type PersonKey = "shipto" | "name" | "email" | "phone" | "actions";

/** WHO EACH SHIP-TO HAS (PM, 2026-12-24) — read-only: one sales rep and one
 *  recipient per ship-to, set in Dispatch. */
function PeopleSheet({ kind, scope, emails, onClose }: { kind: "rep" | "recipient"; scope: ScopeRow; emails?: NoticeEmail[]; onClose: () => void }) {
  const n = useNotices();
  const k = useA11y().component;
  const sentTo = new Set(emails?.filter((e) => e.customerId === scope.customerId).flatMap((e) => e.to));
  const title = kind === "rep" ? "Sales reps" : "Recipients";
  const one = kind === "rep" ? "Sales rep" : "Recipient";
  const ids = scopeShiptos(scope);
  const rows = ids.map((shiptoId): PersonRow => {
    const p = kind === "rep" ? repOf(shiptoId, n.reps) : recipientOf(shiptoId, n.recipients);
    return { shiptoId, name: p?.name ?? "", email: p?.email ?? "", phone: p && "phone" in p ? p.phone : "", note: emails && p && !sentTo.has(p.email) ? NO_PRICE : undefined };
  });
  /* A person's ship-tos sit together; ship-tos with nobody come first. */
  rows.sort((a, b) => a.name.localeCompare(b.name));
  const none = `No ${one.toLowerCase()}`;
  /* EACH COLUMN AS WIDE AS WHAT IT PRINTS (UX-45), and the sheet as wide as
     the columns at the reader's Component size, so nothing scrolls sideways.
     Ship-to starts at its 170 and takes the spare, to fit name and address. */
  const linesOf = (r: PersonRow, c: PersonKey) => {
    const st = shiptoOf(r.shiptoId);
    return c === "shipto" ? [st.name, st.address] : c === "name" ? [r.name || none] : c === "actions" ? [] : [r[c]];
  };
  const natural = fitColumns<PersonKey, PersonRow>(
    [
      { key: "shipto", label: "Ship-to", width: 170, sortable: true, grow: 1 },
      { key: "name", label: one, width: 130, sortable: true, grow: 0 },
      { key: "email", label: "Email", width: 200, sortable: true, grow: 0 },
      ...(kind === "rep" ? [{ key: "phone" as const, label: "Phone", width: 130, sortable: true, grow: 0 }] : []),
    ],
    rows,
    linesOf,
    rows.some((r) => !r.name) ? ["name"] : [],
  );
  const [widestShipto] = fitColumns([{ key: "shipto" as const, label: "Name", width: 0 }], rows, linesOf);
  const fit = natural.map((c) => Math.ceil((c.key === "shipto" ? Math.max(c.width, widestShipto.width) : c.width) * k));
  /* A bigger Component size gives back its extra room before the table
     scrolls — never the room the text itself needs. */
  const room = window.innerWidth - SHEET_EDGES;
  const give = Math.max(1 / k, Math.min(1, room / fit.reduce((a, b) => a + b, 0)));
  const columns = natural.map((c) => ({ ...c, width: Math.floor(c.width * give) }));
  const text = (r: PersonRow, k: PersonKey) => (k === "shipto" ? `${shiptoOf(r.shiptoId).name} ${shiptoOf(r.shiptoId).address}` : k === "actions" ? "" : k === "email" && r.note ? `${r.email} ${r.note}` : r[k]);
  return (
    <RecordSheet
      open
      presentation="sheet"
      level={2}
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      fit={{ tables: [fit] }}
      editTitle={title}
      createTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${customerOf(scope.customerId).name} · ${plural(ids.length, "ship-to")}`}</span>}
      onSubmit={() => {}}
    >
      <SheetList<PersonRow, PersonKey>
        rows={rows}
        columns={columns}
        rowId={(r) => r.shiptoId}
        text={text}
        renderCell={(r, k) => {
          if (k === "shipto") return <ShiptoCell ids={[r.shiptoId]} />;
          if (k === "name" && !r.name) return <Pill kind="caution">{none}</Pill>;
          if (k === "email" && r.note)
            return (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{r.email}</span>
                <span className="truncate text-xs text-muted-foreground">{r.note}</span>
              </span>
            );
          return <span className="block truncate">{text(r, k) || "—"}</span>;
        }}
        facets={[{ key: "person", label: one, options: [...new Set(rows.map((r) => r.name || none))].sort() }]}
        facetValues={(r) => [r.name || none]}
        groupDims={[{ key: "person", label: one, hides: "name", valuesOf: (r: PersonRow) => [r.name || none] }]}
        nounOne="ship-to"
        searchPlaceholder={`Search ${title.toLowerCase()}…`}
        openLabel={(r) => shiptoOf(r.shiptoId).name}
      />
    </RecordSheet>
  );
}

/* THE SCOPE COLUMNS — Customer, Ship-tos, Pricing source, Product categories,
   Products, Sales reps, Recipients (the remove column, 52, is pinned). */
const SCOPE_WIDTHS = [220, 200, 150, 190, 170, 110, 130];

/* THE PEEK (Yash, 2026-12-17 — like a carousel; a fade and a shadow were
   tried and looked off). When the table is wider than the sheet, the column
   at the right edge always shows in part, never ending flush with the edge:
   Ship-tos and Product categories take a little more or less so the edge
   falls near the middle of a column. Beside the IX-97 bar; on the Pavan list. */
function peekWidths(base: number[], visible: number): number[] {
  const total = base.reduce((a, b) => a + b, 0);
  if (!visible || total <= visible) return base;
  /** How much of the column at the edge shows, as a share of it. */
  const cut = (w: number[]) => {
    let edge = w[0];
    for (let k = 1; k < w.length; k++) {
      if (edge + w[k] >= visible) return (visible - edge) / w[k];
      edge += w[k];
    }
    return 1;
  };
  /* CUSTOMER STAYS PUT (Yash: "too much width") — Ship-tos and Product
     categories each give or take up to 40px; the least change that cuts the
     edge column near its middle wins. */
  let best = base;
  let score = Infinity;
  for (let a = -40; a <= 40; a += 4)
    for (let b = -40; b <= 40; b += 4) {
      const w = base.map((x, k) => (k === 1 ? x + a : k === 3 ? x + b : x));
      const sc = Math.abs(cut(w) - 0.45) * 1000 + Math.abs(a) + Math.abs(b);
      if (sc < score) [best, score] = [w, sc];
    }
  return best;
}
function PeekScroll({ widths, pinned, children }: { widths: number[]; pinned: number; children: (cols: number[]) => React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const m = useScrollX(ref);
  const cols = React.useMemo(() => peekWidths(widths, m.client - pinned), [widths, m.client, pinned]);
  return (
    <div>
      <div ref={ref} className="overflow-x-auto">
        {children(cols)}
      </div>
      <ScrollXBar target={ref} />
    </div>
  );
}

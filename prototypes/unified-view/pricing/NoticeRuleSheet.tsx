import * as React from "react";
import { ScrollXBar, useScrollX } from "@/components/ui/scroll-x";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { toast } from "sonner";
import { MoreHorizontal, Plus, Power, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Pill } from "@/components/ui/pill";
import { TablePagination } from "@/components/tables-layout/TablePagination";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableCellSelect, TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { ListFilters, type ListFacet } from "../ListFilters";
import { ListTable, type ListColumn, type ListSort } from "../ListTable";
import { useViewBar } from "../ListToolbar";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, SheetRail, type TimelineEntry } from "../SheetCards";
import { TokenMultiSelect } from "../TokenMultiSelect";
import { NOW, plural } from "./changeLog";
import { useChangeLog } from "./changeLogStore";
import { timeLabel } from "./fees";
import { EmailSheet, PreviewCard, SendNowDialog } from "./NoticeParts";
import { DaysCell, TimesCell, presetOf } from "./ScheduleCells";
import { TemplateFields, draftOf, type TemplateDraft } from "./NoticeTemplateSheet";
import { CATEGORIES, CURRENT_USER, CUSTOMERS, PRODUCTS, customerOf, shiptoOf, shiptosOfCustomer, type Contact } from "./seed";
import {
  ALL_DAYS,
  WEEKDAYS,
  daysLabel,
  createRule,
  createTemplate,
  emailsOf,
  impactOf,
  repOf,
  runRule,
  scopeShiptos,
  NOTICE_SOURCES,
  sendNow,
  setRep,
  setRuleActive,
  templateOf,
  updateRule,
  updateTemplate,
  useNotices,
  useTenantCustomers,
  type SendSlot,
  type Impact,
  type NoticeRule,
  type NoticeTemplate,
  type ScopeRow,
} from "./notices";

/*
  PRICE NOTICES › NOTICE RULE (Yash, 2026-12-15) — the mock's form, on the
  shared RecordSheet:

  · Details — name.
  · Scope — one row per customer (pick several, a row each): ship-tos (all,
    including new ones, or a pick), product categories, products, and the
    sales reps and recipients the emails carry, each opened in a sheet over
    the rule.
  · When to send — send times (ship-to local) beside the days and the
    holidays it does not send on.
  · Template — picked, with its fields under it (the mock). A change to a
    template other rules use saves as a new template for this rule, so the
    others do not change; a template only this rule uses changes in place.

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
const HOLIDAYS = ["New Year's Day", "Martin Luther King Jr. Day", "Presidents' Day", "Memorial Day", "Juneteenth", "Independence Day", "Labor Day", "Columbus Day", "Veterans Day", "Thanksgiving Day", "Christmas Day"];
const REPS: Contact[] = [...new Map(CUSTOMERS.map((c) => [c.salesperson.name, c.salesperson])).values()];
const MARCUS: Contact = { name: "Marcus Boudreaux", email: "marcus.boudreaux@gulfstatesfuel.com", phone: "(337) 555-0151" };
const ALL_REPS = [...REPS, MARCUS];
const BLANK_ROW: ScopeRow = { customerId: "", shiptoIds: null, categoryIds: [], productIds: null };

const blank = (templateId: string): Draft => ({
  name: "",
  active: true,
  scope: [BLANK_ROW],
  schedule: [{ days: WEEKDAYS, times: ["06:00"] }],
  holidays: ["Thanksgiving Day", "Christmas Day"],
  templateId,
});

/** What an edit changed, as the rule's history says it. */
function diffOf(a: Draft, b: Draft): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push(`Name: ${a.name} → ${b.name}`);
  if (JSON.stringify(a.scope) !== JSON.stringify(b.scope)) out.push("Scope changed");
  if (JSON.stringify(a.schedule) !== JSON.stringify(b.schedule)) out.push(`Schedule: ${b.schedule.map((x) => `${daysLabel(x.days)} ${x.times.map(timeLabel).join(", ")}`).join("; ")}`);
  if (a.holidays.join() !== b.holidays.join()) out.push(`Holidays: ${b.holidays.length}`);
  if (a.templateId !== b.templateId) out.push(`Template: ${templateOf(b.templateId).name}`);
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

  /** Where the template's edits go: in place when only this rule uses it,
   *  else a new template for this rule. Returns the id to keep. */
  const keepTemplate = (): string => {
    const stored = templateOf(d.templateId);
    if (JSON.stringify(tpl) === JSON.stringify(draftOf(stored))) return d.templateId;
    const others = n.rules.some((r) => r.templateId === d.templateId && r.id !== id);
    if (!others) {
      updateTemplate({ ...tpl, id: stored.id, editedAt: NOW, editedBy: CURRENT_USER }, CURRENT_USER);
      return d.templateId;
    }
    /* THE COPY IS NAMED BY ITS DATE (Yash, 2026-12-15): "Standard · Dec 15, 2026";
       a copy of a copy keeps the first name, and a second copy that day gets (2). */
    const base = stored.name.replace(/ · [A-Z][a-z]{2} \d{1,2}, \d{4}( \(\d+\))?$/, "");
    const stem = `${base} · ${new Date(NOW).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
    const names = new Set(n.templates.map((t) => t.name));
    let name = stem;
    for (let k = 2; names.has(name); k++) name = `${stem} (${k})`;
    const made = createTemplate({ ...tpl, isDefault: false, name }, CURRENT_USER);
    setTpl(draftOf(made));
    toast.message(`Saved as a new template: ${made.name}`);
    return made.id;
  };

  React.useEffect(() => {
    if (creating || !rule) return;
    const t = window.setTimeout(() => {
      if (!d.name.trim()) return;
      const templateId = keepTemplate();
      const next = { ...d, templateId };
      if (templateId !== d.templateId) setD(next);
      const changes = diffOf(start, next);
      if (!changes.length && JSON.stringify(next) === JSON.stringify(start)) return;
      updateRule({ ...rule, ...next, name: d.name.trim() }, changes, session.current, CURRENT_USER);
    }, 600);
    return () => window.clearTimeout(t);
  }, [d, tpl]); // eslint-disable-line react-hooks/exhaustive-deps

  const scope = d.scope.filter((s) => s.customerId);
  const emails = React.useMemo(() => {
    if (!scope.length) return [];
    const draftRule = { ...d, scope, id: id ?? "draft", code: "", createdAt: NOW, audit: [] } as NoticeRule;
    const run = runRule(draftRule, ctx.rows, log.entityMap, n.holds, NOW);
    const template: NoticeTemplate = { ...tpl, id: d.templateId, editedAt: NOW, editedBy: CURRENT_USER };
    return emailsOf(draftRule, run, { recipients: n.recipients, template, overrides: n.reps, sendId: "preview", t: NOW }).filter((e) => e.status !== "noRecipient");
  }, [d, tpl, ctx.rows, log.entityMap, n.holds, n.recipients, n.reps]); // eslint-disable-line react-hooks/exhaustive-deps

  const [expanded, setExpanded] = React.useState<number | null>(null);
  const [added, setAdded] = React.useState<number | null>(null);
  const [repsFor, setRepsFor] = React.useState<ScopeRow | null>(null);
  const [recipsFor, setRecipsFor] = React.useState<ScopeRow | null>(null);
  const [impact, setImpact] = React.useState<Impact | null>(null);

  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "rule-details" },
    !scope.length && { key: "scope", label: "Add a customer", target: "rule-scope" },
    d.schedule.some((x) => !x.days.length) && { key: "days", label: "Pick the days", target: "rule-when" },
    d.schedule.some((x) => !x.times.length) && { key: "times", label: "Add a send time", target: "rule-when" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const create = () => {
    if (missing.length) return;
    const templateId = keepTemplate();
    const r = createRule({ ...d, templateId, scope, name: d.name.trim() }, CURRENT_USER);
    toast.success(`${r.name} created`);
    onOpen(r.id);
  };

  const setScope = (i: number, patch: Partial<ScopeRow>) => setD((x) => ({ ...x, scope: x.scope.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  /* PICK SEVERAL CUSTOMERS, A ROW EACH — the first fills this row. */
  const pickCustomers = (i: number, names: string[]) =>
    setD((x) => {
      const ids = names.map((nm) => CUSTOMERS.find((c) => c.name === nm)?.id).filter((v): v is string => !!v);
      const own = x.scope[i].customerId;
      const mine = ids.includes(own) ? own : (ids[0] ?? "");
      const extra = ids.filter((c) => c !== mine && !x.scope.some((s) => s.customerId === c));
      const rows = x.scope.map((s, j) => (j === i ? { ...s, customerId: mine, shiptoIds: s.customerId === mine ? s.shiptoIds : null } : s));
      return { ...x, scope: [...rows, ...extra.map((customerId) => ({ ...BLANK_ROW, customerId }))] };
    });
  const pickTemplate = (templateId: string) => {
    setD((x) => ({ ...x, templateId }));
    setTpl(draftOf(templateOf(templateId)));
  };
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
              <HangingAdd
                label="Add customer"
                onClick={() => {
                  setAdded(d.scope.length);
                  setD((x) => ({ ...x, scope: [...x.scope, BLANK_ROW] }));
                }}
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
                  const recipients = n.recipients.filter((r) => r.customerId === s.customerId && (r.shiptoId === null || scopeShiptos(s).includes(r.shiptoId))).length;
                  const overrides = scopeShiptos(s).filter((sid) => n.reps[sid]).length;
                  const taken = d.scope.filter((x, j) => j !== i && x.customerId).map((x) => customerOf(x.customerId).name);
                  return (
                    <tr key={i} className="group/row h-11 [&>td]:border-b [&>td]:border-border [&:last-child>td]:border-b-0">
                      <td className="sticky left-0 z-10 border-r border-border bg-popover p-0">
                        <SelectionTabsMultiSelect
                          autoFocus={added === i}
                          values={s.customerId ? [customerOf(s.customerId).name] : []}
                          options={tenantCustomers.map((c) => c.name)}
                          unavailable={taken}
                          unitLabel="customer"
                          placeholder="Select customers"
                          aria-label={`Customer, row ${i + 1}`}
                          onChange={(picked) => pickCustomers(i, picked)}
                        />
                      </td>
                      <td className="relative p-0">
                        <SelectionTabsMultiSelect
                          disabled={!s.customerId}
                          values={s.shiptoIds === null ? [ALL_SHIPTOS] : s.shiptoIds.map((sid) => shiptoOf(sid).name)}
                          options={sts.map((x) => x.name)}
                          allOption={ALL_SHIPTOS}
                          unitLabel="ship-to"
                          placeholder="Select ship-tos"
                          aria-label={`Ship-tos, row ${i + 1}`}
                          onChange={(v) => setScope(i, { shiptoIds: !v.length || v.includes(ALL_SHIPTOS) ? null : sts.filter((x) => v.includes(x.name)).map((x) => x.id) })}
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
                          values={cats.map((c) => c.name)}
                          options={CATEGORIES.map((c) => c.name)}
                          unitLabel="category"
                          placeholder="All categories"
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
                        <Button variant="ghost" size="xs" disabled={!s.customerId} onClick={() => setRepsFor(s)}>
                          {overrides ? `${1 + overrides} reps` : "1 rep"}
                        </Button>
                      </td>
                      <td className="px-2">
                        <Button variant="ghost" size="xs" disabled={!s.customerId} onClick={() => setRecipsFor(s)}>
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
                    <TableRequiredLabel required>Send times (ship-to local time)</TableRequiredLabel>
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

          <SheetSection title="Holidays">
            <SheetField label="Don't send on">
              <TokenMultiSelect options={HOLIDAYS} value={d.holidays} onChange={(holidays) => setD((x) => ({ ...x, holidays }))} addLabel="Add holidays" searchPlaceholder="Search holidays…" />
            </SheetField>
          </SheetSection>

          <SheetSection title="Template">
            <SheetField label="Template">
              <Combobox
                className="w-full"
                value={templateOf(d.templateId).name}
                options={n.templates.map((t) => t.name)}
                onValueChange={(name) => {
                  const t = n.templates.find((x) => x.name === name);
                  if (t) pickTemplate(t.id);
                }}
                aria-label="Template"
              />
            </SheetField>
          </SheetSection>
          <TemplateFields d={tpl} setD={(f) => setTpl(f)} idPrefix="rule" />
        </div>
        <SheetRail>
          <PreviewCard emails={emails} onExpand={setExpanded} />
          {!creating && <ActivityCard title="History" entries={entries} />}
        </SheetRail>
      </div>

      {expanded !== null && <EmailSheet emails={emails} start={expanded} onClose={() => setExpanded(null)} />}
      {repsFor && <RepsSheet scope={repsFor} onClose={() => setRepsFor(null)} />}
      {recipsFor && <RecipientsSheet scope={recipsFor} onClose={() => setRecipsFor(null)} />}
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
  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-0 flex-col gap-3">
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
        <span className="flex-1" />
        {action}
      </div>
      <div className="relative min-h-0 flex-1">
        <ListTable
          rows={sorted.slice((page - 1) * pageSize, page * pageSize)}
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
    </div>
  );
}

// ------------------------------------------------------------ sales reps --

type RepRow = { shiptoId: string | null; count: number };
type RepKey = "shipto" | "name" | "email" | "phone" | "actions";
const REP_COLUMNS: ListColumn<RepKey>[] = [
  { key: "shipto", label: "Ship-to", width: 280, sortable: true },
  { key: "name", label: "Name", width: 220, sortable: true },
  { key: "email", label: "Email", width: 300, sortable: true },
  { key: "phone", label: "Phone", width: 150, sortable: true },
  { key: "actions", label: "", width: 44 },
];
const CUSTOMER_LEVEL = "Customer level";

/** The customer's rep, and the ship-tos that carry another one. Saves as it goes. */
function RepsSheet({ scope, onClose }: { scope: ScopeRow; onClose: () => void }) {
  const n = useNotices();
  const c = customerOf(scope.customerId);
  const ids = scopeShiptos(scope);
  const overrides = ids.filter((sid) => n.reps[sid]);
  const free = ids.filter((sid) => !n.reps[sid]);
  const rows: RepRow[] = [{ shiptoId: null, count: ids.length - overrides.length }, ...overrides.map((shiptoId) => ({ shiptoId, count: 1 }))];
  const repFor = (r: RepRow) => (r.shiptoId ? repOf(r.shiptoId, n.reps) : c.salesperson);
  const text = (r: RepRow, k: RepKey) => {
    const rep = repFor(r);
    if (k === "shipto") return r.shiptoId ? shiptoOf(r.shiptoId).name : plural(r.count, "ship-to");
    if (k === "name") return rep.name;
    if (k === "email") return rep.email;
    if (k === "phone") return rep.phone;
    return "";
  };
  return (
    <RecordSheet
      open
      level={2}
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      fit={{ tables: [[280, 220, 300, 150, 44]] }}
      editTitle="Sales reps"
      createTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={<span className="text-sm text-muted-foreground">{c.name}</span>}
      onSubmit={() => {}}
    >
      <SheetList<RepRow, RepKey>
        rows={rows}
        columns={REP_COLUMNS}
        rowId={(r) => r.shiptoId ?? "customer"}
        text={text}
        renderCell={(r, k) => {
          const rep = repFor(r);
          if (k === "shipto")
            return r.shiptoId ? (
              <Combobox
                className="w-full"
                value={shiptoOf(r.shiptoId).name}
                options={[shiptoOf(r.shiptoId).name, ...free.map((x) => shiptoOf(x).name)]}
                aria-label={`Ship-to for ${rep.name}`}
                onValueChange={(name) => {
                  const to = ids.find((x) => shiptoOf(x).name === name);
                  if (!to || to === r.shiptoId) return;
                  setRep(r.shiptoId!, null);
                  setRep(to, rep);
                }}
              />
            ) : (
              <span className="flex items-center gap-2">
                {plural(r.count, "ship-to")}
                <Pill>{CUSTOMER_LEVEL}</Pill>
              </span>
            );
          if (k === "name" && r.shiptoId)
            return <Combobox className="w-full" value={rep.name} options={ALL_REPS.map((x) => x.name)} aria-label={`Sales rep for ${shiptoOf(r.shiptoId).name}`} onValueChange={(name) => setRep(r.shiptoId!, ALL_REPS.find((x) => x.name === name) ?? rep)} />;
          return <span className="block truncate">{text(r, k)}</span>;
        }}
        facets={[
          { key: "level", label: "Level", options: [CUSTOMER_LEVEL, "Ship-to override"] },
          { key: "rep", label: "Sales rep", options: [...new Set(rows.map((r) => repFor(r).name))].sort() },
        ]}
        facetValues={(r, f) => (f === "level" ? [r.shiptoId ? "Ship-to override" : CUSTOMER_LEVEL] : [repFor(r).name])}
        searchPlaceholder="Search sales reps…"
        action={
          free.length ? (
            <Button variant="outline" size="sm" onClick={() => setRep(free[0], ALL_REPS.find((x) => x.name !== c.salesperson.name) ?? c.salesperson)}>
              <Plus />
              Add ship-to override
            </Button>
          ) : undefined
        }
        rowMenu={(r) =>
          r.shiptoId ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${shiptoOf(r.shiptoId).name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setRep(r.shiptoId!, null)}>
                  <Trash2 />
                  Remove override
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
        openLabel={(r) => text(r, "shipto")}
      />
    </RecordSheet>
  );
}

// ------------------------------------------------------------ recipients --

type RecipRow = { key: string; shiptoId: string | null; name: string; email: string; phone: string };
type RecipKey = "shipto" | "name" | "email" | "phone" | "actions";
const RECIP_COLUMNS: ListColumn<RecipKey>[] = [
  { key: "shipto", label: "Ship-to", width: 300, sortable: true },
  { key: "name", label: "Name", width: 200, sortable: true },
  { key: "email", label: "Email", width: 300, sortable: true },
  { key: "phone", label: "Phone", width: 150, sortable: true },
  { key: "actions", label: "", width: 44 },
];

/** Who this customer's emails go to — managed on the Recipients page. */
function RecipientsSheet({ scope, onClose }: { scope: ScopeRow; onClose: () => void }) {
  const n = useNotices();
  const c = customerOf(scope.customerId);
  const ids = scopeShiptos(scope);
  const mine = n.recipients.filter((r) => r.customerId === c.id);
  const top = mine.filter((r) => r.shiptoId === null);
  const rows: RecipRow[] = [
    ...top.map((r) => ({ key: r.id, shiptoId: null, name: r.name, email: r.email, phone: r.phone })),
    ...ids.flatMap((sid) => {
      const rs = mine.filter((r) => r.shiptoId === sid);
      if (!rs.length) return top.length ? [] : [{ key: sid, shiptoId: sid, name: "", email: "", phone: "" }];
      return rs.map((r) => ({ key: r.id, shiptoId: sid, name: r.name, email: r.email, phone: r.phone }));
    }),
  ];
  const text = (r: RecipRow, k: RecipKey) => (k === "shipto" ? (r.shiptoId ? shiptoOf(r.shiptoId).name : CUSTOMER_LEVEL) : k === "actions" ? "" : r[k]);
  return (
    <RecordSheet
      open
      level={2}
      onOpenChange={(v) => !v && onClose()}
      mode="edit"
      fit={{ tables: [[300, 200, 300, 150, 44]] }}
      editTitle="Recipients"
      createTitle=""
      createAction=""
      showCancel={false}
      noFooter
      headerSubtitle={<span className="text-sm text-muted-foreground">{`${c.name} · ${plural(ids.length, "ship-to")}`}</span>}
      onSubmit={() => {}}
    >
      <SheetList<RecipRow, RecipKey>
        rows={rows}
        columns={RECIP_COLUMNS}
        rowId={(r) => r.key}
        text={text}
        renderCell={(r, k) => {
          if (k === "shipto")
            return r.shiptoId ? (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{shiptoOf(r.shiptoId).name}</span>
                <span className="truncate text-xs text-muted-foreground">{shiptoOf(r.shiptoId).address}</span>
              </span>
            ) : (
              <Pill>{CUSTOMER_LEVEL}</Pill>
            );
          if (k === "name" && !r.email) return <Pill kind="caution">No recipient</Pill>;
          return <span className="block truncate">{text(r, k)}</span>;
        }}
        facets={[
          { key: "level", label: "Level", options: [CUSTOMER_LEVEL, "Ship-to"] },
          { key: "status", label: "Recipient", options: ["Set", "No recipient"] },
        ]}
        facetValues={(r, f) => (f === "level" ? [r.shiptoId ? "Ship-to" : CUSTOMER_LEVEL] : [r.email ? "Set" : "No recipient"])}
        searchPlaceholder="Search recipients…"
        openLabel={(r) => text(r, "shipto")}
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

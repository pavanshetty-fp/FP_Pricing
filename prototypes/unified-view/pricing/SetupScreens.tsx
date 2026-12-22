import * as React from "react";
import { toast } from "sonner";
import { Building2, Copy, History, MoreHorizontal, Pencil, Power, Tag } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import type { ListColumn } from "../ListTable";
import type { ListFacet } from "../ListFilters";
import { RecordSheet, useDraftSaveState, DraftStatusChip } from "../RecordSheet";
import { ActivityCard, SheetRail, type TimelineEntry } from "../SheetCards";
import { StandardList } from "../StandardList";
import { TokenMultiSelect } from "../TokenMultiSelect";
import { changeSummary, plural, recordAction, type ChangeRecord, type Entity, type EntityMap, type SetupField } from "./changeLog";
import { HistorySheet, type HistoryItem } from "./HistorySheet";
import {
  createSetup,
  logSetup,
  metaOf,
  saveSetupChange,
  setSetupActive,
  updateSetup,
  useChangeLog,
  type SetupAudit,
  type SetupMeta,
} from "./changeLogStore";
import { fitColumns } from "./fitColumns";
import { HUBS } from "./pricingConfig";
import { LocationMap } from "../../customer-portal/LocationMap";

/*
  PRICING SETUP — RATE TYPE, MARKET (Yash, 2026-11-17). The dev
  site's setup pages, on the standard list and the record sheet:

  · Rate type — name, description, shown on Today's pricing, status.
  · Market — name, market address, hubs, status.

  Row ⋯: Edit, Duplicate, Deactivate / Activate. Add opens a create sheet
  (its footer creates it); an existing record's sheet autosaves (UV
  interactions §1). EVERY RECORD HAS ITS ACTIVITY — the sheet's right column:
  its price changes from the change log, and every other edit made on it.
*/

type Kind = "rateType" | "market";
const KIND: Record<Kind, { noun: string; many: string; title: string; icon: React.ReactNode }> = {
  rateType: { noun: "rate type", many: "rate types", title: "Rate type", icon: <Tag /> },
  market: { noun: "market", many: "markets", title: "Market", icon: <Building2 /> },
};

type K = "name" | "desc" | "todays" | "address" | "hubs" | "status" | "actions";

const COLUMNS: Record<Kind, ListColumn<K>[]> = {
  rateType: [
    { key: "name", label: "Rate type", width: 200, sortable: true },
    { key: "desc", label: "Description", width: 260, sortable: true },
    { key: "todays", label: "Today's pricing", width: 140, sortable: true },
    { key: "status", label: "Status", width: 120, sortable: true },
    { key: "actions", label: "", width: 44 },
  ],
  market: [
    { key: "name", label: "Market", width: 180, sortable: true },
    { key: "address", label: "Location", width: 260, sortable: true },
    { key: "hubs", label: "Hubs", width: 200, sortable: true },
    { key: "status", label: "Status", width: 120, sortable: true },
    { key: "actions", label: "", width: 44 },
  ],
};

const statusText = (m: SetupMeta) => (m.active ? "Active" : "Deactivated");
/* A MARKET WITHOUT A LOCATION IS NEVER PICKED by the nearest-market lookup
   (Yash, 2026-12-02) — the Location filter finds them. */
const locationSet = (m: SetupMeta) => (m.point ? "Set" : "Not set");
function cellText(e: Entity, m: SetupMeta, key: K): string {
  switch (key) {
    case "name":
      return e.name;
    case "desc":
      return e.desc || "—";
    case "todays":
      return m.showInTodays ? "Shown" : "Hidden";
    case "address":
      return m.address || "—";
    case "hubs":
      return m.hubs?.join(", ") || "—";
    case "status":
      return statusText(m);
    default:
      return "";
  }
}

export const RateTypeSetupScreen = () => <SetupScreen kind="rateType" />;
export const MarketSetupScreen = () => <SetupScreen kind="market" />;

function SetupScreen({ kind }: { kind: Kind }) {
  const log = useChangeLog();
  const k = KIND[kind];
  const rows = React.useMemo(() => log.entities.filter((e) => e.setting === kind), [log.entities, kind]);
  const [open, setOpen] = React.useState<{ id: string | null; from?: string } | null>(null);
  const [activity, setActivity] = React.useState<string | null>(null);
  const [deactivating, setDeactivating] = React.useState<Entity | null>(null);
  const meta = (e: Entity) => metaOf(e, log.meta);
  const columns = React.useMemo(
    () => fitColumns(COLUMNS[kind], rows.slice(0, 25), (e, key) => [cellText(e, metaOf(e, log.meta), key)], ["status"]),
    [rows, log.meta, kind]
  );
  const facetKeys: K[] = kind === "rateType" ? ["status", "todays"] : ["status", "address"];
  const facetOf = (e: Entity, key: K) => (key === "address" ? locationSet(meta(e)) : cellText(e, meta(e), key));
  const facets: ListFacet[] = facetKeys.map((key) => ({
    key,
    label: COLUMNS[kind].find((c) => c.key === key)!.label,
    options: [...new Set(rows.map((e) => facetOf(e, key)))].sort(),
  }));
  /* WHO USES A MARKET — what deactivating it reaches. */
  const shiptosOn = (id: string) => new Set(log.rows.filter((r) => r.configured && r.market === id).map((r) => r.shiptoId)).size;

  return (
    <>
      <StandardList<Entity, K>
        rows={rows}
        columns={columns}
        rowId={(e) => e.id}
        text={(e, key) => cellText(e, meta(e), key)}
        renderCell={(e, key) => {
          const m = meta(e);
          if (key === "status") return m.active ? <Pill kind="success">Active</Pill> : <Pill>Deactivated</Pill>;
          const t = cellText(e, m, key);
          return t === "—" ? <span className="text-muted-foreground">—</span> : t;
        }}
        rowMenu={(e) => {
          const m = meta(e);
          return (
            <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${e.name}`} onClick={(ev) => ev.stopPropagation()}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onSelect={() => setOpen({ id: e.id })}>
                      <Pencil />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setActivity(e.id)}>
                      <History />
                      History
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setOpen({ id: null, from: e.id })}>
                      <Copy />
                      Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant={m.active ? "destructive" : "default"}
                      onSelect={() => {
                        if (m.active) return setDeactivating(e);
                        setSetupActive(e.id, true);
                        toast.success(`${e.name} activated`);
                      }}
                    >
                      <Power />
                      {m.active ? "Deactivate" : "Activate"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
          );
        }}
        facets={facets}
        facetValues={(e, f) => [facetOf(e, f as K)]}
        storageKey={`pricing-setup-${kind}`}
        noun={k.many}
        nounOne={k.noun}
        searchPlaceholder={`Search ${k.many}…`}
        ctaLabel={`Add ${k.noun}`}
        onCreate={() => setOpen({ id: null })}
        onOpen={(e) => setOpen({ id: e.id })}
        openLabel={(e) => `Open ${e.name}`}
        emptyIcon={k.icon}
      />
      {open && (
        <SetupSheet
          key={`${open.id ?? "new"}:${open.from ?? ""}`}
          kind={kind}
          id={open.id}
          from={open.from}
          onClose={() => setOpen(null)}
          onActivity={(id) => {
            setOpen(null);
            setActivity(id);
          }}
        />
      )}
      {activity && <SetupActivitySheet kind={kind} id={activity} onClose={() => setActivity(null)} />}
      <DeactivateDialog
        kind={kind}
        name={deactivating?.name ?? ""}
        shiptos={kind === "market" && deactivating ? shiptosOn(deactivating.id) : 0}
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        onConfirm={() => {
          if (!deactivating) return;
          setSetupActive(deactivating.id, false);
          toast.success(`${deactivating.name} deactivated`);
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------- the sheet -- */

interface Draft {
  name: string;
  desc: string;
  value: string;
  meta: SetupMeta;
}

const blankMeta = (kind: Kind): SetupMeta =>
  kind === "rateType"
    ? { active: true, showInTodays: true }
    : { active: true, address: "", point: null, hubs: [] };

const list = (xs: string[] | undefined) => (xs?.length ? xs.join(", ") : "none");

/** What an open sheet changed, as the record's activity says it. */
function diffOf(a: Draft, b: Draft): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push(`Name: ${a.name} → ${b.name}`);
  if (a.desc !== b.desc) out.push("Description changed");
  const m0 = a.meta;
  const m1 = b.meta;
  if (m0.active !== m1.active) out.push(m1.active ? "Activated" : "Deactivated");
  if (m0.showInTodays !== m1.showInTodays) out.push(`Today's pricing: ${m1.showInTodays ? "shown" : "hidden"}`);
  if ((m0.address ?? "") !== (m1.address ?? "") || JSON.stringify(m0.point ?? null) !== JSON.stringify(m1.point ?? null))
    out.push(`Location: ${m1.address || (m1.point ? `${m1.point.lat}, ${m1.point.lng}` : "none")}`);
  if (list(m0.hubs) !== list(m1.hubs)) out.push(`Hubs: ${list(m1.hubs)}`);
  return out;
}

/** The record's own fields that moved, old → new, for the Activity feed. */
function fieldsOf(a: Draft, b: Draft): { field: SetupField; from: string; to: string }[] {
  const out: { field: SetupField; from: string; to: string }[] = [];
  if (a.name.trim() !== b.name.trim()) out.push({ field: "name", from: a.name.trim(), to: b.name.trim() });
  if (a.desc !== b.desc) out.push({ field: "desc", from: a.desc, to: b.desc });
  if ((a.meta.address ?? "") !== (b.meta.address ?? "") || JSON.stringify(a.meta.point ?? null) !== JSON.stringify(b.meta.point ?? null))
    out.push({ field: "address", from: placeText(a.meta), to: placeText(b.meta) });
  if (list(a.meta.hubs) !== list(b.meta.hubs)) out.push({ field: "hubs", from: list(a.meta.hubs), to: list(b.meta.hubs) });
  if (!!a.meta.showInTodays !== !!b.meta.showInTodays)
    out.push({ field: "todays", from: a.meta.showInTodays ? "Shown" : "Hidden", to: b.meta.showInTodays ? "Shown" : "Hidden" });
  if (a.meta.active !== b.meta.active) out.push({ field: "active", from: a.meta.active ? "Active" : "Inactive", to: b.meta.active ? "Active" : "Inactive" });
  return out;
}

const ISO = (t: number) => new Date(t).toISOString();
const placeText = (m: SetupMeta) => m.address || (m.point ? `${m.point.lat}, ${m.point.lng}` : "");

function SetupSheet({
  kind,
  id,
  from,
  onClose,
  onActivity,
}: {
  kind: Kind;
  id: string | null;
  from?: string;
  onClose: () => void;
  onActivity: (id: string) => void;
}) {
  const log = useChangeLog();
  const k = KIND[kind];
  const creating = id === null;
  /* WHAT THE SHEET OPENED ON — read once; its own saves must not rebuild it. */
  const [start] = React.useState<Draft>(() => {
    const src = log.entities.find((e) => e.id === (id ?? from));
    if (!src) return { name: "", desc: "", value: "", meta: blankMeta(kind) };
    return {
      name: id ? src.name : `${src.name} (copy)`,
      desc: src.desc ?? "",
      value: src.value !== undefined ? String(src.value) : "",
      meta: { ...blankMeta(kind), ...metaOf(src, log.meta) },
    };
  });
  const [d, setD] = React.useState<Draft>(start);
  const setMeta = (patch: Partial<SetupMeta>) => setD((x) => ({ ...x, meta: { ...x.meta, ...patch } }));
  const saveState = useDraftSaveState(d);
  const session = React.useRef(`sheet-${Date.now()}`);
  const changeId = React.useRef<string | null>(null);

  /* AUTOSAVE — an existing record, 600ms after an edit settles. */
  React.useEffect(() => {
    if (creating) return;
    const t = window.setTimeout(() => {
      if (!d.name.trim()) return;
      updateSetup(id!, { name: d.name.trim(), desc: d.desc, meta: d.meta });
      logSetup(id!, session.current, diffOf(start, d), {
        before: { name: start.name, desc: start.desc, value: start.value === "" ? undefined : Number(start.value), meta: start.meta },
        action: "Updated",
      });
      /* EVERY EDIT IS A CHANGE IN THE ACTIVITY FEED (Yash, 2026-11-18) —
         each field, reaching the ship-tos that use this record. */
      changeId.current = saveSetupChange({
        changeId: changeId.current,
        id: id!,
        fields: fieldsOf(start, d),
      });
    }, 600);
    return () => window.clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const missing = [
    !d.name.trim() && { key: "name", label: "Enter a name", target: "setup-details" },
  ].filter(Boolean) as { key: string; label: string; target: string }[];

  const create = () => {
    if (missing.length) return;
    createSetup(kind, d.name.trim(), d.desc.trim() || undefined, undefined, d.meta);
    toast.success(`${d.name.trim()} created`);
    onClose();
  };

  /* ITS ACTIVITY — price changes from the change log, and every other edit. */
  const entries: TimelineEntry[] = creating
    ? []
    : activityOf(id!, log.changes, log.audit[id!], log.entityMap)
        .map((x) => ({ at: ISO(x.at), by: x.by, changes: [x.change] }))
        .reverse();
  const [confirmOff, setConfirmOff] = React.useState(false);

  const body = (
    <div className="flex min-w-0 flex-col gap-10">
      <SheetSection title="Details" id="setup-details">
        <SheetField label="Name" required>
          <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder={`Enter ${k.noun} name`} />
        </SheetField>
        {kind !== "market" && (
          <SheetField label="Description">
            <Textarea value={d.desc} onChange={(e) => setD((x) => ({ ...x, desc: e.target.value }))} placeholder="Enter description" rows={3} />
          </SheetField>
        )}
        {kind === "market" && (
          <>
            {/* THE MARKET'S LOCATION (Yash, 2026-12-02) — found on the map by
                search or a press, then confirmed; the nearest-market lookup
                measures from this pin. The ship-to sheet's map, reused. */}
            <SheetField label="Location">
              <div className="flex flex-col gap-2">
                <LocationMap
                  className="h-72"
                  address={d.meta.address ?? ""}
                  location={d.meta.point ?? null}
                  geofence={null}
                  assets={[]}
                  onAssetMove={() => {}}
                  onConfirm={(p) =>
                    setMeta({
                      point: { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) },
                      address: [p.street, p.city, p.state].filter(Boolean).join(", ") || d.meta.address || "",
                    })
                  }
                />
              </div>
            </SheetField>
            <SheetField label="Hubs">
              <TokenMultiSelect options={HUBS} value={d.meta.hubs ?? []} onChange={(hubs) => setMeta({ hubs })} addLabel="Add hubs" searchPlaceholder="Search hubs…" />
            </SheetField>
          </>
        )}
        {kind === "rateType" && (
          <SwitchRow label="Show in today's pricing" checked={!!d.meta.showInTodays} onChange={(v) => setMeta({ showInTodays: v })} />
        )}
        <SwitchRow label="Active" checked={d.meta.active} onChange={(v) => (!v && !creating ? setConfirmOff(true) : setMeta({ active: v }))} />
      </SheetSection>
    </div>
  );

  return (
    <RecordSheet
      open
      onOpenChange={(v) => !v && onClose()}
      mode={creating ? "create" : "edit"}
      size={creating ? "form" : "data"}
      createTitle={`Add ${k.noun}`}
      editTitle={d.name || k.title}
      createAction={`Create ${k.noun}`}
      editAction=""
      showCancel={false}
      noFooter={!creating}
      pending={creating ? missing : undefined}
      headerAside={
        creating ? undefined : (
          <span className="flex items-center gap-1.5">
            {d.meta.active ? <Pill kind="success">Active</Pill> : <Pill>Deactivated</Pill>}
            <DraftStatusChip tone="neutral" label="Draft" saveState={saveState} showStatus={false} />
          </span>
        )
      }
      headerSubtitle={<span className="text-sm text-muted-foreground">{creating ? "Pricing setup" : k.title}</span>}
      onSubmit={create}
    >
      {creating ? (
        body
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_var(--fp-rail-w,340px)]">
          {body}
          <SheetRail>
            <ActivityCard
              title="History"
              entries={entries}
              action={
                <Button variant="ghost" size="xs" onClick={() => onActivity(id!)}>
                  View all
                </Button>
              }
            />
          </SheetRail>
        </div>
      )}
      <DeactivateDialog
        kind={kind}
        name={d.name}
        shiptos={kind === "market" && id ? new Set(log.rows.filter((r) => r.configured && r.market === id).map((r) => r.shiptoId)).size : 0}
        open={confirmOff} onClose={() => setConfirmOff(false)} onConfirm={() => setMeta({ active: false })} />
    </RecordSheet>
  );
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

/* --------------------------------------------------------- the activity -- */

interface ActivityItem {
  key: string;
  at: number;
  by: string;
  change: string;
  action: string;
  changeId?: string;
}

/** A record's whole activity, newest first: its price changes from the change
 *  log (created, rate changed) and every other edit on it. */
/** The four action words (Yash, 2026-11-17); Activated is Deactivated's pair. */
const AUDIT_ACTION: Record<string, string> = { Created: "Added", Edited: "Updated", "Rolled back": "Updated" };

function activityOf(id: string, changes: ChangeRecord[], audit: SetupAudit[] | undefined, ents: EntityMap): ActivityItem[] {
  return [
    ...changes
      .filter((c) => c.status !== "canceled" && c.edits.some((e) => e.entityIds.includes(id) && (e.operation === "create" || e.operation === "edit")))
      .map((c) => {
        const created = c.edits.some((e) => e.operation === "create");
        return { key: c.id, at: c.effectiveAt, by: c.by, change: created ? "Created" : changeSummary(c, ents), action: created ? "Added" : recordAction(c), changeId: c.id };
      }),
    ...(audit ?? []).map((a) => ({ key: a.session, at: a.at, by: a.by, change: a.changes.join(" · "), action: AUDIT_ACTION[a.action] ?? a.action })),
  ].sort((a, b) => b.at - a.at);
}


/** DEACTIVATE ASKS FIRST — a rate type or market in use stops being
 *  offered for new pricing. Activate does not ask. */
function DeactivateDialog({
  kind,
  name,
  shiptos = 0,
  open,
  onClose,
  onConfirm,
}: {
  kind: Kind;
  name: string;
  /** A market: the ship-tos priced on it — the consequence, said before (Yash, 2026-12-02). */
  shiptos?: number;
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Deactivate {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {shiptos > 0
              ? `${plural(shiptos, "ship-to")} use ${name}. They keep it until their market is changed, and Ship-to configuration flags them. It can no longer be picked for new pricing or by the nearest-market lookup.`
              : `It can no longer be picked for new pricing. Prices that use it keep it until they are changed. You can activate the ${KIND[kind].noun} again at any time.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep active</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            Deactivate
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * THE FULL HISTORY — every change on the record as a timeline (Yash,
 * 2026-11-27, the dev site's artifact history), with search, Filters and
 * dates. Read-only, so no footer (rule 28).
 */
function SetupActivitySheet({ kind, id, onClose }: { kind: Kind; id: string; onClose: () => void }) {
  const log = useChangeLog();
  const e = log.entities.find((x) => x.id === id);
  const items: HistoryItem[] = activityOf(id, log.changes, log.audit[id], log.entityMap).map((x) => {
    const n = x.changeId ? log.changes.find((c) => c.id === x.changeId)?.lines.length ?? 0 : 0;
    return { key: x.key, at: x.at, action: x.action, change: x.change, text: x.change, by: x.by, note: n ? plural(n, "record") : undefined, changeId: x.changeId };
  });
  return <HistorySheet title={`${e?.name ?? ""} history`} subtitle={KIND[kind].title} items={items} onClose={onClose} historyKey={`pricing-setup-activity-${kind}`} />;
}

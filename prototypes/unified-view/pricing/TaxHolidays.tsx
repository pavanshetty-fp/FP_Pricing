import * as React from "react";
import { toast } from "sonner";
import { CalendarIcon, ChevronDown, ChevronRight, CircleStop, Eye, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pill, type PillKind } from "@/components/ui/pill";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DATE_LABEL_FMT, DatePanel, DatePopover } from "@/components/ui/date-picker";
import { PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { TableRequiredLabel, TableRowRemove } from "@/components/form-layout/table-cells";
import { HangingAdd } from "../HangingAdd";
import { HangingPick, addPicked } from "./HangingPick";
import { SelectionTabsMultiSelect } from "./SelectionTabsMultiSelect";
import { NOW } from "./changeLog";
import { ALL_STATES, COUNTIES, STATE_CODES, STATE_NAME, type Tax } from "./taxes";
import {
  NOT_CHARGED,
  OPEN_END,
  STATUS_LABEL,
  addHoliday,
  fmtEnd,
  fmtShortEnd,
  isOpenEnd,
  rateUnit,
  reliefText,
  type ReliefMode,
  conflictOf,
  deleteHoliday,
  endHoliday,
  fmtShortWhen,
  fmtWhen,
  holidaysOf,
  rowText,
  statusOf,
  updateHoliday,
  useHolidays,
  type HolidayRow,
  type HolidayStatus,
  type TaxHoliday,
} from "./holidays";

/*
  TAX HOLIDAYS ON THE TAX SHEET (PRD: Tax Holidays, Phase 1 — Yash,
  2026-12-15). After Rate calculation, above Exempt customers: broad (the
  jurisdiction) before narrow (a customer). Active first, then scheduled
  (soonest first); ended ones fold behind "Show past holidays".
  Added and edited in a dialog — its save is held by the checks (dates,
  overlap), which a sheet's autosave cannot hold.
*/

const TH = "px-3 py-2.5 text-left text-sm font-medium";
const TR = "group/row border-b border-border last:border-b-0";
const ALL_ST = "All states";
const ALL_K = "All counties";
const STATUS_KIND: Record<HolidayStatus, PillKind> = { active: "caution", scheduled: "info", ended: "neutral" };
const stateName = (c: string) => (c === ALL_STATES ? ALL_ST : (STATE_NAME[c] ?? c));
const stateCodeOf = (n: string) => (n === ALL_ST ? ALL_STATES : (STATE_CODES.find((c) => STATE_NAME[c] === n) ?? ""));

/* ---------------------------------------------------------------- section -- */

export function TaxHolidaysSection({ tax }: { tax: Tax }) {
  const hs = useHolidays();
  const [past, setPast] = React.useState(false);
  const [editing, setEditing] = React.useState<TaxHoliday | "new" | null>(null);
  const [del, setDel] = React.useState<TaxHoliday | null>(null);
  const mine = holidaysOf(hs, tax.id);
  const rank = (h: TaxHoliday) => (statusOf(h) === "active" ? 0 : statusOf(h) === "scheduled" ? 1 : 2);
  const current = mine.filter((h) => statusOf(h) !== "ended").sort((a, b) => rank(a) - rank(b) || a.start - b.start);
  const ended = mine.filter((h) => statusOf(h) === "ended").sort((a, b) => b.end - a.end);
  const noJur = !tax.jurisdiction.some((j) => j.state);

  const row = (h: TaxHoliday) => {
    const st = statusOf(h);
    return (
      <tr key={h.id} className={TR}>
        <td className="px-3 py-2.5 align-top">
          <button type="button" className="truncate text-left text-sm text-foreground underline-offset-4 hover:underline" onClick={() => setEditing(h)}>
            {h.name}
          </button>
          {h.reason && <span className="block truncate text-xs text-muted-foreground">{h.reason}</span>}
        </td>
        <td className="px-3 py-2.5 align-top">
          <JurisdictionLines rows={h.rows} />
        </td>
        <td className="px-3 py-2.5 align-top text-sm">{reliefText(h.relief, tax)}</td>
        <td className="px-3 py-2.5 align-top text-sm tabular-nums">
          <span className="block">{fmtWhen(h.start)} →</span>
          <span className="block">{fmtEnd(h.end)}</span>
        </td>
        <td className="px-3 py-2.5 align-top">
          <Pill kind={STATUS_KIND[st]}>{STATUS_LABEL[st]}</Pill>
        </td>
        <td className="px-1 py-1.5 align-top">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${h.name}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={() => setEditing(h)}>
                {st === "ended" ? <Eye /> : <Pencil />}
                {st === "ended" ? "View" : "Edit"}
              </DropdownMenuItem>
              {st === "active" && (
                <DropdownMenuItem
                  onSelect={() => {
                    endHoliday(h.id, tax.name);
                    toast.success(`${h.name} ended`);
                  }}
                >
                  <CircleStop />
                  End now
                </DropdownMenuItem>
              )}
              {st === "scheduled" && (
                <DropdownMenuItem variant="destructive" onSelect={() => setDel(h)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </td>
      </tr>
    );
  };

  return (
    <SheetSection
      title="Tax holidays"
      id="tax-holidays"
      flush
      hanging={<HangingAdd label="Add tax holiday" disabled={noJur} onClick={() => setEditing("new")} />}
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[22%]" />
          <col className="w-[20%]" />
          <col className="w-[16%]" />
          <col />
          <col className="w-[124px]" />
          <col className="w-[44px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Name</th>
            <th className={TH}>Jurisdiction</th>
            <th className={TH}>Relief</th>
            <th className={TH}>Period</th>
            <th className={TH}>Status</th>
            <th aria-hidden />
          </tr>
        </thead>
        <tbody>
          {current.length === 0 && (
            <tr className={cn(TR, "h-11")}>
              <td colSpan={6} className="px-3 text-sm text-muted-foreground">
                No tax holidays scheduled.
              </td>
            </tr>
          )}
          {current.map(row)}
          {ended.length > 0 && (
            <tr className={cn(TR, "h-11")}>
              <td colSpan={6} className="px-1">
                <Button variant="ghost" size="sm" onClick={() => setPast((v) => !v)} aria-expanded={past}>
                  {past ? <ChevronDown /> : <ChevronRight />}
                  {past ? "Hide past holidays" : `Show past holidays (${ended.length})`}
                </Button>
              </td>
            </tr>
          )}
          {past && ended.map(row)}
        </tbody>
      </table>
      {editing && <HolidayDialog tax={tax} holiday={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!del} onOpenChange={(v) => !v && setDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {del?.name}?</AlertDialogTitle>
            <AlertDialogDescription>It is taken off {tax.name}. The History keeps it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep holiday</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!del) return;
                deleteHoliday(del.id, tax.name);
                toast.success(`${del.name} deleted`);
                setDel(null);
              }}
            >
              Delete holiday
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SheetSection>
  );
}

/** One line per state; past two, "+N more states" with the rest on hover. */
export function JurisdictionLines({ rows }: { rows: HolidayRow[] }) {
  const shown = rows.slice(0, 2);
  const rest = rows.slice(2);
  return (
    <span className="flex min-w-0 flex-col text-sm">
      {shown.map((r) => (
        <span key={r.state} className="truncate" title={rowText(r)}>
          {rowText(r)}
        </span>
      ))}
      {rest.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="w-fit cursor-default text-xs text-muted-foreground underline decoration-dotted underline-offset-4">
              {`+${rest.length} more ${rest.length === 1 ? "state" : "states"}`}
            </span>
          </TooltipTrigger>
          <TooltipContent className="flex flex-col">
            {rest.map((r) => (
              <span key={r.state}>{rowText(r)}</span>
            ))}
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

/* ----------------------------------------------------------------- dialog -- */

/** A draft row — a picked state starts on All counties ([]); null = none
 *  ticked (not done). */
interface DraftRow {
  state: string;
  counties: string[] | null;
}
const TIMES = [...Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`), "23:59"];
const timeLabel = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const timeOf = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const dayOf = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d;
};
const join = (day: Date | null, time: string) => {
  if (!day) return null;
  const d = new Date(day);
  const [h, m] = time.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

/** WHAT THE TAX ALLOWS (PRD §5.2.1) — the holiday's jurisdiction is always
 *  inside the tax's. */
function allowedOf(tax: Tax) {
  const jur = tax.jurisdiction.filter((j) => j.state);
  const everywhere = !jur.length || jur.some((j) => j.state === ALL_STATES);
  const states = everywhere ? STATE_CODES : jur.map((j) => j.state);
  const countiesOf = (st: string) => {
    if (st === ALL_STATES) return [];
    const j = jur.find((x) => x.state === st);
    return j && j.counties.length ? j.counties : (COUNTIES[st] ?? []);
  };
  /* ONE STATE, ONE COUNTY — nothing to pick. ONE STATE — the state is fixed. */
  const fixed = !everywhere && jur.length === 1 ? jur[0] : null;
  return { everywhere, states, countiesOf, fixed, fixedCounty: fixed && fixed.counties.length === 1 ? fixed.counties[0] : null };
}

function HolidayDialog({ tax, holiday, onClose }: { tax: Tax; holiday: TaxHoliday | null; onClose: () => void }) {
  const hs = useHolidays();
  const allow = allowedOf(tax);
  const status: HolidayStatus | "new" = holiday ? statusOf(holiday) : "new";
  /* BY STATUS (PRD §5.3) — scheduled: everything; active: the end only;
     ended: view only. */
  const all = status === "new" || status === "scheduled";
  const endOnly = status === "active";
  const view = status === "ended";

  const firstRows = (): DraftRow[] => {
    if (holiday) return holiday.rows.map((r) => ({ state: r.state, counties: r.counties }));
    if (allow.fixed) return [{ state: allow.fixed.state, counties: allow.fixedCounty ? [allow.fixedCounty] : [] }];
    return [{ state: "", counties: null }];
  };
  const [name, setName] = React.useState(holiday?.name ?? "");
  const [reason, setReason] = React.useState(holiday?.reason ?? "");
  const [rows, setRows] = React.useState<DraftRow[]>(firstRows);
  const [startDay, setStartDay] = React.useState<Date | null>(holiday ? dayOf(holiday.start) : null);
  const [startTime, setStartTime] = React.useState(holiday ? timeOf(holiday.start) : "00:00");
  const [endDay, setEndDay] = React.useState<Date | null>(holiday && !isOpenEnd(holiday.end) ? dayOf(holiday.end) : null);
  const [endTime, setEndTime] = React.useState(holiday && !isOpenEnd(holiday.end) ? timeOf(holiday.end) : "23:59");
  /* NO END DATE (Yash, 2026-12-21) — the end is optional: left empty, the
     holiday runs until it is ended. */
  const noEnd = !endDay;
  /* RELIEF (Yash, 2026-12-21) — not charged, a percent off, or a new rate. */
  const [mode, setMode] = React.useState<ReliefMode>(holiday?.relief.mode ?? "suspend");
  const [amount, setAmount] = React.useState(holiday && holiday.relief.mode !== "suspend" ? String(holiday.relief.value) : "");
  const [askPast, setAskPast] = React.useState(false);

  const start = join(startDay, startTime);
  const end = noEnd ? OPEN_END : join(endDay, endTime);
  const value = Number(amount);
  const unit = rateUnit(tax);
  const relief = mode === "suspend" ? NOT_CHARGED : { mode, value };
  const done: HolidayRow[] = rows.filter((r) => r.state && r.counties).map((r) => ({ state: r.state, counties: r.counties! }));
  const clash = start !== null && end !== null && end > start ? conflictOf(hs.list, { id: holiday?.id ?? "", taxId: tax.id, rows: done, start, end }) : null;
  const clashRow = clash ? rows.findIndex((r) => r.state === done[clash.row]?.state) : -1;
  const missing = [
    !name.trim() && "Enter a name",
    rows.some((r) => !r.state) && "Choose a state",
    rows.some((r) => r.state && !r.counties) && "Choose counties",
    mode === "percent" && !(amount && value > 0 && value < 100) && "Enter a percent off between 0 and 100",
    mode === "rate" && !(amount && value >= 0 && value < tax.rate) && (tax.rate > 0 ? `Enter a rate below the tax's ${unit === "%" ? `${tax.rate}%` : `$${tax.rate}`}` : "Set the tax's rate first"),
    !start && "Choose a start date",
    start !== null && end !== null && end <= start && "End after the start",
    clash && `Overlaps ${clash.other.name}`,
  ].filter(Boolean) as string[];
  const ok = !missing.length;

  const nationwide = rows.some((r) => r.state === ALL_STATES);
  const used = rows.map((r) => r.state).filter(Boolean);
  const left = allow.states.filter((s) => !used.includes(s));
  const canAdd = all && !allow.fixed && !nationwide && left.length > 0;

  const commit = () => {
    if (!ok || start === null || end === null) return;
    const body = { taxId: tax.id, name: name.trim(), reason: reason.trim(), relief, rows: done, start, end };
    if (holiday) {
      updateHoliday({ ...holiday, ...body }, tax.name);
      toast.success(`${body.name} updated`);
    } else {
      addHoliday(body, tax.name);
      toast.success(`${body.name} added`);
    }
    onClose();
  };
  /* Q2 — A PAST START asks first: delivered orders in the period are repriced. */
  const save = () => {
    if (!ok || start === null) return;
    if (start < NOW && (!holiday || holiday.start !== start)) setAskPast(true);
    else commit();
  };

  const setRow = (i: number, p: Partial<DraftRow>) => setRows((xs) => xs.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const title = holiday ? (view ? holiday.name : `Edit ${holiday.name}`) : "Add tax holiday";

  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {/* ROOM FOR THE FOCUS RING — the scroll box clips what sits on its edge. */}
          <div className="-mx-1 flex max-h-[70vh] flex-col gap-4 overflow-y-auto px-1 py-1">
            <div className="grid grid-cols-2 gap-4">
              <SheetField label="Name" required>
                <Input value={name} maxLength={80} disabled={!all} onChange={(e) => setName(e.target.value)} placeholder="Enter name" autoFocus={!holiday} />
              </SheetField>
              <SheetField label="Reason / reference">
                <Input value={reason} disabled={!all} onChange={(e) => setReason(e.target.value)} placeholder="Enter reason or reference" />
              </SheetField>
            </div>

            <div className="flex flex-col gap-3">
              <SheetField label="Relief" required>
                <RadioGroup value={mode} disabled={!all} onValueChange={(v) => setMode(v as ReliefMode)} className="flex flex-wrap gap-6">
                  {(
                    [
                      ["suspend", "Not charged"],
                      ["percent", "Percent off"],
                      ["rate", "New rate"],
                    ] as const
                  ).map(([v, text]) => (
                    <div key={v} className="flex items-center gap-2">
                      <RadioGroupItem value={v} id={`relief-${v}`} />
                      <Label htmlFor={`relief-${v}`} className="font-normal">
                        {text}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </SheetField>
              {mode !== "suspend" && (
                <div className="grid grid-cols-2 gap-4">
                  <SheetField label={mode === "percent" ? "Percent off" : "New rate"} required>
                    <InputGroup>
                      <InputGroupInput
                        inputMode="decimal"
                        value={amount}
                        disabled={!all}
                        placeholder={mode === "percent" ? "0" : "0.00"}
                        aria-label={mode === "percent" ? "Percent off" : "New rate"}
                        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>{mode === "percent" ? "%" : unit}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </SheetField>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">
                Jurisdiction <span className="text-destructive">*</span>
              </span>
              {/* T2 — the dialog's table is its own unit; nothing else draws an edge (7-variants §3). */}
              <div data-table-variant="T2" className="overflow-hidden rounded-md border border-border">
                <table className="w-full table-fixed border-collapse">
                  <colgroup>
                    <col className="w-[38%]" />
                    <col />
                    <col className="w-[52px]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-border bg-fp-table-header">
                      <th className={TH}>
                        <TableRequiredLabel required>State</TableRequiredLabel>
                      </th>
                      <th className={TH}>
                        <TableRequiredLabel required>Counties</TableRequiredLabel>
                      </th>
                      <th aria-hidden />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const taken = rows.map((x) => x.state).filter((s, k) => s && k !== i);
                      const opts = [...(allow.everywhere && rows.length === 1 ? [ALL_ST] : []), ...allow.states.filter((s) => !taken.includes(s)).map((s) => STATE_NAME[s] ?? s)];
                      const counties = allow.countiesOf(r.state);
                      const lockedState = !all || !!allow.fixed;
                      const lockedCounties = !all || !r.state || r.state === ALL_STATES || !!allow.fixedCounty;
                      return (
                        <React.Fragment key={i}>
                          <tr className={cn("h-11 border-b border-border last:border-b-0", i === clashRow && "bg-destructive/5")}>
                            <td className="relative p-0">
                              {lockedState ? (
                                <span className="block truncate px-3 text-sm">{r.state ? stateName(r.state) : "—"}</span>
                              ) : (
                                /* SEVERAL STATES MAKE ROWS (Yash, 2026-12-15) — the checkbox
                                   list; the first fills this row, each other its own. A state
                                   another row holds is not offered. */
                                <SelectionTabsMultiSelect
                                  values={r.state ? [stateName(r.state)] : []}
                                  options={opts.filter((o) => o !== ALL_ST)}
                                  allOption={opts.includes(ALL_ST) ? ALL_ST : undefined}
                                  placeholder="Select state"
                                  unitLabel="state"
                                  aria-label={`State, row ${i + 1}`}
                                  onChange={(v) => {
                                    const codes = v.map(stateCodeOf).filter((c) => c && !taken.includes(c));
                                    if (codes.includes(ALL_STATES)) return setRows([{ state: ALL_STATES, counties: [] }]);
                                    if (!codes.length) return setRow(i, { state: "", counties: null });
                                    setRows((xs) => [
                                      ...xs.map((x, k) => (k === i ? { state: codes[0], counties: x.state === codes[0] ? x.counties : [] } : x)),
                                      ...codes.slice(1).map((state) => ({ state, counties: [] })),
                                    ]);
                                  }}
                                />
                              )}
                            </td>
                            <td className="relative p-0">
                              {lockedCounties ? (
                                <span className="block truncate px-3 text-sm">
                                  {!r.state ? <span className="text-muted-foreground">Select a state first</span> : r.counties?.length ? r.counties.join(", ") : ALL_K}
                                </span>
                              ) : (
                                <SelectionTabsMultiSelect
                                  values={r.counties === null ? [] : r.counties.length ? r.counties : [ALL_K]}
                                  options={counties}
                                  allOption={ALL_K}
                                  placeholder="Select counties"
                                  unitLabel="county"
                                  aria-label={`Counties, row ${i + 1}`}
                                  onChange={(v) => setRow(i, { counties: v.includes(ALL_K) ? [] : v.length ? v : null })}
                                />
                              )}
                            </td>
                            <td className="relative p-0 text-center">
                              {all && rows.length > 1 && (
                                <TableRowRemove aria-label={`Remove ${r.state ? stateName(r.state) : `row ${i + 1}`}`} onRemove={() => setRows((xs) => xs.filter((_, k) => k !== i))} />
                              )}
                            </td>
                          </tr>
                          {i === clashRow && clash && (
                            <tr className="border-b border-border last:border-b-0">
                              <td colSpan={3} className="px-3 py-1.5 text-xs text-destructive">
                                {`Overlaps ${clash.other.name} · ${fmtShortWhen(clash.other.start)} → ${fmtShortEnd(clash.other.end)}`}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {canAdd && (
                <HangingPick
                  label="Add state"
                  unitLabel="state"
                  options={allow.states.map((s) => STATE_NAME[s] ?? s)}
                  taken={rows.filter((x) => x.state).map((x) => stateName(x.state))}
                  onPick={(names) => setRows((xs) => addPicked(xs, (x) => !x.state, names.map((n) => ({ state: stateCodeOf(n), counties: [] }))))}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <SheetField label="Start date" required>
                <SimpleDate value={startDay} disabled={!all} onChange={setStartDay} label="Start date" />
              </SheetField>
              <SheetField label="Start time" required>
                <TimeSelect value={startTime} disabled={!all} onChange={setStartTime} label="Start time" />
              </SheetField>
              <SheetField label="End date">
                <SimpleDate
                  value={endDay}
                  disabled={view || (!all && !endOnly)}
                  onChange={setEndDay}
                  dayDisabled={startDay ? { before: startDay } : undefined}
                  placeholder="No end date"
                  clearable
                  label="End date"
                />
              </SheetField>
              <SheetField label="End time">
                <TimeSelect value={endTime} disabled={noEnd || view || (!all && !endOnly)} onChange={setEndTime} label="End time" />
              </SheetField>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {view ? "Close" : "Cancel"}
            </Button>
            {!view && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={ok ? -1 : 0} className="inline-flex">
                    <Button disabled={!ok} className={cn(!ok && "pointer-events-none")} onClick={save}>
                      {holiday ? "Save changes" : "Add tax holiday"}
                    </Button>
                  </span>
                </TooltipTrigger>
                {!ok && <TooltipContent>{`${missing[0]}.`}</TooltipContent>}
              </Tooltip>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={askPast} onOpenChange={setAskPast}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start in the past?</AlertDialogTitle>
            <AlertDialogDescription>Orders already delivered in this period that are not yet frozen will be repriced.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAskPast(false);
                commit();
              }}
            >
              {holiday ? "Save and reprice" : "Add and reprice"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** TIME — the half hours, or a time of your own typed in (Yash,
 *  2026-12-15): "4:10 PM", "16:10" or "4 pm" all read. */
function parseTime(q: string): string | null {
  const m = q.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.[0];
  if (min > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
function TimeSelect({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  const own = TIMES.includes(value) ? [] : [value];
  const options = [...TIMES, ...own].sort().map((v) => ({ value: v, label: timeLabel(v) }));
  return (
    <Combobox
      value={value}
      options={options}
      disabled={disabled}
      aria-label={label}
      searchPlaceholder="Type a time, e.g. 4:10 PM"
      allowCreate
      createLabel={(q) => (parseTime(q) ? `Use ${timeLabel(parseTime(q)!)}` : `Use “${q}”`)}
      onCreate={(q) => {
        const t = parseTime(q);
        if (t) onChange(t);
        else toast.error("Enter a time like 4:10 PM");
      }}
      onValueChange={(v) => {
        const t = TIMES.includes(v) || own.includes(v) ? v : parseTime(v);
        if (t) onChange(t);
      }}
      className="w-full"
      placeholder="Select time"
    />
  );
}

/** DATE — the simple calendar (Yash, 2026-12-21): a day picks it and closes.
 *  `clearable` puts a ✕ on a set date to empty it again (the end date:
 *  empty = no end date). */
function SimpleDate({
  value,
  onChange,
  disabled,
  dayDisabled,
  placeholder = "Select date",
  clearable,
  label,
}: {
  value: Date | null;
  onChange: (d: Date | null) => void;
  disabled?: boolean;
  dayDisabled?: React.ComponentProps<typeof DatePanel>["disabled"];
  placeholder?: string;
  clearable?: boolean;
  label: string;
}) {
  return (
    <div className="relative">
      <DatePopover>
        <PopoverTrigger asChild disabled={disabled}>
          <Button
            variant="outline"
            disabled={disabled}
            aria-label={label}
            className={cn("w-full justify-start font-normal", !value && "text-muted-foreground", clearable && value && "pr-9")}
          >
            <CalendarIcon />
            {value ? DATE_LABEL_FMT.format(value) : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <DatePanel calendarOnly selected={value ?? undefined} disabled={dayDisabled} onSelect={(d) => onChange(d ?? null)} />
        </PopoverContent>
      </DatePopover>
      {clearable && value && !disabled && (
        <Button variant="ghost" size="icon-sm" className="absolute top-1/2 right-1 -translate-y-1/2" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange(null)}>
          <X />
        </Button>
      )}
    </div>
  );
}

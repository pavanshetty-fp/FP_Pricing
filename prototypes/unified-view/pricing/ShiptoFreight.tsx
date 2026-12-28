import * as React from "react";
import { toast } from "sonner";
import { CheckCircle2, ChevronRight, ExternalLink, MinusCircle, MoreHorizontal, Undo2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SheetSection } from "@/components/side-sheet/parts";
import { Pill } from "@/components/ui/pill";
import { HangingAdd } from "../HangingAdd";
import { cn } from "@/lib/utils";
import { RatesCount } from "./FreightRates";
import { categoryOf, shiptoOf } from "./seed";
import { ShiptoCount } from "./customerShiptoParts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { contractOn, excludedFor, isNoFreight, lanesOn, laneSpan, matchForProduct, matchesFor, rateSpan, ratesText, removeFromContract, removedContracts, setFreightOnShiptos, sourceText, useFreight, type Freight, type Level, type Place } from "./freight";
import { openFreight } from "./pricingNav";
import { inTenant, useTenant } from "./tenant";

/*
  SHIP-TO › FREIGHT (Yash, 2026-12-07) — dev's Freight column on ship-to
  pricing, with the assignment ticket's pins: the freight an order here gets
  first, the count opening every one that reaches it. A standard freight is
  excluded here or included again — its Apply to never changes; one outside
  its Apply to is added (pinned) and can be removed.
  Contract freight is set on the contract.
*/

/** The freight a ship-to's product gets — a contract can cover some categories only. */
const firstFor = (place: Place, productId: string, store?: ReturnType<typeof useFreight>) => {
  const all = matchesFor(place, null, store);
  return all[0] && matchForProduct(all[0], all, productId, place);
};
export function freightCellText(place: Place | undefined, productId: string): string[] {
  if (!place) return ["—"];
  const m = firstFor(place, productId);
  if (!m) return [isNoFreight(place.shiptoId) ? "No freight" : "Not configured"];
  return [m.freight.name, sourceText(m.level, place, m.freight, m.lane)];
}

/** SHIP-TO › FREIGHT, IN THE LIST — what applies first and its source tag
 *  (z97h2mq5fu §3); pressing it opens the pricing form at its Freight
 *  section, where freight is added and removed. */
export function ShiptoFreightCell({ place, productId, onOpen }: { place: Place | undefined; productId: string; onOpen: () => void }) {
  const store = useFreight();
  if (!place) return <span className="text-muted-foreground">—</span>;
  const m = firstFor(place, productId, store);
  const none = isNoFreight(place.shiptoId, store);
  const title = m?.freight.name ?? (none ? "No freight" : "Not configured");
  const tag = m ? sourceText(m.level, place, m.freight, m.lane) : none ? "Added" : null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      aria-label={`Freight: ${title}`}
      className="flex w-full min-w-0 flex-col items-start gap-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span className={cn("max-w-full truncate text-sm underline decoration-dotted underline-offset-2", m ? "text-foreground" : "text-muted-foreground")}>{title}</span>
      {tag && <Badge variant="secondary" className="max-w-full truncate">{tag}</Badge>}
    </button>
  );
}

const TH = "px-3 py-2.5 text-left font-medium";

/** The section's own card, or — `bare` — the table's frame with the add hanging off it. */
function FreightFrame({ bare, hanging, children }: { bare?: boolean; hanging: React.ReactNode; children: React.ReactNode }) {
  if (!bare)
    return (
      <SheetSection title="Freight" id="pricing-freight" flush hanging={hanging}>
        {children}
      </SheetSection>
    );
  return (
    <div className="flex flex-col">
      <div className="overflow-hidden rounded-lg rounded-bl-none border border-border">{children}</div>
      <div className="flex w-full items-center">{hanging}</div>
    </div>
  );
}

/** FREIGHT IN THE PRICING FORM (Yash, 2026-12-10) — every freight reaching
 *  the ship-to (or the customer's ship-tos) and how; the applied one wears a
 *  badge. ⋯ applies, removes or puts back a standard freight; a contract is
 *  removed from here with a confirm. The hanging add adds and applies a
 *  standard freight not here yet. Contract freight wins: applying standard
 *  on a contract ship-to asks to take it off the contract first. */
/** `bare` — the table alone, inside a section that already has the heading
 *  (3PL, under its pass-through). */
export function FreightSection({ places, shiptoIds, who, bare }: { places: Map<string, Place>; shiptoIds: string[]; who: string; bare?: boolean }) {
  const store = useFreight();
  const tenant = useTenant();
  const one = shiptoIds.length === 1;
  const ps = shiptoIds.map((id) => places.get(id)).filter((p): p is Place => !!p);
  type Line = { freight: Freight; level?: Level; tag: string; shiptos: { id: string; name: string; source: string; first: boolean }[]; excluded?: boolean; first: boolean };
  const by = new Map<string, Line>();
  for (const p of ps) {
    const name = shiptoOf(p.shiptoId)?.name ?? p.shiptoId;
    const all = matchesFor(p, null, store);
    /* A CONTRACT FOR SOME CATEGORIES LEAVES THE REST TO STANDARD (z97h2mqc5z) — both are applied. */
    const partly = all[0]?.level === "contract" && all.every((m) => (m.lanes ?? []).every((x) => x.categories.length));
    const next = partly ? all.find((m) => m.level !== "contract") : undefined;
    all.forEach((m, i) => {
      const applied = i === 0 || m === next;
      const src = sourceText(m.level, p, m.freight);
      const l = by.get(m.freight.id) ?? { freight: m.freight, level: m.level, tag: src, shiptos: [], first: false };
      l.shiptos.push({ id: p.shiptoId, name, source: src, first: applied });
      if (applied) l.first = true;
      by.set(m.freight.id, l);
    });
  }
  if (one) for (const f of excludedFor(shiptoIds[0], store)) if (f.kind === "standard") by.set(f.id, { freight: f, tag: "Excluded", shiptos: [], excluded: true, first: false });
  /* A REMOVED CONTRACT STAYS, LAST (Yash, 2026-12-28) — it still covers the
     ship-to and says how, but is not applied; Include puts it back. */
  for (const p of ps)
    for (const f of removedContracts(p, store)) {
      const src = sourceText("contract", p, f);
      const l = by.get(`${f.id}:removed`) ?? { freight: f, tag: src, shiptos: [], excluded: true, first: false };
      l.shiptos.push({ id: p.shiptoId, name: shiptoOf(p.shiptoId)?.name ?? p.shiptoId, source: src, first: false });
      by.set(`${f.id}:removed`, l);
    }
  const lines = [...by.values()].sort((a, b) => Number(b.first) - Number(a.first) || Number(!!a.excluded) - Number(!!b.excluded) || Number(!!a.excluded && a.freight.kind === "contract") - Number(!!b.excluded && b.freight.kind === "contract") || b.shiptos.length - a.shiptos.length);
  const none = ps.length > 0 && ps.every((p) => isNoFreight(p.shiptoId, store));
  const addable = store.freights.filter((f) => f.kind === "standard" && f.active && !f.carrierOn && !by.has(f.id) && inTenant(f.tenant, tenant));
  /* THE ROW JUST ADDED TAKES FOCUS (its actions). */
  const [added, setAdded] = React.useState<string | null>(null);
  const act = (f: Freight | null, how: Parameters<typeof setFreightOnShiptos>[2], msg: string) => {
    setFreightOnShiptos(shiptoIds, f?.id ?? null, how, who);
    if (how === "pin" || how === "none") setAdded(f?.id ?? "none");
    if (msg) toast.success(msg);
  };
  /* CONTRACT FREIGHT WINS — applying a standard freight on a contract
     ship-to asks to take it off the contract first. */
  const onContract = ps.map((p) => ({ p, c: contractOn(p, store) })).filter((x): x is { p: Place; c: NonNullable<ReturnType<typeof contractOn>> } => !!x.c);
  /* "Adamas Energy" — the copy says "the … contract" itself. */
  const contracts = [...new Set(onContract.map((x) => x.c.freight.name.replace(/ contract$/i, "")))];
  /* The contract names are kept with the ask, so the copy holds while it closes. */
  const [blocked, setBlocked] = React.useState<Freight | null>(null);
  const [askNames, setAskNames] = React.useState({ names: "", count: 0 });
  const [dropping, setDropping] = React.useState<Freight | null>(null);
  /* APPLY — one already here keeps its source; one from the add menu is added (tag "Added") and applied. */
  const apply = (f: Freight) => {
    if (onContract.length) {
      setAskNames({ names: contracts.join(", "), count: onContract.length });
      return setBlocked(f);
    }
    act(f, by.has(f.id) ? "apply" : "pin", `${f.name} applied`);
  };
  const dropContract = (c: Freight) => {
    onContract.filter((x) => x.c.freight.id === c.id).forEach((x) => removeFromContract(c.id, x.p.shiptoId));
  };
  return (
    <FreightFrame
      bare={bare}
      hanging={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <HangingAdd label="Add and apply standard freight" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            {addable.map((f) => (
              <DropdownMenuItem key={f.id} onSelect={() => apply(f)}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{f.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{f.rateMode === "one" ? rateSpan(f) : `${rateSpan(f)} · ${ratesText(f, (id) => categoryOf(id)?.name ?? id)}`}</span>
                </span>
              </DropdownMenuItem>
            ))}
            {addable.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem disabled={none} onSelect={() => act(null, "none", "Set to No freight")}>
              No freight
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      {/* THE NOTE IN VIEW (Yash, 2026-12-10 — to confirm with Pavan: it is
          prose under a section, which the helper-text rule keeps out). */}
      <p className="border-b border-border px-3 py-2.5 text-sm text-muted-foreground">
        {one ? "Note: Freight applied here applies to all products on this ship-to." : "Note: Freight applied here applies to all products on each of these ship-tos."}
      </p>
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col />
          <col className="w-[190px]" />
          <col className="w-[200px]" />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className={TH}>Freight group</th>
            <th className={TH}>Rate</th>
            <th className={TH}>{one ? "Source" : "Ship-tos"}</th>
            <th aria-hidden />
          </tr>
        </thead>
        <tbody>
          {none && (
            <tr className="h-12 border-b border-border last:border-b-0">
              <td className="px-3">No freight</td>
              <td className="px-3 text-muted-foreground">—</td>
              <td className="px-3">
                <Badge variant="secondary">Added</Badge>
              </td>
              <td className="p-0 text-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label="Actions for no freight" autoFocus={added === "none"}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem variant="destructive" onSelect={() => act(null, "unnone", "No freight removed")}>
                      <MinusCircle />
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          )}
          {lines.map((l) => {
            const contract = l.level === "contract";
            const pinned = l.level === "pinned";
            return (
              <tr key={`${l.freight.id}${l.excluded ? ":out" : ""}`} className="h-12 border-b border-border last:border-b-0">
                <td className="px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn("truncate", l.excluded ? "text-muted-foreground" : "text-foreground")}>{l.freight.name}</span>
                    {one && l.first && (
                      <Pill kind="success" className="shrink-0">
                        Applied
                      </Pill>
                    )}
                    {l.excluded && l.freight.kind === "contract" && <Pill className="shrink-0">Removed</Pill>}
                  </span>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  <span className="flex min-w-0 flex-col items-start">
                    {/* A contract's own rate here — of the rows that cover this ship-to. */}
                    <span className="max-w-full truncate">{one && ps[0] && l.freight.kind === "contract" ? laneSpan(l.freight, lanesOn(l.freight, ps[0])) : rateSpan(l.freight)}</span>
                    {one && ps[0] && l.freight.kind === "contract" && !lanesOn(l.freight, ps[0]).some((x) => !x.categories.length) && (
                      <span className="max-w-full truncate text-xs text-muted-foreground">{[...new Set(lanesOn(l.freight, ps[0]).flatMap((x) => x.categories.map((c) => categoryOf(c)?.name ?? c)))].join(", ")}</span>
                    )}
                    {l.freight.kind === "standard" && l.freight.rateMode !== "one" && (
                      <span className="text-xs">
                        <RatesCount f={l.freight} />
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-3">
                  {one ? (
                    <Badge variant="secondary" className="max-w-full truncate">{l.tag}</Badge>
                  ) : (
                    <ReachCount rows={l.shiptos.map((x) => ({ shiptoId: x.id, source: x.source }))} title={`${l.freight.name} · ship-tos`} label={`${l.shiptos.length} of ${ps.length} ship-tos`} />
                  )}
                </td>
                <td className="p-0 text-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${l.freight.name}`} autoFocus={added === l.freight.id}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      {contract ? (
                        <DropdownMenuItem variant="destructive" onSelect={() => setDropping(l.freight)}>
                          <MinusCircle />
                          Remove
                        </DropdownMenuItem>
                      ) : l.excluded ? (
                        <DropdownMenuItem onSelect={() => act(l.freight, "include", `${l.freight.name} included`)}>
                          <Undo2 />
                          Include
                        </DropdownMenuItem>
                      ) : (
                        <>
                          {!(one && l.first) && (
                            <DropdownMenuItem onSelect={() => apply(l.freight)}>
                              <CheckCircle2 />
                              Apply
                            </DropdownMenuItem>
                          )}
                          {/* AN ADDED ONE IS REMOVED; ONE THAT REACHES THROUGH ITS
                              APPLY TO IS EXCLUDED HERE — the group's scope stays. */}
                          <DropdownMenuItem variant="destructive" onSelect={() => act(l.freight, pinned ? "clear" : "exclude", `${l.freight.name} ${pinned ? "removed" : "excluded"}`)}>
                            <MinusCircle />
                            {pinned ? "Remove" : "Exclude"}
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuItem onSelect={() => openFreight(l.freight.id, l.freight.kind)}>
                        <ExternalLink />
                        {l.freight.kind === "contract" ? "Open contract" : "Edit freight"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            );
          })}
          {!lines.length && !none && (
            <tr>
              <td colSpan={4} className="px-3 py-6 text-center text-sm text-muted-foreground">
                Not configured
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {/* APPLYING STANDARD ON A CONTRACT SHIP-TO (Yash's copy, 2026-12-10). */}
      <AlertDialog open={!!blocked} onOpenChange={(v) => !v && setBlocked(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove contract freight to continue?</AlertDialogTitle>
            <AlertDialogDescription>
              {one ? "This ship-to is" : `${askNames.count} of these ship-tos are`} assigned to the {askNames.names} contract, so contract freight takes priority over standard freight.
              <br />
              Remove {one ? "it" : "them"} from the contract to assign standard freight.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!blocked) return;
                onContract.forEach((x) => removeFromContract(x.c.freight.id, x.p.shiptoId));
                act(blocked, by.has(blocked.id) ? "apply" : "pin", `Contract removed · ${blocked.name} applied`);
                setBlocked(null);
              }}
            >
              Remove from contract
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* REMOVING THE CONTRACT ROW — it stays on the ship-to, last and marked Removed. */}
      <AlertDialog open={!!dropping} onOpenChange={(v) => !v && setDropping(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove contract freight?</AlertDialogTitle>
            <AlertDialogDescription>
              The {dropping?.name.replace(/ contract$/i, "")} contract stops applying on {one ? "this ship-to" : "these ship-tos"}. Standard freight applies instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!dropping) return;
                dropContract(dropping);
                toast.success(`${dropping.name} removed`);
                setDropping(null);
              }}
            >
              Remove contract
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FreightFrame>
  );
}

/* ------------------------------------------------------ ship-tos reached -- */

export interface ReachRow {
  shiptoId: string;
  /** The source tag — "via Market: Houston", "Added". */
  source: string;
}

/** THE COUNT OPENS THE LIST — the shared ship-tos side sheet (as bulk rules
 *  and the activity feed), with how each ship-to was reached (z97h2mq5fu). */
export function ReachCount({ rows, title, label, level = 2 }: { rows: ReachRow[]; title: string; label?: string; level?: 1 | 2 }) {
  if (!rows.length) return <>0</>;
  const by = new Map(rows.map((r) => [r.shiptoId, r.source]));
  return <ShiptoCount inCell shiptoIds={[...by.keys()]} label={label ?? rows.length.toLocaleString()} level={level} title={title} hubOf={() => ""} sourceOf={(id) => by.get(id) ?? ""} />;
}

/* -------------------------------------------------------- customer level -- */

export interface CustomerFreight {
  freight: Freight;
  /** Each ship-to it reaches, with its source tag; `first` = applied first. */
  shiptos: { name: string; source: string; first: boolean }[];
}

/** EVERY FREIGHT ON A CUSTOMER'S SHIP-TOS — each with the ship-tos it reaches. */
export function customerFreights(customerId: string, places: Map<string, Place>): CustomerFreight[] {
  const by = new Map<string, CustomerFreight>();
  for (const p of places.values()) {
    if (p.customerId !== customerId) continue;
    const name = shiptoOf(p.shiptoId)?.name ?? p.shiptoId;
    matchesFor(p, null).forEach((m, i) => {
      const e = by.get(m.freight.id) ?? { freight: m.freight, shiptos: [] };
      e.shiptos.push({ name, source: sourceText(m.level, p, m.freight), first: i === 0 });
      by.set(m.freight.id, e);
    });
  }
  return [...by.values()].sort((a, b) => b.shiptos.length - a.shiptos.length || a.freight.name.localeCompare(b.freight.name));
}

/** CUSTOMER › FREIGHT — the count only; it opens each freight with its
 *  ship-to count, and a count opens the ship-to names (z97h2mpt6j). */
export function CustomerFreightCell({ list, label }: { list: CustomerFreight[]; label: string }) {
  useFreight();
  const [openId, setOpenId] = React.useState<string | null>(null);
  if (!list.length) return <span className="text-muted-foreground">None</span>;
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <Popover onOpenChange={(o) => !o && setOpenId(null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Freight for ${label}`} className="rounded-sm text-sm underline decoration-dotted underline-offset-2">
            {list.length} {list.length === 1 ? "freight" : "freights"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[26rem] p-0">
          <div className="border-b border-border px-3 py-2 text-sm font-medium">Freight</div>
          <ul className="flex max-h-96 flex-col overflow-auto">
            {list.map((c) => {
              const open = openId === c.freight.id;
              return (
                <li key={c.freight.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : c.freight.id)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent"
                  >
                    <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
                    <span className="min-w-0 flex-1 truncate text-sm">{c.freight.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {c.shiptos.length} {c.shiptos.length === 1 ? "ship-to" : "ship-tos"}
                    </span>
                  </button>
                  {open && (
                    <ul className="flex flex-col pb-2 pl-9 pr-3">
                      {c.shiptos.map((s) => (
                        <li key={s.name} className="flex items-center gap-2 py-1">
                          <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
                          <Badge variant="secondary" className="shrink-0">{s.source}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}

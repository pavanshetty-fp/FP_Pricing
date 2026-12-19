import * as React from "react";
import { toast } from "sonner";
import { MoreHorizontal, UserRoundX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BannerInline } from "@/components/ui/banner";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableCellCombobox, TableRowRemove } from "@/components/form-layout/table-cells";
import { SheetField, SheetSection } from "@/components/side-sheet/parts";
import { RecordSheet } from "../RecordSheet";
import { HangingAdd } from "../HangingAdd";
import {
  LAST_ADMIN,
  ROLES,
  ROLE_LABEL,
  TEAM_CUSTOMERS,
  assign,
  createMember,
  customerIdOf,
  customerName,
  isLastAdmin,
  removeAccess,
  roleChangeEffects,
  seesAll,
  setRole,
  unassign,
  useTeam,
  type Role,
} from "./model";

/*
  ONE MEMBER (Yash, 2026-12-18) — the shared RecordSheet.
  · Editing autosaves: a customer added is covered, a customer removed is
    not. A role change says what it does first (who can do what, which
    customers) and happens on Change role.
  · No Activity column: the team's log is the page header's Activity.
  · Remove access is an act ON the member: the ··· menu, behind a confirm.
  · Adding a member is the one step that commits: name, email, role and the
    customers they cover, then "Add member".
  · Role is a plain radio group — 2–4 options read before choosing (atom).
*/

function RoleRadios({ value, onChange }: { value: Role; onChange: (r: Role) => void }) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as Role)}
      aria-label="Role"
      className="flex flex-wrap gap-x-6 gap-y-3"
    >
      {ROLES.map((r) => (
        <label key={r} className="flex items-center gap-2 text-sm">
          <RadioGroupItem value={r} />
          {ROLE_LABEL[r]}
        </label>
      ))}
    </RadioGroup>
  );
}

/** The customers a member covers — a table that adds rows by picking several. */
function CustomersTable({
  ids,
  onAdd,
  onRemove,
  id,
}: {
  ids: string[];
  onAdd: (ids: string[]) => void;
  onRemove: (id: string) => void;
  id?: string;
}) {
  const [adding, setAdding] = React.useState(ids.length === 0);
  const [opened, setOpened] = React.useState(0);
  const pickCell = React.useRef<HTMLTableCellElement>(null);
  /* "+" OPENS THE PICKER — the new row is only there to be picked into. */
  React.useEffect(() => {
    if (opened) pickCell.current?.querySelector("button")?.click();
  }, [opened]);
  const options = TEAM_CUSTOMERS.filter((c) => c.status === "Active").map((c) => c.name);
  const pick = (names: string[]) => {
    onAdd(names.map(customerIdOf).filter(Boolean));
    setAdding(false);
  };
  return (
    <SheetSection
      id={id}
      title={`Customers · ${ids.length}`}
      flush
      hanging={
        <HangingAdd
          label="Add customers"
          onClick={() => {
            setAdding(true);
            setOpened((n) => n + 1);
          }}
        />
      }
    >
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[46%]" />
          <col className="w-[24%]" />
          <col className="w-[30%]" />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">Customer</th>
            <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">ERP ID</th>
            <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">City</th>
            <th aria-hidden className="border-l border-border bg-fp-table-header" />
          </tr>
        </thead>
        <tbody>
          {ids.map((cid) => {
            const c = TEAM_CUSTOMERS.find((x) => x.id === cid);
            if (!c) return null;
            return (
              <tr key={cid} className="group/row h-11 border-b border-border last:border-b-0">
                <td className="truncate px-3 text-sm">{c.name}</td>
                <td className="truncate px-3 text-sm text-muted-foreground">{c.erpId}</td>
                <td className="truncate px-3 text-sm text-muted-foreground">{c.city}</td>
                <td className="relative border-l border-border p-0 text-center">
                  <TableRowRemove aria-label={`Remove ${c.name}`} onRemove={() => onRemove(cid)} />
                </td>
              </tr>
            );
          })}
          {adding && (
            <tr className="group/row h-11 border-b border-border last:border-b-0">
              <td ref={pickCell} className="relative p-0" colSpan={3}>
                <TableCellCombobox
                  value=""
                  options={options}
                  placeholder="Choose customers"
                  taken={ids.map(customerName)}
                  autoFocus
                  aria-label="Choose customers"
                  onChange={(v) => pick([v])}
                  multiple={{ onApply: pick }}
                />
              </td>
              <td className="relative border-l border-border p-0 text-center">
                {ids.length > 0 && (
                  <TableRowRemove aria-label="Remove the empty row" onRemove={() => setAdding(false)} />
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </SheetSection>
  );
}

/** Admins — or a role with View all customers — see everything: one line, no table. */
function AllCustomersLine({ role }: { role: Role }) {
  return (
    <SheetSection title="Customers">
      <p className="text-sm text-muted-foreground">
        {role === "admin" ? "Sales admins see all customers." : `${ROLE_LABEL[role]}s see all customers.`}
      </p>
    </SheetSection>
  );
}

export function MemberSheet({
  userId,
  onClose,
  onCreated,
}: {
  /** null = add a member. */
  userId: string | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const team = useTeam();
  const u = userId ? team.users.find((x) => x.id === userId) : undefined;
  const [error, setError] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [pendingRole, setPendingRole] = React.useState<Role | null>(null);
  /* The add sheet's draft. */
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [draftRole, setDraftRole] = React.useState<Role>("rep");
  const [draftCustomers, setDraftCustomers] = React.useState<string[]>([]);

  if (userId && !u) return null;
  const creating = !u;
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const taken = team.users.some((x) => x.role && x.email.toLowerCase() === email.trim().toLowerCase());
  const pending = [
    ...(name.trim() ? [] : [{ key: "name", label: "Enter a name", target: "tm-person" }]),
    ...(emailOk && !taken ? [] : [{ key: "email", label: taken ? "This email is already on the team" : "Enter an email", target: "tm-person" }]),
  ];

  const askRole = (r: Role) => {
    if (!u || u.role === r) return;
    if (isLastAdmin(u.id)) {
      setError(LAST_ADMIN);
      return;
    }
    setError(null);
    setPendingRole(r);
  };

  const role: Role = u ? (u.role ?? "rep") : draftRole;
  const all = seesAll(role, team.perms);

  return (
    <>
      <RecordSheet
        open
        onOpenChange={(o) => !o && onClose()}
        mode={creating ? "create" : "edit"}
        width={760}
        editTitle={u?.name ?? ""}
        headerSubtitle={u?.email}
        createTitle="Add member"
        createAction="Add member"
        showCancel={false}
        noFooter={!creating}
        pending={creating ? pending : undefined}
        onSubmit={() => {
          if (pending.length) return;
          const id = createMember(name.trim(), email.trim(), draftRole, seesAll(draftRole, team.perms) ? [] : draftCustomers);
          toast.success(`Added ${name.trim()} as ${ROLE_LABEL[draftRole]}`);
          /* After the sheet closes itself, open the new member. */
          setTimeout(() => onCreated(id), 0);
        }}
        headerMenu={
          u && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More member actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    setConfirmRemove(true);
                  }}
                >
                  <UserRoundX /> Remove access
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      >
        <div>
          <div className="flex min-w-0 flex-col gap-6">
            {creating && (
              <SheetSection title="Member" id="tm-person">
                <div className="grid grid-cols-2 gap-x-6 gap-y-5">
                  <SheetField label="Name" required>
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter name" />
                  </SheetField>
                  <SheetField label="Email" required>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter email"
                      aria-invalid={email.trim() !== "" && (!emailOk || taken)}
                    />
                  </SheetField>
                </div>
              </SheetSection>
            )}

            <SheetSection title="Role">
              <RoleRadios value={role} onChange={creating ? setDraftRole : askRole} />
              {error && (
                <BannerInline status="warning" onDismiss={() => setError(null)}>
                  {error}
                </BannerInline>
              )}
            </SheetSection>

            {all ? (
              <AllCustomersLine role={role} />
            ) : u ? (
              <CustomersTable
                key={u.id}
                ids={u.customers}
                onAdd={(ids) => {
                  const { added } = assign(u.id, ids);
                  if (added) toast.success(added === 1 ? `Assigned ${customerName(ids[0])}` : `Assigned ${added} customers`);
                }}
                onRemove={(cid) => unassign(u.id, cid)}
              />
            ) : (
              <CustomersTable
                ids={draftCustomers}
                onAdd={(ids) => setDraftCustomers((prev) => [...prev, ...ids.filter((x) => !prev.includes(x))])}
                onRemove={(cid) => setDraftCustomers((prev) => prev.filter((x) => x !== cid))}
              />
            )}
          </div>

        </div>
      </RecordSheet>

      {/* A ROLE CHANGE SAYS WHAT IT DOES FIRST — as the bulk summary does. */}
      <AlertDialog open={pendingRole !== null} onOpenChange={(o) => !o && setPendingRole(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Change {u?.name} to {pendingRole ? ROLE_LABEL[pendingRole] : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {u && pendingRole && roleChangeEffects(u, pendingRole, team.perms).map((t) => <li key={t}>{t}</li>)}
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep {u?.role ? ROLE_LABEL[u.role] : ""}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!u || !pendingRole) return;
                const err = setRole(u.id, pendingRole);
                setError(err);
                if (!err) toast.success(`${u.name} is now ${ROLE_LABEL[pendingRole]}`);
                setPendingRole(null);
              }}
            >
              Change role
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {u?.name}’s access?</AlertDialogTitle>
            <AlertDialogDescription>
              {u?.role && u.customers.length > 0
                ? `Their role and ${u.customers.length} customer assignments are removed.`
                : "Their role is removed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep access</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!u) return;
                const err = removeAccess(u.id);
                if (err) {
                  setError(err);
                  return;
                }
                toast.success(`Removed ${u.name}’s access`);
                onClose();
              }}
            >
              Remove access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

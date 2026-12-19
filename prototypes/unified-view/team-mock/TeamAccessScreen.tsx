import * as React from "react";
import { UserCog, UserRound } from "lucide-react";
import { toast } from "sonner";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { TwoLineCell, type ListColumn } from "../ListTable";
import { TeamActivityFeed } from "./ActivityFeed";
import { dateIn, timeIn, useSalesSettings } from "../salesSettings";
import { TeamList } from "./TeamList";
import { MemberSheet } from "./MemberSheet";
import { PermissionsTable } from "./PermissionsTable";
import { ROLES, ROLE_LABEL, seesAll, setRoles, useTeam, type Role, type TeamUser } from "./model";

/*
  TEAM ACCESS (Yash, 2026-12-18) — who is on the Sales team, what each role
  may do, and which customers each person covers. Setup, not a workspace:
  the Sales nav's item just above Sales settings, which stays last (UX-7),
  with its pages under it: Members and Permissions. Customers are global —
  Sales › Customers, with who covers them and bulk assign. Every change is
  on the Activity page.
*/

type ColKey = "name" | "email" | "role" | "customers" | "updated" | "actions";
const COLUMNS: ListColumn<ColKey>[] = [
  { key: "name", label: "Name", width: 220, sortable: true },
  { key: "email", label: "Email", width: 280, sortable: true },
  { key: "role", label: "Role", width: 150, sortable: true },
  { key: "customers", label: "Customers", width: 160, sortable: true },
  { key: "updated", label: "Updated", width: 130, sortable: true },
  { key: "actions", label: "", width: 44 },
];

/* CHANGE ROLE, IN BULK (Yash, 2026-12-18) — pick the role, Change role,
   done. No summary step. The last Sales admin is skipped, and the toast
   says so. */
function BulkRoleDialog({ ids, onDone }: { ids: string[] | null; onDone: (committed: boolean) => void }) {
  const [role, setRole] = React.useState<Role | "">("");
  React.useEffect(() => setRole(""), [ids]);
  const n = ids?.length ?? 0;
  return (
    <Dialog open={ids !== null} onOpenChange={(o) => !o && onDone(false)}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>
            For selected <span className="font-medium text-foreground">{n} {n === 1 ? "member" : "members"}</span>
          </DialogDescription>
        </DialogHeader>
        <RadioGroup value={role} onValueChange={(v) => setRole(v as Role)} aria-label="Role" className="flex flex-wrap gap-x-6 gap-y-3">
          {ROLES.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <RadioGroupItem value={r} />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </RadioGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onDone(false)}>
            Cancel
          </Button>
          <Button
            disabled={!role}
            onClick={() => {
              if (!ids || !role) return;
              const { changed, skipped } = setRoles(ids, role);
              const what = `${changed} ${changed === 1 ? "member" : "members"} to ${ROLE_LABEL[role]}`;
              if (skipped) toast.warning(`Changed ${what}. Skipped the last Sales admin`);
              else toast.success(`Changed ${what}`);
              onDone(true);
            }}
          >
            Change role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MembersList({ onOpen, onCreate }: { onOpen: (id: string) => void; onCreate: () => void }) {
  const [changing, setChanging] = React.useState<string[] | null>(null);
  const clearRef = React.useRef<() => void>(() => {});
  const { users, perms } = useTeam();
  const { timeZone } = useSalesSettings();
  const members = users.filter((u) => u.role);
  const scope = (u: TeamUser) =>
    seesAll(u.role, perms)
      ? "All customers"
      : u.customers.length === 0
        ? "No customers"
        : `${u.customers.length} ${u.customers.length === 1 ? "customer" : "customers"}`;
  const text = (u: TeamUser, key: ColKey): string => {
    switch (key) {
      case "name":
        return u.name;
      case "email":
        return u.email;
      case "role":
        return u.role ? ROLE_LABEL[u.role] : "";
      case "customers":
        return scope(u);
      default:
        return "";
    }
  };
  return (
    <>
    <TeamList<TeamUser, ColKey>
      bulk={(ids, clear) => {
        clearRef.current = clear;
        return [{ key: "role", label: "Change role", icon: <UserCog />, onSelect: () => setChanging(ids) }];
      }}
      rows={members}
      columns={COLUMNS}
      rowId={(u) => u.id}
      text={text}
      sortValue={(u, k) =>
        k === "customers"
          ? seesAll(u.role, perms)
            ? Number.MAX_SAFE_INTEGER
            : u.customers.length
          : k === "updated"
            ? Date.parse(u.updatedAt)
            : undefined
      }
      renderCell={(u, key) => {
        if (key === "updated") {
          const d = new Date(u.updatedAt);
          return <TwoLineCell title={dateIn(d, timeZone)} description={timeIn(d, timeZone)} />;
        }
        if (key === "customers" && scope(u) === "No customers")
          return <span className="text-sm text-muted-foreground">No customers</span>;
        if (key === "name") return <span className="truncate text-sm font-medium">{u.name}</span>;
        return <span className="truncate text-sm">{text(u, key)}</span>;
      }}
      facets={[
        { key: "role", label: "Role", options: Object.values(ROLE_LABEL) },
        { key: "customers", label: "Customers", options: ["All customers", "Assigned", "No customers"] },
      ]}
      facetValues={(u, f) =>
        f === "role"
          ? [ROLE_LABEL[u.role!]]
          : f === "customers"
            ? [scope(u) === "All customers" || scope(u) === "No customers" ? scope(u) : "Assigned"]
            : []
      }
      storageKey="team-mock-members"
      noun="members"
      nounOne="member"
      searchPlaceholder="Search by name or email"
      ctaLabel="Add member"
      onCreate={onCreate}
      onOpen={(u) => onOpen(u.id)}
      openLabel={(u) => `Open ${u.name}`}
      emptyIcon={<UserRound />}
    />
    <BulkRoleDialog
      ids={changing}
      onDone={(committed) => {
        setChanging(null);
        if (committed) clearRef.current();
      }}
    />
    </>
  );
}

/* ACTIVITY (Yash, 2026-12-19) — the feed, as Pricing has it. */
export function TeamActivityPage() {
  return <TeamActivityFeed />;
}

export function TeamMembersPage() {
  const [open, setOpen] = React.useState<{ id: string | null } | null>(null);
  return (
    <>
      <MembersList onOpen={(id) => setOpen({ id })} onCreate={() => setOpen({ id: null })} />
      {open && (
        <MemberSheet
          key={open.id ?? "new"}
          userId={open.id}
          onClose={() => setOpen(null)}
          onCreated={(id) => setOpen({ id })}
        />
      )}
    </>
  );
}

export function TeamPermissionsPage() {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto">
        <PermissionsTable />
      </div>
    </>
  );
}

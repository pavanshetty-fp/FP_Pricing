import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ROLE_LABEL, assign, customerName, useTeam, type TeamUser } from "./model";

/*
  ASSIGN IS ONE STEP (Yash, 2026-12-18, agreed with Pavan): assigning only
  adds a sales person — nobody is removed, nothing is replaced — so there is
  no before/after to check. Pick, Assign, done. Same dialog shell as the bulk
  edit's Pick step; no View Summary.
*/
export function AssignDialog({ ids, onDone }: { ids: string[] | null; onDone: (committed: boolean) => void }) {
  const { users } = useTeam();
  const [who, setWho] = React.useState("");
  React.useEffect(() => setWho(""), [ids]);
  const pickable = users.filter((u) => u.role === "manager" || u.role === "rep");
  const label = (u: TeamUser) => `${u.name} · ${ROLE_LABEL[u.role!]}`;
  const member = pickable.find((u) => label(u) === who);
  const list = ids ?? [];
  const items = `${list.length} ${list.length === 1 ? "customer" : "customers"}`;
  return (
    <Dialog open={ids !== null} onOpenChange={(o) => !o && onDone(false)}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Assign sales person</DialogTitle>
          <DialogDescription>
            {list.length === 1 ? (
              <>
                For <span className="font-medium text-foreground">{customerName(list[0])}</span>
              </>
            ) : (
              <>
                For selected <span className="font-medium text-foreground">{items}</span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <Combobox
          className="w-full"
          value={who}
          onValueChange={setWho}
          options={pickable.map(label)}
          placeholder="Select sales person"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onDone(false)}>
            Cancel
          </Button>
          <Button
            disabled={!member}
            onClick={() => {
              if (!member) return;
              const { added, skipped } = assign(member.id, list);
              toast.success(
                `Assigned ${member.name} to ${added} ${added === 1 ? "customer" : "customers"}${skipped ? ` (${skipped} already assigned)` : ""}`,
              );
              onDone(true);
            }}
          >
            Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

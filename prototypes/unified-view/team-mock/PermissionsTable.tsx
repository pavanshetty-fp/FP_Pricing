import * as React from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERM_GROUPS, ROLES, ROLE_LABEL, setPermission, useTeam } from "./model";

/*
  WHAT EACH ROLE MAY DO (Yash, 2026-12-18) — a Setting · Value table with a
  value column per role (UX-58: booleans in a table are checkboxes, never
  switches). Each tick saves on its own and says so. Sales admin is ticked
  and locked: an admin can never lock themselves out. A settings page may
  explain its options (UX-96), so each permission carries its line.
*/

export function PermissionsTable() {
  const { perms } = useTeam();
  return (
    <div data-table-variant="T2" className="overflow-hidden rounded-md border border-border">
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col />
          {ROLES.map((r) => (
            <col key={r} className="w-[160px]" />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border bg-fp-table-header">
            <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">Permission</th>
            {ROLES.map((r) => (
              <th key={r} className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">
                {ROLE_LABEL[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PERM_GROUPS.map((g) => (
            <React.Fragment key={g.label}>
              <tr className="border-b border-border bg-fp-surface-1a">
                <th colSpan={4} scope="colgroup" className="px-3 py-2 text-left text-xs font-medium text-foreground">
                  {g.label}
                </th>
              </tr>
              {g.perms.map((p) => (
                <tr key={p.key} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2.5">
                    <div className="flex flex-col">
                      <span className="text-sm">{p.label}</span>
                      <span className="text-xs text-muted-foreground">{p.desc}</span>
                    </div>
                  </td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-3 py-2.5">
                      {r === "admin" ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-flex">
                              <Checkbox checked disabled aria-label={`${p.label} for Sales admin`} />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Sales admin has every permission</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Checkbox
                          checked={perms[r][p.key]}
                          aria-label={`${p.label} for ${ROLE_LABEL[r]}`}
                          onCheckedChange={(v) => {
                            setPermission(r, p.key, v === true);
                            toast.success(`${p.label} turned ${v === true ? "on" : "off"} for ${ROLE_LABEL[r]}`);
                          }}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

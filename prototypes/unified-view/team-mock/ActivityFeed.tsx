import * as React from "react";
import { History } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { dateWindowOf } from "@/components/ui/date-picker";
import { OverflowList, TwoLineCell, type ListColumn } from "../ListTable";
import { DateRangeFilter, type DateRange } from "../threepl/DateRangeFilter";
import { dateKeyOf, startOfDay } from "../data";
import { kindTone } from "../statusKind";
import { dateIn, timeIn, useSalesSettings } from "../salesSettings";
import { TeamList } from "./TeamList";
import { customerName, useTeam, type LogEntry } from "./model";

/*
  TEAM ACCESS › ACTIVITY (Yash, 2026-12-19) — the feed Pricing has, for the
  Sales team: every change on the shared list, with Pricing's date window,
  search, Filters, column settings, pages. Read the way Pricing reads a change:
  the ARTIFACT (role, customers, permission, member, access), the ACTION, then
  the change in words; who made it, whom it is about, which customers. Rows
  do not open: the row says it all. Nothing is created here — changes are made on Members and
  Permissions.
*/

type Artifact = "Role" | "Customers" | "Permission" | "Member" | "Access";
type Action = "Assigned" | "Changed" | "Removed" | "Added" | "Turned on" | "Turned off" | "Refused";
type Status = "Applied" | "Refused";

interface FeedRow {
  e: LogEntry;
  artifact: Artifact;
  action: Action;
  status: Status;
  member: string;
  customers: string[];
}

/** Every log line is one of a handful of sentences — read them back. */
function readEntry(e: LogEntry, nameOf: (id: string) => string): FeedRow {
  const t = e.text;
  let artifact: Artifact = "Member";
  let action: Action = "Changed";
  if (/refused/.test(t)) {
    artifact = /access/.test(t) ? "Access" : "Role";
    action = "Refused";
  } else if (/^Turned .* (on|off) for /.test(t)) {
    artifact = "Permission";
    action = / on for /.test(t) ? "Turned on" : "Turned off";
  } else if (/^Changed .* from /.test(t)) {
    artifact = "Role";
    action = "Changed";
  } else if (/the role /.test(t)) {
    artifact = "Role";
    action = "Assigned";
  } else if (/^Assigned .* to /.test(t)) {
    artifact = "Customers";
    action = "Assigned";
  } else if (/^Removed .*’s access/.test(t)) {
    artifact = "Access";
    action = "Removed";
  } else if (/^Removed .* from /.test(t)) {
    artifact = "Customers";
    action = "Removed";
  } else if (/^Added /.test(t)) {
    artifact = "Member";
    action = "Added";
  }
  return {
    e,
    artifact,
    action,
    status: action === "Refused" ? "Refused" : "Applied",
    member: e.userId ? nameOf(e.userId) : "",
    customers: (e.customerIds ?? []).map(customerName).filter(Boolean),
  };
}

type ColKey = "when" | "artifact" | "action" | "change" | "by" | "member" | "customers" | "status" | "actions";
const COLUMNS: ListColumn<ColKey>[] = [
  { key: "when", label: "Date & time", width: 180, sortable: true },
  { key: "artifact", label: "Artifact", width: 130, sortable: true },
  { key: "action", label: "Action", width: 120, sortable: true },
  { key: "change", label: "Change", width: 380, sortable: true },
  { key: "by", label: "Change by", width: 150, sortable: true },
  { key: "member", label: "Member", width: 160, sortable: true },
  { key: "customers", label: "Customers", width: 220, sortable: true },
  { key: "status", label: "Status", width: 110, sortable: true },
  { key: "actions", label: "", width: 44 },
];

const STATUS_KIND = { Applied: "success", Refused: "critical" } as const;
const ARTIFACTS: Artifact[] = ["Role", "Customers", "Permission", "Member", "Access"];
const ACTIONS: Action[] = ["Assigned", "Changed", "Removed", "Added", "Turned on", "Turned off", "Refused"];
const DAY = 86_400_000;

export function TeamActivityFeed() {
  const { log, users } = useTeam();
  const { timeZone } = useSalesSettings();
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? "";
  const all = React.useMemo(() => log.map((e) => readEntry(e, nameOf)), [log, users]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = startOfDay(new Date());
  const [range, setRange] = React.useState<DateRange>(() => ({ from: new Date(today.getTime() - 29 * DAY), to: today }));
  const dateWindow = React.useMemo(() => dateWindowOf(log.map((e) => dateKeyOf(new Date(e.at)))), [log]);
  const rows = all.filter((r) => {
    const t = Date.parse(r.e.at);
    return t >= range.from.getTime() && t < range.to.getTime() + DAY;
  });

  const text = (r: FeedRow, key: ColKey): string => {
    switch (key) {
      case "when":
        return `${dateIn(new Date(r.e.at), timeZone)} ${timeIn(new Date(r.e.at), timeZone)}`;
      case "artifact":
        return r.artifact;
      case "action":
        return r.action;
      case "change":
        return r.e.text;
      case "by":
        return r.e.by;
      case "member":
        return r.member;
      case "customers":
        return r.customers.join(", ");
      case "status":
        return r.status;
      default:
        return "";
    }
  };

  return (
    <>
      <TeamList<FeedRow, ColKey>
        rows={[...rows].reverse()}
        columns={COLUMNS}
        rowId={(r) => r.e.id}
        text={text}
        sortValue={(r, k) => (k === "when" ? Date.parse(r.e.at) : k === "customers" ? r.customers.length : undefined)}
        renderCell={(r, key) => {
          if (key === "when") {
            const d = new Date(r.e.at);
            return <TwoLineCell title={dateIn(d, timeZone)} description={timeIn(d, timeZone)} />;
          }
          if (key === "customers")
            return r.customers.length ? (
              <OverflowList values={r.customers} label="customers" />
            ) : (
              <span className="text-sm text-muted-foreground">—</span>
            );
          if (key === "member" && !r.member) return <span className="text-sm text-muted-foreground">—</span>;
          if (key === "status") return <StatusChip tone={kindTone(STATUS_KIND[r.status])}>{r.status}</StatusChip>;
          return <span className="block truncate text-sm">{text(r, key)}</span>;
        }}
        facets={[
          { key: "artifact", label: "Artifact", options: ARTIFACTS },
          { key: "action", label: "Action", options: ACTIONS },
          { key: "by", label: "Change by", options: [...new Set(all.map((r) => r.e.by))].sort() },
          { key: "member", label: "Member", options: [...new Set(all.map((r) => r.member).filter(Boolean))].sort(), searchable: true },
          { key: "status", label: "Status", options: ["Applied", "Refused"] },
        ]}
        facetValues={(r, f) =>
          f === "artifact"
            ? [r.artifact]
            : f === "action"
              ? [r.action]
              : f === "by"
                ? [r.e.by]
                : f === "member"
                  ? r.member
                    ? [r.member]
                    : []
                  : f === "status"
                    ? [r.status]
                    : []
        }
        storageKey="team-mock-activity"
        noun="changes"
        nounOne="change"
        searchPlaceholder="Search changes, members or customers"
        openLabel={(r) => `Open change: ${r.e.text}`}
        emptyIcon={<History />}
        dateControl={
          <DateRangeFilter
            {...dateWindow}
            noun="changes"
            value={range}
            onChange={(next) => setRange(next)}
          />
        }
      />
    </>
  );
}

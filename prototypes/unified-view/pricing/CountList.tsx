import { BreakdownPopover } from "../BreakdownCard";
import { plural } from "./changeLog";

export interface CountItem {
  name: string;
  below?: string;
}

/** What a cell with several names prints: the name when it is one, else the count. */
export const countText = (names: string[], one: string, many?: string, none = "—") => (!names.length ? none : names.length === 1 ? names[0] : plural(names.length, one, many));

/**
 * SEVERAL NAMES ARE A COUNT, NEVER A CUT-OFF LINE (Yash, 2026-12-22) — one
 * name prints as itself; two or more print "3 products", and the press opens
 * them all on the shared BreakdownCard (UX-50: the whole cell is the figure).
 */
export function CountList({ items, one, many, title, none = "—" }: { items: (string | CountItem)[]; one: string; many?: string; title: string; none?: string }) {
  const rows = items.map((x) => (typeof x === "string" ? { name: x } : x));
  const text = countText(rows.map((x) => x.name), one, many, none);
  if (rows.length < 2) return <>{text}</>;
  return (
    <BreakdownPopover
      label={`${text}: ${title}`}
      trigger={text}
      card={{ title, rows: rows.map((x) => ({ label: x.name, sub: x.below })) }}
      className="rounded-sm text-foreground underline decoration-current/50 decoration-dotted underline-offset-4 hover:decoration-solid"
    />
  );
}

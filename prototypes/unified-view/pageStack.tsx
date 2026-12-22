import * as React from "react";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

/* FULL PAGE LIVES IN THE CONTENT AREA (Yash, 2026-12-22, approved by Pavan) —
   with Information page view on Full page, a record or a form takes the
   content layer's place, the top bar and the menu still there, under a
   breadcrumb: Contracts › FC-2026-1001. Pages opened from a page stack on it. */

export interface Crumb {
  label: string;
  onSelect: () => void;
}
interface PageEntry {
  id: string;
  level: number;
  seq: number;
  /** Its title on screen — what a page above it calls it. */
  title: React.RefObject<HTMLSpanElement | null>;
  close: () => void;
}

/** Where pages render (the content layer), and the path to the list under them. */
export const PageHostContext = React.createContext<{ host: HTMLElement | null; trail: Crumb[] }>({ host: null, trail: [] });

let stack: PageEntry[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const usePageStack = () => React.useSyncExternalStore(subscribe, () => stack);

/** Puts a page on the stack while it is open; returns its place, −1 when it is not on it. */
export function usePageEntry(on: boolean, level: number, title: PageEntry["title"], close: () => void) {
  const id = React.useId();
  const closeRef = React.useRef(close);
  React.useEffect(() => {
    closeRef.current = close;
  });
  React.useLayoutEffect(() => {
    if (!on) return;
    /* By level, then by when it opened — a child's effect runs before its parent's. */
    stack = [...stack, { id, level, seq: ++seq, title, close: () => closeRef.current() }].sort((a, b) => a.level - b.level || a.seq - b.seq);
    emit();
    return () => {
      stack = stack.filter((e) => e.id !== id);
      emit();
    };
  }, [on, id, level, title]);
  return usePageStack().findIndex((e) => e.id === id);
}

const settle = () => new Promise<void>((r) => window.setTimeout(r, 0));
/**
 * Closes the pages above `keep`, top first, each the way its own cross does.
 * One that asks first (an unsaved create) stops it there. True when all closed.
 */
async function closeAbove(keep: number) {
  while (stack.length > keep) {
    const top = stack[stack.length - 1];
    top.close();
    await settle();
    if (stack.some((e) => e.id === top.id)) return false;
  }
  return true;
}
/** Leaves every open page, then goes on. With none open it goes at once. */
export function leavePages(then: () => void) {
  if (!stack.length) then();
  else void closeAbove(0).then((ok) => ok && then());
}

/**
 * THE PATH TO THIS PAGE — the page you are on in full ink, the ones before it
 * dimmed, lit on hover and pressable. Three or more show as … › page; the …
 * opens the whole path while the pointer (or focus) is on it.
 */
export function PageBreadcrumb({ at, children }: { at: number; children: React.ReactNode }) {
  const { trail } = React.useContext(PageHostContext);
  const entries = usePageStack();
  const [whole, setWhole] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const before: Crumb[] = [
    ...trail.map((c) => ({ label: c.label, onSelect: () => leavePages(c.onSelect) })),
    ...entries.slice(0, Math.max(at, 0)).map((e, i) => ({
      label: e.title.current?.textContent?.trim() || "Previous page",
      onSelect: () => void closeAbove(i + 1),
    })),
  ];
  const folded = before.length > 1 && !whole;
  return (
    <div
      ref={ref}
      className="min-w-0"
      onMouseLeave={() => setWhole(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setWhole(false)}
    >
      <Breadcrumb>
        <BreadcrumbList className="flex-nowrap gap-1.5 text-base whitespace-nowrap">
          {folded ? (
            <>
              <BreadcrumbItem>
                <button
                  type="button"
                  aria-label="Show full path"
                  className="rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                  onMouseEnter={() => setWhole(true)}
                  onClick={() => {
                    setWhole(true);
                    window.setTimeout(() => ref.current?.querySelector("button")?.focus(), 0);
                  }}
                >
                  <BreadcrumbEllipsis className="-ml-1 size-6" />
                </button>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          ) : (
            before.map((c, i) => (
              <React.Fragment key={`${i}-${c.label}`}>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <button type="button" onClick={c.onSelect} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                      {c.label}
                    </button>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
              </React.Fragment>
            ))
          )}
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="min-w-0 truncate">{children}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );
}

/* PAGES FADE, NOTHING MOVES (Yash, 2026-12-22 — 150ms with a dead cut on
   close was abrupt, 240ms too smooth): 120ms in, 80ms out. */
const LEAVE_MS = 80;
/**
 * Fades a page out after its record is already gone. Most screens drop the
 * record the moment it closes, so there is nothing left to animate: a still
 * copy, scrolled where the page was, fades over what is underneath.
 */
export function usePageExit() {
  const cleanup = React.useRef<(() => void) | null>(null);
  return React.useCallback((node: HTMLElement | null) => {
    if (!node) {
      cleanup.current?.();
      cleanup.current = null;
      return;
    }
    const host = node.parentElement;
    cleanup.current = () => {
      if (!host || node.dataset.state !== "open" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const scrolled = [...node.querySelectorAll<HTMLElement>("*")].flatMap((el, i) => (el.scrollTop || el.scrollLeft ? [[i, el.scrollTop, el.scrollLeft] as const] : []));
      queueMicrotask(() => {
        if (node.isConnected || !host.isConnected) return;
        const ghost = node.cloneNode(true) as HTMLElement;
        ghost.inert = true;
        ghost.setAttribute("aria-hidden", "true");
        ghost.removeAttribute("role");
        ghost.removeAttribute("id");
        ghost.dataset.state = "leaving";
        ghost.style.pointerEvents = "none";
        host.appendChild(ghost);
        const all = ghost.querySelectorAll<HTMLElement>("*");
        scrolled.forEach(([i, top, left]) => all[i]?.scrollTo(left, top));
        const done = () => ghost.remove();
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: "ease-out", fill: "forwards" });
        window.setTimeout(done, LEAVE_MS);
      });
    };
  }, []);
}

/** The plain words of a node, for telling a subtitle that only repeats the path. */
export const wordsOf = (n: React.ReactNode): string =>
  typeof n === "string" || typeof n === "number"
    ? String(n)
    : Array.isArray(n)
      ? n.map(wordsOf).join("")
      : React.isValidElement<{ children?: React.ReactNode }>(n)
        ? wordsOf(n.props.children)
        : "";

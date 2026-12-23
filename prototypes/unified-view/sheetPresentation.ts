import * as React from "react";

/* DETAIL PAGE VIEW (Pavan, 2026-11-08) — how every record's detail page
   opens, in every module: full page (default — Yash, 2026-12-24, from the
   PM; to raise with Pavan, IX-92), side sheet, or modal. Full
   page takes the content area, the menu staying (2026-12-22), never a new tab. One choice for the whole
   app, on Settings in the account menu, kept in the browser. */
export type SheetPresentation = "sheet" | "modal" | "full";

export const PRESENTATION_LABEL: Record<SheetPresentation, string> = {
  full: "Full page",
  sheet: "Side sheet",
  modal: "Modal",
};

/* A NEW KEY with the new default, so a browser that kept Side sheet opens on Full page. */
const KEY = "fp-information-page-view";
const listeners = new Set<() => void>();
let current: SheetPresentation | null = null;

function read(): SheetPresentation {
  try {
    const v = localStorage.getItem(KEY);
    return v === "modal" || v === "sheet" ? v : "full";
  } catch {
    return "full";
  }
}

export function setSheetPresentation(value: SheetPresentation) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* private window — the choice lasts this page only */
  }
  current = value;
  listeners.forEach((l) => l());
}

export function useSheetPresentation(): SheetPresentation {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (current ??= read())
  );
}

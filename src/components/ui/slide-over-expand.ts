import { useSyncExternalStore } from "react";

/**
 * Whether the side panels are spread over the whole window, as a record read or
 * written at length asks for: one state for every panel, kept from a record to
 * the next, given up once the last panel is closed.
 *
 * The address says it too (`full=1`), written by the shell (`PanelExpandUrl`):
 * a reload, a link shared and a new tab open the panel spread, and Back and
 * Forward bring back what their address says.
 */

function fromAddress(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("full") === "1";
  } catch {
    return false;
  }
}

let expanded = fromAddress();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPanelsExpanded(next: boolean): void {
  if (next === expanded) return;
  expanded = next;
  for (const listener of listeners) listener();
}

/** Whether the panels are spread over the window. */
export function usePanelsExpanded(): boolean {
  return useSyncExternalStore(subscribe, () => expanded);
}

/**
 * A panel replaced by another closes just before the other opens: the panels are
 * only all closed once none opened this soon after.
 */
const SWAP_MS = 250;
let closing: ReturnType<typeof setTimeout> | undefined;

/** Called with the count of open panels each time it changes (`slide-over-open.ts`). */
export function panelsOpen(count: number): void {
  if (closing !== undefined) {
    clearTimeout(closing);
    closing = undefined;
  }
  if (count > 0) return;
  closing = setTimeout(() => {
    closing = undefined;
    setPanelsExpanded(false);
  }, SWAP_MS);
}

/** The address of what is shown, its panel spread: opened in a new tab. */
export function expandedHref(): string {
  const url = new URL(window.location.href);
  url.searchParams.set("full", "1");
  return `${url.pathname}${url.search}${url.hash}`;
}

// Back and Forward: the address they bring back says whether the panels are spread.
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    setPanelsExpanded(fromAddress());
  });
}

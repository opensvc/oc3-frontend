import { useSyncExternalStore } from "react";

/**
 * The width under which the interface takes its phone layout: the menu in a
 * drawer, a tab bar at the foot, the top bar reduced to its icons. The `md`
 * breakpoint of the styles.
 */
export const NARROW_QUERY = "(max-width: 767.98px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const list = window.matchMedia(NARROW_QUERY);
  list.addEventListener("change", onChange);
  return () => {
    list.removeEventListener("change", onChange);
  };
}

function snapshot(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches;
}

/** Whether the window is a phone's: narrower than the `md` breakpoint. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

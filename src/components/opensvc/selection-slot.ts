import { useSyncExternalStore } from "react";

/**
 * The place, in the selection bar a list shows on a phone at the foot of the
 * screen, where the actions menu of the page puts its button: the list and the
 * menu are siblings in the pages, the list registers the place, the menu reads
 * it.
 */
let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function setSelectionSlot(element: HTMLElement | null): void {
  if (slot === element) return;
  slot = element;
  for (const listener of listeners) listener();
}

export function useSelectionSlot(): HTMLElement | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => slot,
    () => null,
  );
}

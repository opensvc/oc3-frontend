import { createContext, useContext } from "react";

/**
 * What a panel offers what it holds, on a phone: the bar at its foot, where the
 * actions of its record go, and the sheet of its other buttons. Null outside a
 * panel, and on a desktop.
 */
export interface PanelSlots {
  footer: HTMLElement | null;
  more: HTMLElement | null;
}

export const PanelContext = createContext<PanelSlots | null>(null);

/** The slots of the panel around, or null outside one. */
export function usePanelSlots(): PanelSlots | null {
  return useContext(PanelContext);
}

/**
 * True in the actions of the title of a panel: the actions menu of the record,
 * which goes to the foot of the panel on a phone.
 */
export const InPanelTitleContext = createContext(false);

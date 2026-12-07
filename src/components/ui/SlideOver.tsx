import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ArrowLeftIcon, CloseIcon, CollapseIcon, ExpandIcon, MoreIcon, NewTabIcon } from "./icons";
import { DirtyFormsContext } from "./use-report-dirty";
import { RESIZE_VISIBLE, RESIZED_WIDTH } from "./slide-over-layout";
import { useShortcut } from "@/lib/shortcuts";
import { expandedHref, setPanelsExpanded, usePanelsExpanded } from "./slide-over-expand";
import { panelOpened } from "./slide-over-open";
import { leaveWidth, takeOverWidth } from "./slide-over-resize";
import {
  contentFloor,
  DEFAULT_WIDTH,
  MIN_WIDTH,
  PANEL_MIN_WIDTH_ATTR,
  setPanelWidth,
  usePanelWidth,
  widthToFit,
} from "./slide-over-width";
import { MODAL_BACKDROP } from "./Modal";
import { useTranslation } from "react-i18next";
import { useNarrow } from "@/lib/use-narrow";
import { BottomSheet } from "./BottomSheet";
import { PanelContext } from "./panel-context";

/**
 * Side panel sliding in from the right edge of the window.
 *
 * Not modal: the table stays readable and usable while it is open. It stays mounted
 * at all times so that entering and leaving are animated; closed, `inert` takes it
 * out of the keyboard path and away from assistive technologies. The animation is
 * neutralised by the global prefers-reduced-motion rule.
 */
/**
 * What answers a click and therefore must not close the panel: controls and fields,
 * anything carrying a role or a keyboard shortcut, and tables, whose rows open their
 * own panel; and the dock of the assistant floating over the page
 * (`data-assistant-dock`), moved, sized or read, the record under it staying open.
 */
const INTERACTIVE =
  'a, button, input, select, textarea, label, summary, details, table, [role="dialog"], [role="button"], [role="menu"], [role="menuitem"], [role="tab"], [role="listbox"], [role="option"], [role="combobox"], [tabindex], [data-assistant-dock]';

/** Pixels an arrow key moves the left edge by. */
const KEY_STEP = 32;

/**
 * Wait before measuring whether the content fits: past the easing of the width
 * from the previous panel (`slide-over-resize.ts`), and once a burst of changes to
 * the content has settled.
 */
const FIT_DELAY_MS = 300;

/** Maximum widths, written out in full: Tailwind does not see names built at runtime. */
const SIZES = { default: "max-w-xl", wide: "max-w-3xl", wider: "max-w-4xl" } as const;

export function SlideOver({
  open,
  title,
  onClose,
  closeLabel,
  leading,
  subheader,
  size = "default",
  closeOnOutsideClick = true,
  actions,
  heading,
  reopenable = false,
  resizeLabel,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel: string;
  /** Visual placed before the title, for example the object kind icon. */
  leading?: ReactNode;
  /** Strip fixed under the title, outside the scroll: tabs, for instance. */
  subheader?: ReactNode;
  /**
   * Width of the drawer: "wide" for content made of lists rather than properties,
   * "wider" for a drawer whose tab bar lists many kinds of related data.
   */
  size?: "default" | "wide" | "wider";
  /**
   * Whether a click beside the drawer closes it. A drawer holding a form closes on
   * it unless the form holds an entry not saved yet, which the click would drop:
   * the drawer passes `!unsaved`, or the form, deeper, tells it with
   * `useReportDirty`. Creating or editing, an untouched form closes like the others.
   */
  closeOnOutsideClick?: boolean;
  /** Buttons of the header, before the close button: the bookmark button, say. */
  actions?: ReactNode;
  /**
   * Content of the header in place of `leading` and the plain title, when the title
   * says more than a name. It must hold the panel's heading; `title` still names
   * the dialog.
   */
  heading?: ReactNode;
  /**
   * A record panel, which the "p" key reopens (`PanelAnchor`) and puts away: a form
   * being filled is not closed by a stray key.
   */
  reopenable?: boolean;
  /**
   * Name of the handle on the inner edge — the left one of a panel on the right —
   * which makes the panel resizable: dragged
   * with the mouse, or moved with the arrow keys once focused; a double-click, or
   * Enter, gives the default width back. The handle is the left edge of the whole
   * panel. It does not get narrower than its content
   * allows without a horizontal scrollbar (`contentFloor`). The width is kept for every panel of the
   * same `size` (`slide-over-width.ts`). Without a name, no handle.
   */
  resizeLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  // Spread over the whole window, as every panel then is (`slide-over-expand.ts`):
  // its width is the window's, its handle gone.
  const expanded = usePanelsExpanded();
  // On a phone, the actions of the record go to a bar at the foot of the panel,
  // and the other buttons of the header to a sheet its "more" button opens: the
  // header keeps one line, back and the title.
  const narrow = useNarrow();
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [more, setMore] = useState<HTMLDivElement | null>(null);
  const [moreBody, setMoreBody] = useState<HTMLDivElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  useEffect(() => {
    if (moreBody === null) return;
    // Whether the sheet holds a button: what the title puts there comes and goes.
    const check = () => {
      setHasMore(moreBody.querySelector("a, button, input, select") !== null);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(moreBody, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, [moreBody]);
  const slots = useMemo(() => (narrow ? { footer, more } : null), [narrow, footer, more]);
  const panel = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const mounted = useRef(false);
  const chosen = usePanelWidth(size);
  // The width the content of the record on display asked for, when wider than the
  // width chosen or the default one: not kept, and forgotten with the record.
  const record = `${String(open)}:${title}`;
  const [fit, setFit] = useState<{ record: string; width: number } | null>(null);
  const fitted = fit?.record === record ? fit.width : undefined;
  const width = fitted === undefined ? chosen : Math.max(chosen ?? DEFAULT_WIDTH[size], fitted);
  // While the edge is dragged: the narrowest the content allows, measured once as
  // the drag starts.
  const dragFloor = useRef<number | null>(null);
  // The forms of the panel holding an entry not saved yet (`useReportDirty`): a
  // click beside the panel would drop it, so it does not close it.
  const [dirtyForms, setDirtyForms] = useState<ReadonlySet<symbol>>(() => new Set());
  const reportDirty = useCallback((form: symbol, dirty: boolean) => {
    setDirtyForms((previous) => {
      if (previous.has(form) === dirty) return previous;
      const next = new Set(previous);
      if (dirty) next.add(form);
      else next.delete(form);
      return next;
    });
  }, []);
  const closesOnOutsideClick = closeOnOutsideClick && dirtyForms.size === 0;

  /** The edge follows the pointer: the panel is anchored to its edge of the window. */
  function onHandlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragFloor.current === null) return;
    const reach = window.innerWidth - event.clientX;
    setPanelWidth(size, reach, false, dragFloor.current);
  }

  function onHandlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    // No text selection in the page under the pointer while dragging.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragFloor.current = main.current === null ? MIN_WIDTH : contentFloor(main.current);
    takeOverFit();
  }

  function onHandlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragFloor.current === null) return;
    dragFloor.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    // Kept only if the pointer moved: a plain click on the edge changes nothing.
    if (chosen !== undefined) setPanelWidth(size, chosen);
  }

  /**
   * The user takes the width in hand: the one the content asked for becomes the
   * width chosen, from which the edge moves, and no longer holds the panel open.
   */
  function takeOverFit() {
    if (fitted === undefined || width === undefined) return;
    setPanelWidth(size, width, false);
    setFit(null);
  }

  function onHandleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      setFit(null);
      setPanelWidth(size, undefined);
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const element = main.current;
    if (element === null) return;
    const current = element.getBoundingClientRect().width;
    // The arrow pointing away from the panel's edge of the window widens it.
    const widens = event.key === "ArrowLeft";
    setPanelWidth(size, current + (widens ? KEY_STEP : -KEY_STEP), true, contentFloor(element));
    setFit(null);
  }

  // Widens the panel when its content does not fit: a width chosen on a
  // record with little to show would otherwise squeeze the next one. Measured once
  // the panel has settled, then each time its content changes — data arriving,
  // another tab. The panel only grows while the same record is on display: it does
  // not shrink back under a tab with less to show.
  useEffect(() => {
    const zone = main.current;
    if (!open || resizeLabel === undefined || zone === null) return;
    let timer: number | undefined;
    const measure = () => {
      const needed = widthToFit(zone);
      if (needed === null) return;
      setFit((previous) =>
        previous?.record === record && previous.width >= needed
          ? previous
          : { record, width: needed },
      );
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, FIT_DELAY_MS);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    // The widths an element declares (`PANEL_MIN_WIDTH_ATTR`) as well as the content.
    observer.observe(zone, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [PANEL_MIN_WIDTH_ATTR],
    });
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [open, record, resizeLabel]);

  // A panel mounted open in place of another of a different width eases from that
  // width to its own (`slide-over-resize.ts`); a panel that closes leaves its width.
  useLayoutEffect(() => {
    const element = panel.current;
    const onMount = !mounted.current;
    mounted.current = true;
    if (!open || element === null) return;
    if (onMount) takeOverWidth(element);
    return () => {
      leaveWidth(element);
    };
  }, [open]);

  // "p" opens the record panel from the keyboard (`PanelAnchor`) and puts it away again.
  useShortcut("p", () => {
    if (!open || !reopenable) return false;
    onClose();
    return true;
  });

  // "f" spreads the panel over the window and gives it its side back, as the
  // button of its header: not on a phone, where the panel is the whole screen.
  // With several panels open, one answers for all: they are spread together.
  useShortcut("f", () => {
    if (!open || narrow) return false;
    setPanelsExpanded(!expanded);
    return true;
  });

  // Counted among the open panels, for what only shows when none is.
  useEffect(() => (open ? panelOpened() : undefined), [open]);

  useEffect(() => {
    if (open) {
      // Remembers the triggering element to give it the focus back on closing.
      opener.current = document.activeElement;
      panel.current?.focus();
      return;
    }
    if (opener.current instanceof HTMLElement && document.contains(opener.current)) {
      opener.current.focus();
      opener.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  // Clicking beside it closes, as one puts down a record just read. Only inert
  // backgrounds count: a click on a control or on a list row does what it says, and
  // closing on top of that would feel like having missed the target.
  useEffect(() => {
    if (!open || !closesOnOutsideClick) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (panel.current?.contains(target) === true) return;
      if (target.closest(INTERACTIVE) !== null) return;
      // The backdrop of a modal opened from the panel closes the modal only.
      if (target.closest(MODAL_BACKDROP) !== null) return;
      // An entry in progress in the panel — an attribute being edited — counts as a
      // form: it is not cleared by a click beside it.
      const focused = document.activeElement;
      if (
        focused instanceof HTMLElement &&
        panel.current?.contains(focused) === true &&
        focused.matches("input, select, textarea")
      )
        return;
      onClose();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, onClose, closesOnOutsideClick]);

  return (
    <PanelContext.Provider value={slots}>
      <div
        ref={panel}
        role="dialog"
        aria-label={title}
        aria-modal="false"
        tabIndex={-1}
        inert={!open}
        style={
          width === undefined
            ? undefined
            : ({ "--panel-width": `${String(width)}px` } as CSSProperties)
        }
        // As wide as its content, within the window; below the top bar on screen
        // (`--app-top`, kept by the shell), the whole height without one. It takes
        // the focus on opening, for the keyboard to go on in it, without the ring:
        // the panel showing is what tells it, the controls in it keep theirs.
        // On a phone, the whole screen between the top bar and the tab bar.
        className={`fixed top-[var(--app-top,0px)] right-0 bottom-0 z-10 flex max-w-full border-l border-line bg-surface-raised shadow-lg transition-transform duration-200 ease-out outline-none max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-md:border-0 max-md:shadow-none ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div
          ref={main}
          className={`flex w-screen min-w-0 ${
            expanded
              ? "max-w-none"
              : `${SIZES[size]} ${width === undefined ? "" : RESIZED_WIDTH[size]}`
          } flex-col`}
        >
          {/* On a phone: back first, the title the whole line, the actions on a
            second one, scrolling sideways when they do not fit. */}
          <div className="flex items-center gap-2 border-b border-line px-3 py-2 max-md:flex-wrap max-md:gap-y-1.5 max-md:px-2">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-(--radius-control) text-ink-muted hover:text-ink md:hidden"
            >
              <ArrowLeftIcon className="h-5 w-5" />
              <span className="sr-only">{closeLabel}</span>
            </button>
            {heading ?? (
              <>
                {leading}
                <h2 className="truncate text-title font-semibold">{title}</h2>
              </>
            )}
            {narrow ? (
              hasMore && (
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => {
                    setMoreOpen(true);
                  }}
                  className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-(--radius-control) text-ink-muted hover:text-ink"
                >
                  <MoreIcon className="h-5 w-5" />
                  <span className="sr-only">{t("mobile.more")}</span>
                </button>
              )
            ) : (
              <div className="ml-auto flex items-center gap-2">{actions}</div>
            )}
            {/* A record panel, which its address opens again: in a new tab, spread,
              beside another to compare with or copy from. On a phone a panel is
              the whole screen already. */}
            {reopenable && (
              <a
                href={expandedHref()}
                target="_blank"
                rel="noopener"
                title={t("panelExpand.newTab")}
                data-panel-new-tab=""
                className="hidden h-7 w-7 items-center justify-center rounded-(--radius-control) border border-line text-ink-muted hover:text-ink md:flex"
              >
                <NewTabIcon />
                <span className="sr-only">{t("panelExpand.newTab")}</span>
              </a>
            )}
            <button
              type="button"
              aria-pressed={expanded}
              aria-keyshortcuts="f"
              title={`${expanded ? t("panelExpand.collapse") : t("panelExpand.expand")} (f)`}
              data-panel-expand=""
              onClick={() => {
                setPanelsExpanded(!expanded);
              }}
              className="hidden h-7 w-7 items-center justify-center rounded-(--radius-control) border border-line text-ink-muted hover:text-ink md:flex"
            >
              {expanded ? <CollapseIcon /> : <ExpandIcon />}
              <span className="sr-only">
                {expanded ? t("panelExpand.collapse") : t("panelExpand.expand")}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title={closeLabel}
              className="hidden h-7 w-7 items-center justify-center rounded-(--radius-control) border border-line text-ink-muted hover:text-ink md:flex"
            >
              <CloseIcon />
              <span className="sr-only">{closeLabel}</span>
            </button>
          </div>
          {subheader}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <DirtyFormsContext.Provider value={reportDirty}>{children}</DirtyFormsContext.Provider>
          </div>
          {narrow && (
            <>
              {/* The actions of the record, put here by its actions menu. */}
              <div
                ref={setFooter}
                className="flex items-center gap-2 border-t border-line bg-surface-raised p-2 empty:hidden"
              />
              <BottomSheet
                keepMounted
                open={open && moreOpen}
                title={title}
                onClose={() => {
                  setMoreOpen(false);
                }}
              >
                <div
                  ref={setMoreBody}
                  className="flex flex-col items-start gap-3 p-3 [&_a]:min-h-11 [&_button]:min-h-11"
                >
                  {actions}
                  <div ref={setMore} className="contents" />
                </div>
              </BottomSheet>
            </>
          )}
        </div>
        {open && resizeLabel !== undefined && !expanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={resizeLabel}
            aria-valuenow={width ?? DEFAULT_WIDTH[size]}
            aria-valuemin={MIN_WIDTH}
            title={resizeLabel}
            tabIndex={0}
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            onDoubleClick={() => {
              setFit(null);
              setPanelWidth(size, undefined);
            }}
            onKeyDown={onHandleKeyDown}
            className={`absolute inset-y-0 left-0 z-10 w-2 -translate-x-1/2 cursor-col-resize touch-none outline-none hover:bg-accent/40 focus-visible:bg-accent/40 active:bg-accent/60 ${RESIZE_VISIBLE[size]}`}
          />
        )}
      </div>
    </PanelContext.Provider>
  );
}

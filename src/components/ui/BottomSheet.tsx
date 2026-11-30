import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeftIcon, CloseIcon } from "./icons";

/**
 * A sheet rising from the foot of a phone screen, over a dimmed page: its title,
 * back when it has a previous step, close, and what it holds, scrolling. In the
 * body of the document, whatever opens it: a panel, transformed, would otherwise
 * contain it. Escape goes back a step, or closes; a tap on the page closes.
 *
 * `keepMounted` keeps what it holds mounted while closed, hidden: what it holds
 * may then be on display elsewhere through a portal of its own.
 */
export function BottomSheet({
  open,
  title,
  onClose,
  onBack,
  keepMounted = false,
  children,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  /** The previous step, when there is one: the sheet then offers back. */
  onBack?: () => void;
  keepMounted?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const sheet = useRef<HTMLDivElement>(null);
  // Opened, the sheet takes the focus, without opening the keyboard of the phone.
  useEffect(() => {
    if (open) sheet.current?.focus();
  }, [open]);
  // Escape goes back a step, or closes, wherever the focus is — the button of a
  // step gone takes it along — and goes no further: the panel under the sheet
  // closes on Escape too.
  const back = useRef(onBack);
  const close = useRef(onClose);
  back.current = onBack;
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (back.current === undefined) close.current();
      else back.current();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);
  if (!open && !keepMounted) return null;
  return createPortal(
    <div className={open ? "fixed inset-0 z-50" : "hidden"}>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-ink/30"
      />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-(--radius-panel) border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] shadow-xl outline-none"
      >
        <div className="flex min-h-12 items-center gap-1 border-b border-line px-2 py-1">
          {onBack !== undefined && (
            <button
              type="button"
              onClick={onBack}
              className="flex h-10 w-10 shrink-0 items-center justify-center text-ink-muted hover:text-ink"
            >
              <ArrowLeftIcon className="h-5 w-5" />
              <span className="sr-only">{t("mobile.back")}</span>
            </button>
          )}
          <div className="min-w-0 flex-1 px-1 font-semibold">{title}</div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center text-ink-muted hover:text-ink"
          >
            <CloseIcon />
            <span className="sr-only">{t("mobile.close")}</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

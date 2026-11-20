import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "@/lib/format";
import { BMC_STATE_CLASS, type BmcState, type NodeFieldSource } from "./bmc-api";

export const INPUT = "h-8 w-full rounded-(--radius-control) border border-line bg-surface px-2";
export const SELECT = "h-7 rounded-(--radius-control) border border-line bg-surface px-2";
export const BUTTON =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) border border-line bg-surface px-2.5 hover:border-line-strong disabled:opacity-40";
export const PRIMARY =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
export const TABLE =
  "overflow-x-auto rounded-(--radius-panel) border border-line bg-surface-raised";
export const TH = "px-3 py-1.5 font-medium whitespace-nowrap";
export const TD = "px-3 py-1.5";

/**
 * The state of the last collect of a BMC, its error in the tooltip: the reason
 * the poller could not read it, or why its serial is not the one of its node.
 */
export function BmcStateBadge({ state, error }: { state: BmcState; error?: string }) {
  const { t } = useTranslation();
  const detail = error === undefined || error === "" ? t(`bmc.stateHint.${state}`) : error;
  return (
    <span
      title={detail}
      className={`inline-block rounded-full px-2 whitespace-nowrap ${BMC_STATE_CLASS[state]}`}
    >
      {t(`bmc.state.${state}`)}
    </span>
  );
}

/** A labelled field of a form, its hint under it. */
export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block font-medium" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint !== undefined && <p className="mt-1 text-ink-muted">{hint}</p>}
    </div>
  );
}

export function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="text-state-down">
      ■ {message}
    </p>
  );
}

/**
 * Who wrote a node property last, next to its value: a small muted mark, the
 * address of the BMC or the user and the date in its tooltip. Discreet, since
 * every property listed carries one.
 */
export function FieldSourceBadge({ source }: { source: NodeFieldSource }) {
  const { t } = useTranslation();
  const when = formatDateTime(source.updated);
  const title =
    source.detail === ""
      ? t(`bmc.source.hint.${source.source}`, { date: when })
      : t(`bmc.source.hintDetail.${source.source}`, { detail: source.detail, date: when });
  return (
    <span
      title={title}
      aria-label={title}
      className="shrink-0 rounded-sm border border-line/70 px-1 text-[0.7rem] leading-4 text-ink-muted"
    >
      {t(`bmc.source.${source.source}`)}
    </span>
  );
}

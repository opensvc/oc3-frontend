import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { SlideOver } from "@/components/ui/SlideOver";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { formatDateTime } from "@/lib/format";
import {
  BMC_STATE_CLASS,
  bmcDegraded,
  bmcHealthClass,
  type BmcHealth,
  type BmcState,
  type NodeFieldSource,
} from "./bmc-api";

export const INPUT = "h-8 w-full rounded-(--radius-control) border border-line bg-surface px-2";
export const SELECT = "h-7 rounded-(--radius-control) border border-line bg-surface px-2";
export const BUTTON =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) border border-line bg-surface px-2.5 hover:border-line-strong disabled:opacity-40";
export const PRIMARY =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
export const TABLE =
  "overflow-x-auto rounded-(--radius-panel) border border-line bg-surface-raised";
export const TH = "px-2 py-1.5 font-medium whitespace-nowrap";
export const TD = "px-2 py-1.5";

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

/**
 * The worst health of the components of a server, as its BMC tells it: OK,
 * Warning, Critical, or not read yet. When it was read in the tooltip.
 */
export function BmcHealthBadge({ health, read }: { health: string; read?: string | null }) {
  const { t } = useTranslation();
  const known = health === "OK" || health === "Warning" || health === "Critical";
  const title =
    read === null || read === undefined
      ? t("bmc.healthNotRead")
      : t("bmc.healthReadAt", { date: formatDateTime(read) });
  return (
    <span
      title={title}
      className={`inline-block rounded-full px-2 whitespace-nowrap ${bmcHealthClass(health)}`}
    >
      {known ? t(`bmc.health.${health}`) : t("bmc.health.unknown")}
    </span>
  );
}

/**
 * The health of the components of a server: the degraded ones in a table, the
 * worst first as the API orders them, and all of them on demand.
 */
export function BmcHealthComponents({
  health,
  read,
}: {
  health: BmcHealth | undefined;
  read?: string | null;
}) {
  const { t } = useTranslation();
  if (health === undefined) return <p className="text-ink-muted">{t("bmc.healthNotRead")}</p>;
  const degraded = health.components.filter((c) => bmcDegraded(c.health));
  return (
    <div className="flex flex-col gap-1.5">
      {read !== null && read !== undefined && (
        <p className="text-ink-muted">
          {t("bmc.fields.last_health")} <DateTime value={read} />
        </p>
      )}
      {degraded.length === 0 ? (
        <p className="text-state-up">{t("bmc.healthAllOk", { count: health.components.length })}</p>
      ) : (
        <HealthTable components={degraded} />
      )}
      {health.components.length > degraded.length && (
        <details>
          <summary className="cursor-pointer text-ink-muted">
            {t("bmc.healthShowAll", { count: health.components.length })}
          </summary>
          <div className="mt-1">
            <HealthTable components={health.components} />
          </div>
        </details>
      )}
    </div>
  );
}

function HealthTable({ components }: { components: BmcHealth["components"] }) {
  const { t } = useTranslation();
  return (
    <table className="w-full border-collapse text-data">
      <thead>
        <tr className="border-b border-line text-left text-ink-muted">
          <th scope="col" className="py-1 pr-2 font-medium">
            {t("bmc.fields.health")}
          </th>
          <th scope="col" className="py-1 pr-2 font-medium">
            {t("bmc.fields.kind")}
          </th>
          <th scope="col" className="py-1 font-medium">
            {t("bmc.fields.component")}
          </th>
        </tr>
      </thead>
      <tbody>
        {components.map((c) => (
          <tr key={c.path} className="border-b border-line/60 align-top last:border-b-0">
            <td className="py-1 pr-2">
              <span
                className={`inline-block rounded-full px-2 whitespace-nowrap ${bmcHealthClass(c.health)}`}
              >
                {t(`bmc.health.${c.health}`, { defaultValue: c.health })}
              </span>
            </td>
            <td className="py-1 pr-2 whitespace-nowrap">
              {t(`bmc.kind.${c.kind}`, { defaultValue: c.kind })}
            </td>
            <th scope="row" className="py-1 text-left font-normal" title={c.path}>
              {c.name}
            </th>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The panel creating or changing a record of the BMC administration (a
 * discovery, a poller, a credentials profile): open while `title` is set. A
 * click beside it closes it, unless its form holds an entry not saved yet
 * (useReportDirty).
 */
export function EditPanel({
  title,
  onClose,
  children,
}: {
  title: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SlideOver
      open={title !== undefined}
      title={title ?? ""}
      leading={<ObjectIcon kind="bmc" className="h-5 w-5" />}
      onClose={onClose}
      closeLabel={t("detail.close")}
      resizeLabel={t("detail.resize")}
    >
      {children}
    </SlideOver>
  );
}

/**
 * A row of a BMC table, as those of the other lists: a click, or Enter or
 * Space when focused, opens its panel; a link, a button or a field in a cell
 * keeps its own action. The row open is marked.
 */
export function OpenRow({
  selected,
  onOpen,
  children,
}: {
  selected: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <tr
      tabIndex={0}
      aria-haspopup="dialog"
      aria-current={selected ? "true" : undefined}
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest("a, button, input, select, label") !== null
        )
          return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
      }}
      className={`h-(--row-height) cursor-pointer border-b border-line align-top last:border-b-0 hover:bg-surface-sunken focus-visible:bg-surface-sunken focus-visible:outline-none ${
        selected ? "bg-accent-soft" : ""
      }`}
    >
      {children}
    </tr>
  );
}

/** A property of a record in its panel: its label, its value. */
export function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

/**
 * The actions of a record in its panel: its change, and its deletion,
 * confirmed, at the foot.
 */
export function RecordActions({
  onEdit,
  deleteQuestion,
  deleting,
  onDelete,
  error,
  children,
}: {
  onEdit: () => void;
  deleteQuestion: string;
  deleting: boolean;
  onDelete: () => void;
  error?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {children}
        <button type="button" onClick={onEdit} className={BUTTON}>
          {t("bmc.edit")}
        </button>
      </div>
      {error !== undefined && <ErrorLine message={error} />}
      <div className="border-t border-line pt-3">
        <ConfirmButton
          label={t("bmc.delete")}
          question={deleteQuestion}
          confirmLabel={t("detail.deleteConfirm")}
          cancelLabel={t("detail.cancel")}
          pendingLabel={t("detail.deleting")}
          pending={deleting}
          onConfirm={onDelete}
        />
      </div>
    </>
  );
}

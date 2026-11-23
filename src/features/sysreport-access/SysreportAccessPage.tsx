import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { OpenRow } from "@/components/opensvc/OpenRow";
import { Combobox } from "@/components/ui/Combobox";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { SlideOver } from "@/components/ui/SlideOver";
import { TrashIcon } from "@/components/ui/icons";
import { useReportDirty } from "@/components/ui/use-report-dirty";
import {
  AUTHORIZATIONS_KEY,
  SECURE_PATTERNS_KEY,
  createAuthorization,
  createSecurePattern,
  deleteAuthorization,
  deleteSecurePattern,
  nameOrId,
  useAuthorizationFiltersets,
  useAuthorizationTeams,
  useAuthorizations,
  useSecurePatterns,
} from "./sysreport-access-api";

const INPUT = "h-7 w-full rounded-(--radius-control) border border-line bg-surface px-2 font-mono";
const SUBMIT =
  "h-7 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
const CELL = "px-2 py-1.5";
const ADD = "h-7 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink";

/** The state of a list read: loading, failed, empty, or its table. */
function ListState({
  query,
  empty,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: Error | null; data?: unknown[] };
  empty: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (query.isPending) return <p className="text-ink-muted">{t("list.loading")}</p>;
  if (query.isError)
    return (
      <p role="alert" className="text-state-down">
        ■ {query.error?.message}
      </p>
    );
  if (query.data === undefined || query.data.length === 0)
    return <p className="text-ink-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-(--radius-panel) border border-line bg-surface-raised">
      {children}
    </div>
  );
}

function HeaderRow({ keys }: { keys: string[] }) {
  const { t } = useTranslation();
  return (
    <thead>
      <tr className="border-b border-line text-left text-ink-muted">
        {keys.map((key) => (
          <th key={key} scope="col" className={`${CELL} font-medium whitespace-nowrap`}>
            {t(`sysreportAccess.fields.${key}`)}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/**
 * The panel of a record of the page: the form adding one, or a record shown
 * with its deletion. The records are not changed: a pattern or an
 * authorization is deleted and added again.
 */
function RecordPanel({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SlideOver
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={t("detail.close")}
      resizeLabel={t("detail.resize")}
      leading={<ObjectIcon kind="sysreportAccess" />}
    >
      {children}
    </SlideOver>
  );
}

/** A record shown in its panel, and its deletion, confirmed. */
function RecordView({
  rows,
  question,
  onDelete,
  invalidate,
  onDeleted,
}: {
  rows: [string, ReactNode][];
  question: string;
  onDelete: () => Promise<void>;
  invalidate: readonly string[];
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: onDelete,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: invalidate });
      onDeleted();
    },
  });
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {remove.isError && (
        <p role="alert" className="text-state-down">
          ■ {remove.error.message}
        </p>
      )}
      <div className="border-t border-line pt-3">
        <ConfirmButton
          label={t("sysreportAccess.delete")}
          question={question}
          confirmLabel={t("sysreportAccess.deleteConfirm")}
          cancelLabel={t("designer.cancel")}
          pendingLabel={t("sysreportAccess.deleting")}
          pending={remove.isPending}
          icon={<TrashIcon className="h-3.5 w-3.5" />}
          onConfirm={() => {
            remove.mutate();
          }}
        />
      </div>
    </div>
  );
}

/** The panel open: the creation form, or a record by id. */
type Open = "new" | number | undefined;

/** The secure patterns: the files only the managers and the node responsibles see. */
function SecurePatterns() {
  const { t } = useTranslation();
  const id = useId();
  const patterns = useSecurePatterns();
  const [open, setOpen] = useState<Open>();
  const current = patterns.data?.find((row) => row.id === open);
  const close = () => {
    setOpen(undefined);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="mb-6 max-w-4xl">
      <div className="mb-1 flex items-center gap-3">
        <h2 id={`${id}-title`} className="font-semibold">
          {t("sysreportAccess.secure.title")}
        </h2>
        <button
          type="button"
          onClick={() => {
            setOpen("new");
          }}
          className={ADD}
        >
          {t("sysreportAccess.secure.new")}
        </button>
      </div>
      <p className="mb-3 text-ink-muted">{t("sysreportAccess.secure.intro")}</p>
      <ListState query={patterns} empty={t("sysreportAccess.secure.empty")}>
        <table className="w-full border-collapse text-data">
          <caption className="sr-only">{t("sysreportAccess.secure.title")}</caption>
          <HeaderRow keys={["pattern"]} />
          <tbody>
            {(patterns.data ?? []).map((row) => (
              <OpenRow
                key={row.id}
                selected={row.id === open}
                onOpen={() => {
                  setOpen(row.id);
                }}
              >
                <td className={CELL}>
                  <code className="whitespace-pre">{row.pattern}</code>
                </td>
              </OpenRow>
            ))}
          </tbody>
        </table>
      </ListState>
      <RecordPanel
        open={open === "new" || current !== undefined}
        title={open === "new" ? t("sysreportAccess.secure.new") : t("sysreportAccess.secure.one")}
        onClose={close}
      >
        {open === "new" ? (
          <SecurePatternForm onDone={close} />
        ) : current !== undefined ? (
          <RecordView
            rows={[
              [
                t("sysreportAccess.fields.pattern"),
                <code key="p" className="whitespace-pre">
                  {current.pattern}
                </code>,
              ],
            ]}
            question={t("sysreportAccess.secure.deleteQuestion", { pattern: current.pattern })}
            onDelete={() => deleteSecurePattern(current.id ?? 0)}
            invalidate={SECURE_PATTERNS_KEY}
            onDeleted={close}
          />
        ) : null}
      </RecordPanel>
    </section>
  );
}

function SecurePatternForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const [pattern, setPattern] = useState("");
  useReportDirty(pattern !== "");
  const create = useMutation({
    mutationFn: () => createSecurePattern(pattern),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SECURE_PATTERNS_KEY });
      onDone();
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${id}-pattern`} className="mb-1 block font-medium">
          {t("sysreportAccess.fields.pattern")}
        </label>
        <input
          id={`${id}-pattern`}
          autoFocus
          value={pattern}
          onChange={(event) => {
            setPattern(event.target.value);
          }}
          placeholder=".*/etc/shadow"
          className={INPUT}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {create.isError && (
        <p role="alert" className="text-state-down">
          ■ {create.error.message}
        </p>
      )}
      <div>
        <button
          type="submit"
          disabled={create.isPending || pattern.trim() === ""}
          className={SUBMIT}
        >
          {create.isPending ? t("sysreportAccess.adding") : t("sysreportAccess.add")}
        </button>
      </div>
    </form>
  );
}

/** The authorizations: a team sees the sensitive files of the nodes of a filterset. */
function Authorizations() {
  const { t } = useTranslation();
  const id = useId();
  const authorizations = useAuthorizations();
  const [open, setOpen] = useState<Open>();
  const current = authorizations.data?.find((row) => row.id === open);
  const close = () => {
    setOpen(undefined);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="mb-6 max-w-4xl">
      <div className="mb-1 flex items-center gap-3">
        <h2 id={`${id}-title`} className="font-semibold">
          {t("sysreportAccess.allow.title")}
        </h2>
        <button
          type="button"
          onClick={() => {
            setOpen("new");
          }}
          className={ADD}
        >
          {t("sysreportAccess.allow.new")}
        </button>
      </div>
      <p className="mb-3 text-ink-muted">{t("sysreportAccess.allow.intro")}</p>
      <ListState query={authorizations} empty={t("sysreportAccess.allow.empty")}>
        <table className="w-full border-collapse text-data">
          <caption className="sr-only">{t("sysreportAccess.allow.title")}</caption>
          <HeaderRow keys={["group_name", "fset_name", "pattern"]} />
          <tbody>
            {(authorizations.data ?? []).map((row) => (
              <OpenRow
                key={row.id}
                selected={row.id === open}
                onOpen={() => {
                  setOpen(row.id);
                }}
              >
                <td className={CELL}>{nameOrId(row.group_name, row.group_id)}</td>
                <td className={CELL}>{nameOrId(row.fset_name, row.fset_id)}</td>
                <td className={CELL}>
                  <code className="whitespace-pre">{row.pattern}</code>
                </td>
              </OpenRow>
            ))}
          </tbody>
        </table>
      </ListState>
      <RecordPanel
        open={open === "new" || current !== undefined}
        title={open === "new" ? t("sysreportAccess.allow.new") : t("sysreportAccess.allow.one")}
        onClose={close}
      >
        {open === "new" ? (
          <AuthorizationForm onDone={close} />
        ) : current !== undefined ? (
          <RecordView
            rows={[
              [
                t("sysreportAccess.fields.group_name"),
                nameOrId(current.group_name, current.group_id),
              ],
              [t("sysreportAccess.fields.fset_name"), nameOrId(current.fset_name, current.fset_id)],
              [
                t("sysreportAccess.fields.pattern"),
                <code key="p" className="whitespace-pre">
                  {current.pattern}
                </code>,
              ],
            ]}
            question={t("sysreportAccess.allow.deleteQuestion", {
              team: nameOrId(current.group_name, current.group_id),
              filterset: nameOrId(current.fset_name, current.fset_id),
              pattern: current.pattern,
            })}
            onDelete={() => deleteAuthorization(current.id ?? 0)}
            invalidate={AUTHORIZATIONS_KEY}
            onDeleted={close}
          />
        ) : null}
      </RecordPanel>
    </section>
  );
}

function AuthorizationForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const teams = useAuthorizationTeams();
  const filtersets = useAuthorizationFiltersets();
  const [groupId, setGroupId] = useState("");
  const [fsetId, setFsetId] = useState("");
  const [pattern, setPattern] = useState("");
  useReportDirty(groupId !== "" || fsetId !== "" || pattern !== "");
  const create = useMutation({
    mutationFn: () => createAuthorization(Number(groupId), Number(fsetId), pattern),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: AUTHORIZATIONS_KEY });
      onDone();
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${id}-team`} className="mb-1 block font-medium">
          {t("sysreportAccess.fields.group_name")}
        </label>
        <Combobox
          id={`${id}-team`}
          options={(teams.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))}
          value={groupId}
          onChange={setGroupId}
          label={t("sysreportAccess.fields.group_name")}
          placeholder={t("sysreportAccess.allow.pickTeam")}
          emptyText={t("compEditor.noMatch")}
          className="w-full"
        />
      </div>
      <div>
        <label htmlFor={`${id}-fset`} className="mb-1 block font-medium">
          {t("sysreportAccess.fields.fset_name")}
        </label>
        <Combobox
          id={`${id}-fset`}
          options={(filtersets.data ?? []).map((f) => ({ value: String(f.id), label: f.name }))}
          value={fsetId}
          onChange={setFsetId}
          label={t("sysreportAccess.fields.fset_name")}
          placeholder={t("sysreportAccess.allow.pickFilterset")}
          emptyText={t("compEditor.noMatch")}
          className="w-full"
        />
      </div>
      <div>
        <label htmlFor={`${id}-pattern`} className="mb-1 block font-medium">
          {t("sysreportAccess.fields.pattern")}
        </label>
        <input
          id={`${id}-pattern`}
          value={pattern}
          onChange={(event) => {
            setPattern(event.target.value);
          }}
          placeholder="/etc/.*"
          className={INPUT}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {create.isError && (
        <p role="alert" className="text-state-down">
          ■ {create.error.message}
        </p>
      )}
      <div>
        <button
          type="submit"
          disabled={create.isPending || groupId === "" || fsetId === "" || pattern.trim() === ""}
          className={SUBMIT}
        >
          {create.isPending ? t("sysreportAccess.adding") : t("sysreportAccess.add")}
        </button>
      </div>
    </form>
  );
}

/**
 * Who sees the sensitive files of the sysreports: the secure patterns say which
 * files are sensitive, the authorizations which teams see them on which nodes, the
 * managers and the node responsibles seeing them all. Manager only, as the api's
 * writes. A click on a row opens it in a panel, which holds its deletion.
 */
export function SysreportAccessPage() {
  const { t } = useTranslation();
  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <ObjectIcon kind="sysreportAccess" className="h-5 w-5" />
          {t("sysreportAccess.title")}
        </h1>
      </div>
      <p className="mb-4 max-w-3xl text-ink-muted">{t("sysreportAccess.intro")}</p>
      <SecurePatterns />
      <Authorizations />
    </section>
  );
}

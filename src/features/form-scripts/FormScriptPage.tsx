import { Suspense, lazy, useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { hasPrivilege, useEffectivePrivileges } from "@/lib/api/effective-privileges";
import type { EditorLanguage } from "@/features/comp-classes/LuaEditor";
import {
  NEW_SCRIPT,
  RUNTIMES,
  SCRIPT_NAME,
  StaleScriptError,
  TIMEOUT,
  base64Size,
  createFormScript,
  deleteFormScript,
  draftOf,
  guessRuntime,
  isText,
  putFormScript,
  restoreFormScript,
  scriptTemplate,
  splitList,
  toBase64,
  useFormScript,
  useFormScriptUsage,
  type FormScriptDetail,
  type FormScriptRuntime,
  type ScriptDraft,
} from "./form-scripts-api";

// The code editor comes with this page only: the other pages do not load it.
const CodeEditor = lazy(() => import("@/features/comp-classes/LuaEditor"));

const INPUT = "h-7 rounded-(--radius-control) border border-line bg-surface px-2";
const PRIMARY =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
const CARD = "rounded-(--radius-panel) border border-line bg-surface-raised p-3";

function languageOf(runtime: FormScriptRuntime): EditorLanguage {
  return runtime === "python3" ? "python" : "shell";
}

function asError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/**
 * The page of a script of the catalog (`/form-scripts/$name`, new-script to
 * write one, ?rev=<commit> to read it as it was then): its content in a code
 * editor, a binary as its size, and beside it its manifest, the outputs
 * running it and its history. A Manager writes, restores and removes; the
 * others read.
 */
export function FormScriptPage() {
  const { t } = useTranslation();
  const { name } = useParams({ from: "/form-scripts/$name" });
  const { rev } = useSearch({ from: "/form-scripts/$name" });
  const creating = name === NEW_SCRIPT;
  const head = useFormScript(creating ? undefined : name);
  const atRev = useFormScript(creating || rev === undefined ? undefined : name, rev);
  const privileges = useEffectivePrivileges();
  const canEdit = privileges.data !== undefined && hasPrivilege(privileges.data, ["Manager"]);

  const crumb = (
    <div className="mb-1 text-data text-ink-muted">
      <Link to="/form-scripts" className="hover:underline">
        {t("formScripts.title")}
      </Link>{" "}
      ›
    </div>
  );
  const shown = rev === undefined ? head : atRev;
  if (!creating && (head.isPending || shown.isPending)) {
    return (
      <section>
        {crumb}
        <p className="text-ink-muted">{t("list.loading")}</p>
      </section>
    );
  }
  const failed = head.isError ? head.error : shown.isError ? shown.error : null;
  if (failed !== null) {
    return (
      <section>
        {crumb}
        <p role="alert" className="text-state-down">
          ■ {failed.message}
        </p>
      </section>
    );
  }
  return (
    <section className="flex flex-col">
      {crumb}
      {creating ? (
        <Editor key="new" canEdit={canEdit} />
      ) : shown.data !== undefined && head.data !== undefined ? (
        <Editor
          key={`${name}:${rev ?? ""}`}
          script={shown.data}
          current={head.data}
          atRevision={rev}
          canEdit={canEdit}
        />
      ) : null}
    </section>
  );
}

function Editor({
  script,
  current,
  atRevision,
  canEdit,
}: {
  /** The script shown, as it is or at a revision; undefined for a new one. */
  script?: FormScriptDetail;
  /** The script as it is now: the base of a change or a restore. */
  current?: FormScriptDetail;
  /** The revision asked, the script read only then. */
  atRevision?: string;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const creating = script === undefined;
  const readOnly = !canEdit || atRevision !== undefined;

  const initial: ScriptDraft = draftOf(script, scriptTemplate("sh"));
  const [name, setName] = useState(creating ? "my_script" : script.name);
  const [draft, setDraft] = useState<ScriptDraft>(initial);
  const [pending, setPending] = useState<"save" | "delete" | "restore" | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const dirty =
    !readOnly &&
    (name !== (script?.name ?? "my_script") ||
      draft.runtime !== initial.runtime ||
      draft.timeout !== initial.timeout ||
      draft.description !== initial.description ||
      draft.content !== initial.content ||
      draft.hosts !== initial.hosts ||
      draft.networks !== initial.networks ||
      draft.connectors !== initial.connectors ||
      draft.api !== initial.api ||
      draft.message !== "");
  // Leaving the page with changes not saved asks first, in the app and out of it.
  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm(t("formScripts.unsaved")),
    enableBeforeUnload: () => dirty,
  });

  // After a save, the script read again: the page holds what was saved.
  useEffect(() => {
    if (script !== undefined && !dirty) setDraft(initial);
    // Only when the script read changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script?.revision]);

  const badName = creating && !SCRIPT_NAME.test(name);
  const badTimeout = !TIMEOUT.test(draft.timeout.trim());
  const binary = draft.runtime === "binary";
  // A binary runtime holds a binary content, the others text.
  const mismatch = binary ? draft.content === "" : draft.encoding === "base64";
  const blocked = badName || badTimeout || mismatch || draft.content === "";

  function set(next: Partial<ScriptDraft>) {
    setDraft((d) => ({ ...d, ...next }));
  }

  function setRuntime(runtime: FormScriptRuntime) {
    setDraft((d) => {
      const next = { ...d, runtime };
      // The skeleton of a new script follows its runtime while untouched.
      if (creating && d.content === scriptTemplate(d.runtime)) {
        next.content = scriptTemplate(runtime);
        next.encoding = "text";
      }
      if (runtime !== "binary" && d.encoding === "base64") {
        next.content = scriptTemplate(runtime);
        next.encoding = "text";
      }
      return next;
    });
  }

  async function upload(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isText(bytes)) {
      const text = new TextDecoder().decode(bytes);
      const runtime = guessRuntime(text) ?? (draft.runtime === "binary" ? "sh" : draft.runtime);
      set({ content: text, encoding: "text", runtime });
    } else {
      set({ content: toBase64(bytes), encoding: "base64", runtime: "binary" });
    }
  }

  async function save() {
    if (readOnly || blocked || pending !== null) return;
    setPending("save");
    setError(null);
    try {
      const next =
        script === undefined || current === undefined
          ? await createFormScript(name, draft)
          : await putFormScript(script.name, current.revision, draft);
      queryClient.setQueryData(["form-scripts", next.name, ""], next);
      await queryClient.invalidateQueries({ queryKey: ["form-scripts"], exact: true });
      if (creating) {
        setDraft({ ...draft, message: "" });
        await navigate({
          to: "/form-scripts/$name",
          params: { name: next.name },
          search: {},
          replace: true,
          ignoreBlocker: true,
        });
      } else {
        setDraft(draftOf(next, ""));
      }
    } catch (e) {
      setError(asError(e));
    } finally {
      setPending(null);
    }
  }

  function remove() {
    if (current === undefined) return;
    setPending("delete");
    setError(null);
    deleteFormScript(current.name, current.revision)
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ["form-scripts"] });
        await navigate({ to: "/form-scripts", ignoreBlocker: true });
      })
      .catch((e: unknown) => {
        setError(asError(e));
      })
      .finally(() => {
        setPending(null);
      });
  }

  function restore(revision: string) {
    if (current === undefined) return;
    setPending("restore");
    setError(null);
    restoreFormScript(current.name, revision, current.revision)
      .then(async (next) => {
        queryClient.setQueryData(["form-scripts", next.name, ""], next);
        await queryClient.invalidateQueries({ queryKey: ["form-scripts"], exact: true });
        await navigate({
          to: "/form-scripts/$name",
          params: { name: next.name },
          search: {},
          ignoreBlocker: true,
        });
      })
      .catch((e: unknown) => {
        setError(asError(e));
      })
      .finally(() => {
        setPending(null);
      });
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <ObjectIcon kind="form" className="h-5 w-5" />
          {creating ? (
            <>
              <label htmlFor={`${id}-name`} className="sr-only">
                {t("formScripts.fields.name")}
              </label>
              <input
                id={`${id}-name`}
                value={name}
                onChange={(event) => {
                  setName(event.target.value.trim());
                }}
                autoComplete="off"
                spellCheck={false}
                className={`${INPUT} w-64 font-mono text-ui font-normal`}
              />
            </>
          ) : (
            <span className="font-mono">{script.name}</span>
          )}
        </h1>
        {creating && (
          <span className="rounded-full bg-surface-sunken px-2 text-data text-ink-muted">
            {t("formScripts.form.new")}
          </span>
        )}
        {dirty && <span className="text-data text-state-warn">{t("formScripts.modified")}</span>}
        <span className="flex-1" />
        {canEdit && atRevision === undefined && current !== undefined && (
          <ConfirmButton
            label={t("formScripts.delete")}
            question={t("formScripts.deleteQuestion", { name: current.name })}
            confirmLabel={t("formScripts.delete")}
            cancelLabel={t("detail.cancel")}
            pendingLabel={t("formScripts.deleting")}
            pending={pending === "delete"}
            onConfirm={remove}
          />
        )}
        {!readOnly && (
          <button
            type="button"
            className={PRIMARY}
            disabled={blocked || pending !== null || (!creating && !dirty)}
            onClick={() => {
              void save();
            }}
          >
            {pending === "save"
              ? t("formScripts.saving")
              : creating
                ? t("formScripts.create")
                : t("formScripts.save")}
          </button>
        )}
      </div>
      {atRevision !== undefined && script !== undefined && current !== undefined && (
        <div className={`${CARD} mb-2 flex flex-wrap items-center gap-3`}>
          <span>
            {t("formScripts.atRevision", { revision: atRevision.slice(0, 12) })}
            {script.revision !== current.revision ? "" : ` ${t("formScripts.isCurrent")}`}
          </span>
          <Link
            to="/form-scripts/$name"
            params={{ name: script.name }}
            search={{}}
            className="text-accent hover:underline"
          >
            {t("formScripts.backToCurrent")}
          </Link>
          {canEdit && script.revision !== current.revision && (
            <ConfirmButton
              label={t("formScripts.restore")}
              question={t("formScripts.restoreQuestion", {
                name: script.name,
                revision: atRevision.slice(0, 12),
              })}
              confirmLabel={t("formScripts.restore")}
              cancelLabel={t("detail.cancel")}
              pendingLabel={t("formScripts.restoring")}
              pending={pending === "restore"}
              onConfirm={() => {
                restore(atRevision);
              }}
            />
          )}
        </div>
      )}
      {badName && (
        <p className="mb-2 text-state-warn">
          <span aria-hidden="true">▲</span> {t("formScripts.form.badName")}
        </p>
      )}
      {error !== null && (
        <div role="alert" className="mb-2 text-state-down">
          ■ {error.message}
          {error instanceof StaleScriptError && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                void queryClient.invalidateQueries({ queryKey: ["form-scripts", name] });
              }}
              className="ml-2 text-accent hover:underline"
            >
              {t("formScripts.reload")}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-1">
          {binary || draft.encoding === "base64" ? (
            <div className={CARD}>
              <p>
                {draft.content === ""
                  ? t("formScripts.binary.none")
                  : t("formScripts.binary.size", { size: base64Size(draft.content) })}
              </p>
              {!readOnly && (
                <p className="mt-1 text-data text-ink-muted">{t("formScripts.binary.hint")}</p>
              )}
            </div>
          ) : (
            // The height of the window, less the header of the page: the content scrolls, not the page.
            <div className="h-[calc(100vh-11rem)] min-h-96 overflow-hidden rounded-(--radius-control) border border-line">
              <Suspense fallback={<p className="p-3 text-ink-muted">{t("list.loading")}</p>}>
                <CodeEditor
                  value={draft.content}
                  onChange={(content) => {
                    set({ content });
                  }}
                  onSave={() => {
                    void save();
                  }}
                  readOnly={readOnly}
                  label={t("formScripts.fields.content")}
                  language={languageOf(draft.runtime)}
                />
              </Suspense>
            </div>
          )}
          {!readOnly && (
            <label className="mt-1 flex items-center gap-2 text-data text-ink-muted">
              {binary ? t("formScripts.binary.upload") : t("formScripts.upload")}
              <input
                type="file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file !== undefined) void upload(file);
                  event.target.value = "";
                }}
              />
            </label>
          )}
          {/* at a revision, its banner says it is read only */}
          {(!canEdit || atRevision === undefined) && (
            <p className="text-data text-ink-muted">
              {canEdit ? t("formScripts.editorHint") : t("formScripts.readOnlyHint")}
            </p>
          )}
        </div>

        <aside className="flex flex-col gap-3">
          <div className={CARD}>
            <div className="grid grid-cols-[max-content_1fr] items-center gap-x-3 gap-y-2">
              <label htmlFor={`${id}-runtime`} className="text-ink-muted">
                {t("formScripts.fields.runtime")}
              </label>
              <select
                id={`${id}-runtime`}
                value={draft.runtime}
                disabled={readOnly}
                onChange={(event) => {
                  setRuntime(event.target.value as FormScriptRuntime);
                }}
                className={INPUT}
              >
                {RUNTIMES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <label htmlFor={`${id}-timeout`} className="text-ink-muted">
                {t("formScripts.fields.timeout")}
              </label>
              <input
                id={`${id}-timeout`}
                value={draft.timeout}
                readOnly={readOnly}
                placeholder={t("formScripts.form.timeoutPlaceholder")}
                onChange={(event) => {
                  set({ timeout: event.target.value });
                }}
                className={`${INPUT} font-mono`}
              />
              <label htmlFor={`${id}-description`} className="text-ink-muted">
                {t("formScripts.fields.description")}
              </label>
              <input
                id={`${id}-description`}
                value={draft.description}
                readOnly={readOnly}
                onChange={(event) => {
                  set({ description: event.target.value });
                }}
                className={INPUT}
              />
            </div>
            {badTimeout && (
              <p className="mt-1 text-data text-state-warn">
                <span aria-hidden="true">▲</span> {t("formScripts.form.badTimeout")}
              </p>
            )}
            {mismatch && draft.content !== "" && (
              <p className="mt-1 text-data text-state-warn">
                <span aria-hidden="true">▲</span> {t("formScripts.form.notText")}
              </p>
            )}
            <p className="mt-2 text-data text-ink-muted">{t("formScripts.form.runtimeHint")}</p>
          </div>
          <Grants draft={draft} readOnly={readOnly} onChange={set} />
          {!readOnly && (
            <div className={CARD}>
              <label className="mb-1 block font-medium" htmlFor={`${id}-message`}>
                {t("formScripts.fields.message")}
              </label>
              <input
                id={`${id}-message`}
                value={draft.message}
                onChange={(event) => {
                  set({ message: event.target.value });
                }}
                placeholder={
                  creating
                    ? t("formScripts.form.addMessage", { name })
                    : t("formScripts.form.updateMessage", { name })
                }
                className={`${INPUT} w-full`}
              />
            </div>
          )}
          {current !== undefined && <Usage name={current.name} />}
          {current !== undefined && (
            <History script={current} shown={atRevision} canEdit={canEdit} />
          )}
        </aside>
      </div>
    </>
  );
}

/** A host of a manifest: name, name:port, *.domain. */
const HOST = /^(\*\.)?[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$|^\[[0-9a-f:]+\](:\d{1,5})?$/i;

/**
 * What the manifest grants the script: the hosts it reaches through the
 * egress proxy of the form runner, the private networks they may resolve to,
 * the form connectors it gets the url and secrets of, a token of the
 * submitter for the collector API.
 */
function Grants({
  draft,
  readOnly,
  onChange,
}: {
  draft: ScriptDraft;
  readOnly: boolean;
  onChange: (next: Partial<ScriptDraft>) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const badHosts = splitList(draft.hosts).filter((h) => !HOST.test(h));
  const area = `${INPUT} h-auto min-h-14 w-full py-1 font-mono`;
  return (
    <div className={CARD}>
      <h2 className="mb-1 font-medium">{t("formScripts.grants.title")}</h2>
      <label htmlFor={`${id}-hosts`} className="block text-ink-muted">
        {t("formScripts.grants.hosts")}
      </label>
      <textarea
        id={`${id}-hosts`}
        value={draft.hosts}
        readOnly={readOnly}
        rows={3}
        spellCheck={false}
        placeholder="api.example.com\n*.example.org:8443"
        onChange={(event) => {
          onChange({ hosts: event.target.value });
        }}
        className={area}
      />
      {badHosts.length > 0 && (
        <p className="text-data text-state-warn">
          <span aria-hidden="true">▲</span>{" "}
          {t("formScripts.grants.badHosts", { hosts: badHosts.join(", ") })}
        </p>
      )}
      <label htmlFor={`${id}-networks`} className="mt-2 block text-ink-muted">
        {t("formScripts.grants.networks")}
      </label>
      <textarea
        id={`${id}-networks`}
        value={draft.networks}
        readOnly={readOnly}
        rows={2}
        spellCheck={false}
        placeholder="10.0.0.0/8"
        onChange={(event) => {
          onChange({ networks: event.target.value });
        }}
        className={area}
      />
      <label htmlFor={`${id}-connectors`} className="mt-2 block text-ink-muted">
        {t("formScripts.grants.connectors")}
      </label>
      <textarea
        id={`${id}-connectors`}
        value={draft.connectors}
        readOnly={readOnly}
        rows={2}
        spellCheck={false}
        onChange={(event) => {
          onChange({ connectors: event.target.value });
        }}
        className={area}
      />
      <label className="mt-2 flex items-center gap-2">
        <input
          type="checkbox"
          checked={draft.api}
          disabled={readOnly}
          onChange={(event) => {
            onChange({ api: event.target.checked });
          }}
        />
        {t("formScripts.grants.api")}
      </label>
      <p className="mt-2 text-data text-ink-muted">{t("formScripts.grants.hint")}</p>
    </div>
  );
}

/** The outputs of the forms running the script. */
function Usage({ name }: { name: string }) {
  const { t } = useTranslation();
  const usage = useFormScriptUsage(name);
  return (
    <div className={CARD}>
      <h2 className="mb-1 font-medium">{t("formScripts.usage.title")}</h2>
      {usage.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : usage.isError ? (
        <p className="text-state-down">■ {usage.error.message}</p>
      ) : usage.data.length === 0 ? (
        <p className="text-ink-muted">{t("formScripts.usage.none")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {usage.data.map((u) => (
            <li key={`${String(u.form_id)}:${u.output_id}`}>
              <Link to="/forms" search={{ sel: String(u.form_id) }} className="hover:underline">
                {u.form_name}
              </Link>{" "}
              <span className="text-data text-ink-muted">
                · <span className="font-mono">{u.output_id}</span>
                {u.revision !== undefined &&
                  ` · ${t("formScripts.usage.pinned", { revision: u.revision })}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The commits that changed the script, each one read at its revision. */
function History({
  script,
  shown,
  canEdit,
}: {
  script: FormScriptDetail;
  shown?: string;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  if (script.history.length === 0) return null;
  return (
    <div className={CARD}>
      <h2 className="mb-1 font-medium">
        {t("formScripts.history", { count: script.history.length })}
      </h2>
      <ul className="flex flex-col gap-1.5">
        {script.history.map((c, i) => (
          <li
            key={c.id}
            className={shown !== undefined && c.id.startsWith(shown) ? "font-medium" : ""}
          >
            <span>{c.subject}</span>
            <span className="block text-data text-ink-muted">
              <span className="font-mono">{c.id.slice(0, 12)}</span> · <DateTime value={c.date} /> ·{" "}
              {c.author}
            </span>
            <span className="text-data">
              {i === 0 ? (
                <span className="text-ink-muted">{t("formScripts.current")}</span>
              ) : (
                <Link
                  to="/form-scripts/$name"
                  params={{ name: script.name }}
                  search={{ rev: c.id }}
                  className="text-accent hover:underline"
                >
                  {canEdit ? t("formScripts.viewOrRestore") : t("formScripts.view")}
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

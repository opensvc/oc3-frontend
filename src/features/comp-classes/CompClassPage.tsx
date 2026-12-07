import { Suspense, lazy, useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { hasPrivilege, useEffectivePrivileges } from "@/lib/api/effective-privileges";
import type { JumpTarget } from "./LuaEditor";
import { TestReport } from "./TestReport";
import {
  CLASS_NAME,
  NEW_CLASS,
  StaleClassError,
  classTemplate,
  copyClassSource,
  createCompClass,
  deleteCompClass,
  putCompClass,
  renameClassSource,
  testCompClass,
  testLine,
  useCompClass,
  type CompClassDetail,
  type CompClassTestReport,
} from "./comp-classes-api";

// The code editor comes with this page only: the other pages do not load it.
const LuaEditor = lazy(() => import("./LuaEditor"));

const INPUT = "h-7 rounded-(--radius-control) border border-line bg-surface px-2";
const BUTTON =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) border border-line bg-surface px-2.5 text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-40";
const PRIMARY =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
const CARD = "rounded-(--radius-panel) border border-line bg-surface-raised p-3";
const AREA =
  "w-full rounded-(--radius-control) border border-line bg-surface px-2 py-1 font-mono text-data whitespace-pre";

/**
 * The page of a class (`/compliance/classes/$name`, new-class to write one,
 * ?from=<class> for a copy): the source in a code editor taking the height of
 * the window, and beside it the tests, what the class says of itself and its
 * history. A builtin class is read and copied; a class of the collector is
 * tested and saved by a CompManager, the tests run first.
 */
export function CompClassPage() {
  const { t } = useTranslation();
  const { name } = useParams({ from: "/compliance/classes/$name" });
  const { from } = useSearch({ from: "/compliance/classes/$name" });
  const creating = name === NEW_CLASS;
  const cls = useCompClass(creating ? from : name);
  const privileges = useEffectivePrivileges();
  const canEdit = privileges.data !== undefined && hasPrivilege(privileges.data, ["CompManager"]);

  const crumb = (
    <div className="mb-1 text-data text-ink-muted">
      <Link to="/compliance/classes" className="hover:underline">
        {t("compClasses.title")}
      </Link>{" "}
      ›
    </div>
  );
  if ((!creating || from !== undefined) && cls.isPending) {
    return (
      <section>
        {crumb}
        <p className="text-ink-muted">{t("list.loading")}</p>
      </section>
    );
  }
  if (cls.isError) {
    return (
      <section>
        {crumb}
        <p role="alert" className="text-state-down">
          ■ {cls.error.message}
        </p>
      </section>
    );
  }
  return (
    <section className="flex flex-col">
      {crumb}
      {creating ? (
        <Editor key={`new:${from ?? ""}`} copied={cls.data} canEdit={canEdit} />
      ) : cls.data !== undefined ? (
        <Editor key={name} cls={cls.data} canEdit={canEdit} />
      ) : null}
    </section>
  );
}

function Editor({
  cls,
  copied,
  canEdit,
}: {
  /** The class shown; undefined for a new one. */
  cls?: CompClassDetail;
  /** The class a new one copies. */
  copied?: CompClassDetail;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const creating = cls === undefined;
  const readOnly = !canEdit || cls?.builtin === true;

  const initialName = cls?.name ?? (copied !== undefined ? `${copied.name}_copy` : "my_class");
  const initialSource =
    cls?.source ??
    (copied !== undefined
      ? copyClassSource(copied.source, initialName)
      : classTemplate(initialName));
  const [name, setName] = useState(initialName);
  const [source, setSource] = useState(initialSource);
  const [message, setMessage] = useState("");
  const [report, setReport] = useState<CompClassTestReport | null>(null);
  const [testedSource, setTestedSource] = useState<string | null>(null);
  const [pending, setPending] = useState<"test" | "save" | "delete" | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [jump, setJump] = useState<JumpTarget | undefined>();

  const dirty = !readOnly && (source !== initialSource || name !== initialName || message !== "");
  // Leaving the page with changes not saved asks first, in the app and out of it.
  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm(t("compClasses.unsaved")),
    enableBeforeUnload: () => dirty,
  });

  const badName = !CLASS_NAME.test(name);
  const changed = cls === undefined || source !== cls.source;

  async function test(): Promise<CompClassTestReport | undefined> {
    setError(null);
    try {
      const r = await testCompClass(name, source);
      setReport(r);
      setTestedSource(source);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
      return undefined;
    }
  }

  async function save() {
    if (readOnly || badName || !changed || pending !== null) return;
    setPending("save");
    try {
      const r = await test();
      if (r === undefined || !r.ok) return;
      const next =
        cls === undefined
          ? await createCompClass(name, source, message)
          : await putCompClass(name, cls.revision, source, message);
      queryClient.setQueryData(["compliance-classes", next.name], next);
      await queryClient.invalidateQueries({ queryKey: ["compliance-classes"], exact: true });
      setMessage("");
      if (creating) {
        // Saved: nothing left to keep, the blocker lets the page go.
        setSource(next.source);
        setName(next.name);
        await navigate({
          to: "/compliance/classes/$name",
          params: { name: next.name },
          replace: true,
          ignoreBlocker: true,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setPending(null);
    }
  }

  function remove() {
    if (cls === undefined) return;
    setPending("delete");
    setError(null);
    deleteCompClass(cls.name, cls.revision)
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ["compliance-classes"] });
        await navigate({ to: "/compliance/classes", ignoreBlocker: true });
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e : new Error(String(e)));
      })
      .finally(() => {
        setPending(null);
      });
  }

  // After a save, the class read again: the editor holds what was saved.
  useEffect(() => {
    if (cls !== undefined && !dirty) setSource(cls.source);
    // Only when the class read changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls?.revision]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <ObjectIcon kind="compClass" className="h-5 w-5" />
          {creating ? (
            <>
              <label htmlFor={`${id}-name`} className="sr-only">
                {t("compClasses.fields.name")}
              </label>
              <input
                id={`${id}-name`}
                value={name}
                onChange={(event) => {
                  const next = event.target.value.trim();
                  // The class table names the class: it follows the name.
                  setSource((s) => renameClassSource(s, next));
                  setName(next);
                }}
                autoComplete="off"
                spellCheck={false}
                className={`${INPUT} w-64 font-mono text-ui font-normal`}
              />
            </>
          ) : (
            <span className="font-mono">{name}</span>
          )}
        </h1>
        <span className="rounded-full bg-surface-sunken px-2 text-data text-ink-muted">
          {creating
            ? copied !== undefined
              ? t("compClasses.form.copyOf", { name: copied.name })
              : t("compClasses.form.new")
            : cls.builtin
              ? t("compClasses.builtin")
              : t("compClasses.custom")}
        </span>
        {dirty && <span className="text-data text-state-warn">{t("compClasses.modified")}</span>}
        <span className="flex-1" />
        {canEdit && cls !== undefined && (
          <Link
            to="/compliance/classes/$name"
            params={{ name: NEW_CLASS }}
            search={{ from: cls.name }}
            className={BUTTON}
          >
            {t("compClasses.copy")}
          </Link>
        )}
        {canEdit && cls !== undefined && !cls.builtin && (
          <ConfirmButton
            label={t("compClasses.delete")}
            question={t("compClasses.deleteQuestion", { name: cls.name })}
            confirmLabel={t("compClasses.delete")}
            cancelLabel={t("detail.cancel")}
            pendingLabel={t("compClasses.deleting")}
            pending={pending === "delete"}
            onConfirm={remove}
          />
        )}
        {/* The tests of a builtin class run too, its source read only: the API needs a CompManager. */}
        {canEdit && (
          <button
            type="button"
            className={BUTTON}
            disabled={badName || pending !== null}
            onClick={() => {
              setPending("test");
              void test().finally(() => {
                setPending(null);
              });
            }}
          >
            {pending === "test" ? t("compClasses.testing") : t("compClasses.test")}
          </button>
        )}
        {!readOnly && (
          <>
            <button
              type="button"
              className={PRIMARY}
              disabled={badName || !changed || pending !== null}
              onClick={() => {
                void save();
              }}
            >
              {pending === "save"
                ? t("compClasses.saving")
                : creating
                  ? t("compClasses.create")
                  : t("compClasses.save")}
            </button>
          </>
        )}
      </div>
      {creating && badName && (
        <p className="mb-2 text-state-warn">
          <span aria-hidden="true">▲</span> {t("compClasses.form.badName")}
        </p>
      )}
      {cls?.error !== undefined && (
        <p role="alert" className="mb-2 text-state-warn">
          <span aria-hidden="true">▲</span> {t("compClasses.notShipped", { reason: cls.error })}
        </p>
      )}
      {error !== null && (
        <div role="alert" className="mb-2 text-state-down">
          ■ {error.message}
          {error instanceof StaleClassError && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                void queryClient.invalidateQueries({ queryKey: ["compliance-classes", name] });
              }}
              className="ml-2 text-accent hover:underline"
            >
              {t("compClasses.reload")}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-1">
          {/* The height of the window, less the header of the page: the source scrolls, not the page. */}
          <div className="h-[calc(100vh-11rem)] min-h-96 overflow-hidden rounded-(--radius-control) border border-line">
            <Suspense fallback={<p className="p-3 text-ink-muted">{t("list.loading")}</p>}>
              <LuaEditor
                value={source}
                onChange={setSource}
                onSave={() => {
                  void save();
                }}
                readOnly={readOnly}
                jump={jump}
                label={t("compClasses.fields.source")}
              />
            </Suspense>
          </div>
          <p className="text-data text-ink-muted">
            {readOnly
              ? cls?.builtin === true
                ? t("compClasses.builtinHint")
                : t("compClasses.readOnlyHint")
              : t("compClasses.editorHint")}
          </p>
        </div>

        <aside className="flex flex-col gap-3">
          {!readOnly && (
            <div className={CARD}>
              <label className="mb-1 block font-medium" htmlFor={`${id}-message`}>
                {t("compClasses.fields.message")}
              </label>
              <input
                id={`${id}-message`}
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                }}
                placeholder={
                  creating
                    ? t("compClasses.form.addMessage", { name })
                    : t("compClasses.form.updateMessage", { name })
                }
                className={`${INPUT} w-full`}
              />
              <p className="mt-1 text-data text-ink-muted">{t("compClasses.saveHint")}</p>
            </div>
          )}
          {report !== null ? (
            <div className={CARD}>
              <TestReport
                report={report}
                stale={testedSource !== source}
                onShow={(testName) => {
                  const line = testLine(source, testName);
                  if (line !== undefined) setJump({ line, seq: Date.now() });
                }}
              />
            </div>
          ) : (
            !readOnly && (
              <p className={`${CARD} text-ink-muted`}>{t("compClasses.form.sourceHint")}</p>
            )
          )}
          {cls !== undefined && <ClassInfo cls={cls} />}
        </aside>
      </div>
    </>
  );
}

/** What a class says of itself, and the commits that changed a class of the collector. */
function ClassInfo({ cls }: { cls: CompClassDetail }) {
  const { t } = useTranslation();
  return (
    <>
      <div className={CARD}>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-ink-muted">{t("compClasses.fields.prefix")}</dt>
          <dd className="font-mono break-all">{cls.prefix}</dd>
          {cls.aliases.length > 0 && (
            <>
              <dt className="text-ink-muted">{t("compClasses.fields.aliases")}</dt>
              <dd className="font-mono">{cls.aliases.join(", ")}</dd>
            </>
          )}
          <dt className="text-ink-muted">{t("compClasses.fields.fixable")}</dt>
          <dd>{cls.fixable ? t("compClasses.yes") : t("compClasses.no")}</dd>
          {cls.changed !== undefined && (
            <>
              <dt className="text-ink-muted">{t("compClasses.fields.changed")}</dt>
              <dd>
                <DateTime value={cls.changed.date} />
                <span className="block text-ink-muted">{cls.changed.author}</span>
              </dd>
            </>
          )}
        </dl>
        {cls.description !== "" && (
          <p className="mt-2 whitespace-pre-line">{cls.description.trim()}</p>
        )}
      </div>
      {cls.example !== undefined && cls.example !== null && (
        <div className={CARD}>
          <h2 className="mb-1 font-medium">{t("compClasses.fields.example")}</h2>
          <pre className={`${AREA} overflow-x-auto`}>{JSON.stringify(cls.example, null, 2)}</pre>
        </div>
      )}
      {!cls.builtin && cls.history.length > 0 && (
        <div className={CARD}>
          <h2 className="mb-1 font-medium">
            {t("compClasses.history", { count: cls.history.length })}
          </h2>
          <ul className="flex flex-col gap-1.5">
            {cls.history.map((c) => (
              <li key={c.id}>
                <span>{c.subject}</span>
                <span className="block text-data text-ink-muted">
                  <span className="font-mono">{c.id.slice(0, 12)}</span> ·{" "}
                  <DateTime value={c.date} /> · {c.author}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

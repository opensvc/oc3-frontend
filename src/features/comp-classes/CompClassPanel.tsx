import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { SlideOver } from "@/components/ui/SlideOver";
import { useReportDirty } from "@/components/ui/use-report-dirty";
import {
  CLASS_NAME,
  StaleClassError,
  classTemplate,
  copyClassSource,
  createCompClass,
  deleteCompClass,
  putCompClass,
  renameClassSource,
  testCompClass,
  useCompClass,
  type CompClassDetail,
  type CompClassTestReport,
} from "./comp-classes-api";

const INPUT = "h-8 w-full rounded-(--radius-control) border border-line bg-surface px-2";
const AREA =
  "w-full rounded-(--radius-control) border border-line bg-surface px-2 py-1 font-mono text-data whitespace-pre";
const BUTTON =
  "flex h-8 items-center gap-1.5 rounded-(--radius-control) border border-line px-3 text-ink-muted hover:text-ink disabled:opacity-60";
const PRIMARY =
  "h-8 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
const SECTION = "flex flex-col gap-2";

/** What a new class starts from: the skeleton, or the source of a class copied. */
export interface ClassDraft {
  /** The class copied, undefined for the skeleton. */
  from?: string;
  source?: string;
}

/**
 * A class of the compliance objects, read, or written by a CompManager: a
 * builtin class shows its source, to read or copy under another name; a
 * class of the collector is edited, tested and saved, or removed.
 */
export function CompClassPanel({
  name,
  draft,
  canEdit,
  onClose,
  onCreated,
  onCopy,
}: {
  /** The class to read; ignored while a new one is written. */
  name: string | undefined;
  /** A new class being written. */
  draft: ClassDraft | undefined;
  /** The user may write classes: a CompManager. */
  canEdit: boolean;
  onClose: () => void;
  onCreated: (name: string) => void;
  onCopy: (draft: ClassDraft) => void;
}) {
  const { t } = useTranslation();
  return (
    <SlideOver
      open={draft !== undefined || name !== undefined}
      title={
        draft !== undefined
          ? draft.from !== undefined
            ? t("compClasses.form.copyTitle", { name: draft.from })
            : t("compClasses.form.title")
          : (name ?? "")
      }
      onClose={onClose}
      closeLabel={t("detail.close")}
      resizeLabel={t("detail.resize")}
      leading={<ObjectIcon kind="compClass" />}
      size="wide"
    >
      {draft !== undefined ? (
        <ClassEditor key={draft.from ?? ""} draft={draft} onSaved={(c) => onCreated(c.name)} />
      ) : name !== undefined ? (
        <ClassView key={name} name={name} canEdit={canEdit} onCopy={onCopy} onDeleted={onClose} />
      ) : null}
    </SlideOver>
  );
}

function ClassView({
  name,
  canEdit,
  onCopy,
  onDeleted,
}: {
  name: string;
  canEdit: boolean;
  onCopy: (draft: ClassDraft) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const cls = useCompClass(name);
  if (cls.isPending) return <p className="text-ink-muted">{t("list.loading")}</p>;
  if (cls.isError) {
    return (
      <p role="alert" className="text-state-down">
        ■ {cls.error.message}
      </p>
    );
  }
  return <ClassDetail cls={cls.data} canEdit={canEdit} onCopy={onCopy} onDeleted={onDeleted} />;
}

function ClassDetail({
  cls,
  canEdit,
  onCopy,
  onDeleted,
}: {
  cls: CompClassDetail;
  canEdit: boolean;
  onCopy: (draft: ClassDraft) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  return (
    <div className="flex flex-col gap-5">
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              onCopy({ from: cls.name, source: cls.source });
            }}
          >
            {t("compClasses.copy")}
          </button>
          {!cls.builtin && (
            <ConfirmButton
              label={t("compClasses.delete")}
              question={t("compClasses.deleteQuestion", { name: cls.name })}
              confirmLabel={t("compClasses.delete")}
              cancelLabel={t("detail.cancel")}
              pendingLabel={t("compClasses.deleting")}
              pending={deleting}
              onConfirm={() => {
                setDeleting(true);
                setDeleteError(null);
                deleteCompClass(cls.name, cls.revision)
                  .then(async () => {
                    await queryClient.invalidateQueries({ queryKey: ["compliance-classes"] });
                    onDeleted();
                  })
                  .catch((e: unknown) => {
                    setDeleteError(e instanceof Error ? e : new Error(String(e)));
                  })
                  .finally(() => {
                    setDeleting(false);
                  });
              }}
            />
          )}
        </div>
      )}
      {deleteError !== null && (
        <p role="alert" className="text-state-down">
          ■ {deleteError.message}
        </p>
      )}

      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
        <dt className="text-ink-muted">{t("compClasses.fields.origin")}</dt>
        <dd>{cls.builtin ? t("compClasses.builtin") : t("compClasses.custom")}</dd>
        <dt className="text-ink-muted">{t("compClasses.fields.prefix")}</dt>
        <dd className="font-mono">{cls.prefix}</dd>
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
      {cls.error !== undefined && (
        <p role="alert" className="text-state-warn">
          <span aria-hidden="true">▲</span> {t("compClasses.notShipped", { reason: cls.error })}
        </p>
      )}
      {cls.description !== "" && (
        <section className={SECTION}>
          <h3 className="font-medium">{t("compClasses.fields.description")}</h3>
          <p className="whitespace-pre-line">{cls.description.trim()}</p>
        </section>
      )}
      {cls.example !== undefined && cls.example !== null && (
        <section className={SECTION}>
          <h3 className="font-medium">{t("compClasses.fields.example")}</h3>
          <pre className={`${AREA} overflow-x-auto`}>{JSON.stringify(cls.example, null, 2)}</pre>
        </section>
      )}

      {cls.builtin || !canEdit ? (
        <section className={SECTION}>
          <h3 className="font-medium">{t("compClasses.fields.source")}</h3>
          {cls.builtin && <p className="text-ink-muted">{t("compClasses.builtinHint")}</p>}
          <textarea
            value={cls.source}
            readOnly
            rows={24}
            spellCheck={false}
            wrap="off"
            aria-label={t("compClasses.fields.source")}
            className={AREA}
          />
        </section>
      ) : (
        <ClassEditor cls={cls} />
      )}

      {!cls.builtin && cls.history.length > 0 && (
        <section className={SECTION}>
          <h3 className="font-medium">{t("compClasses.history", { count: cls.history.length })}</h3>
          <ul className="flex flex-col gap-1">
            {cls.history.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-x-3">
                <span className="font-mono text-ink-muted">{c.id.slice(0, 12)}</span>
                <DateTime value={c.date} />
                <span className="text-ink-muted">{c.author}</span>
                <span>{c.subject}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * The source of a class written: a new one (draft), or a class of the
 * collector changed (cls). Test runs the tests on mock hosts and shows the
 * report; Save tests first, and saves only a class passing them, as the API
 * refuses the others.
 */
function ClassEditor({
  draft,
  cls,
  onSaved,
}: {
  draft?: ClassDraft;
  cls?: CompClassDetail;
  onSaved?: (cls: CompClassDetail) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const creating = cls === undefined;
  const initialName = cls?.name ?? (draft?.from !== undefined ? `${draft.from}_copy` : "my_class");
  const initialSource =
    cls?.source ??
    (draft?.source !== undefined
      ? copyClassSource(draft.source, initialName)
      : classTemplate(initialName));
  const [name, setName] = useState(initialName);
  const [source, setSource] = useState(initialSource);
  const [message, setMessage] = useState("");
  const [report, setReport] = useState<CompClassTestReport | null>(null);
  const [testedSource, setTestedSource] = useState<string | null>(null);
  const [pending, setPending] = useState<"test" | "save" | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useReportDirty(source !== initialSource || name !== initialName || message !== "");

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
      onSaved?.(next);
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (badName || !changed || pending !== null) return;
        void save();
      }}
    >
      {creating && (
        <div>
          <label className="mb-1 block font-medium" htmlFor={`${id}-name`}>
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
            className={`${INPUT} font-mono`}
          />
          <p className={badName ? "mt-1 text-state-warn" : "mt-1 text-ink-muted"}>
            {badName ? t("compClasses.form.badName") : t("compClasses.form.nameHint")}
          </p>
        </div>
      )}
      <label className="font-medium" htmlFor={`${id}-source`}>
        {t("compClasses.fields.source")}
      </label>
      <p className="text-ink-muted">{t("compClasses.form.sourceHint")}</p>
      <textarea
        id={`${id}-source`}
        value={source}
        onChange={(event) => {
          setSource(event.target.value);
        }}
        onKeyDown={(event) => {
          // A tab indents, as in an editor, rather than leaving the field.
          if (event.key !== "Tab" || event.shiftKey) return;
          event.preventDefault();
          const el = event.currentTarget;
          const { selectionStart: start, selectionEnd: end } = el;
          const next = `${source.slice(0, start)}  ${source.slice(end)}`;
          setSource(next);
          requestAnimationFrame(() => {
            el.selectionStart = el.selectionEnd = start + 2;
          });
        }}
        rows={28}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        wrap="off"
        className={AREA}
      />
      <label className="flex flex-col gap-1" htmlFor={`${id}-message`}>
        <span className="font-medium">{t("compClasses.fields.message")}</span>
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
          className={INPUT}
        />
      </label>
      {error !== null && (
        <div role="alert" className="text-state-down">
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
      <div className="flex flex-wrap items-center gap-3">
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
        <button
          type="submit"
          className={PRIMARY}
          disabled={badName || !changed || pending !== null}
        >
          {pending === "save"
            ? t("compClasses.saving")
            : creating
              ? t("compClasses.create")
              : t("compClasses.save")}
        </button>
        <span className="text-ink-muted">{t("compClasses.saveHint")}</span>
      </div>
      {report !== null && <TestReport report={report} stale={testedSource !== source} />}
    </form>
  );
}

/** The report of the tests of a class: why it does not load, or each test, failures first. */
export function TestReport({ report, stale }: { report: CompClassTestReport; stale: boolean }) {
  const { t } = useTranslation();
  const failed = report.tests.filter((r) => !r.ok);
  const sorted = [...failed, ...report.tests.filter((r) => r.ok)];
  return (
    <section className={SECTION} aria-live="polite">
      <h3 className="font-medium">
        {report.ok ? (
          <span className="text-state-up">
            <span aria-hidden="true">✓</span>{" "}
            {t("compClasses.report.passed", { count: report.tests.length })}
          </span>
        ) : report.error !== undefined ? (
          <span className="text-state-down">
            <span aria-hidden="true">■</span> {t("compClasses.report.refused")}
          </span>
        ) : (
          <span className="text-state-down">
            <span aria-hidden="true">■</span>{" "}
            {t("compClasses.report.failed", { count: failed.length, total: report.tests.length })}
          </span>
        )}
        {stale && <span className="ml-2 text-ink-muted">{t("compClasses.report.stale")}</span>}
      </h3>
      {report.error !== undefined && (
        <pre className={`${AREA} overflow-x-auto text-state-down`}>{report.error}</pre>
      )}
      {sorted.length > 0 && (
        <ul className="flex flex-col gap-2">
          {sorted.map((r, i) => (
            <li key={`${r.name}-${String(i)}`}>
              <TestLine result={r} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const EXIT = ["OK", "NOK", "NA"];

function TestLine({ result }: { result: CompClassTestReport["tests"][number] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(!result.ok);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        className={`flex items-center gap-2 text-left hover:underline ${result.ok ? "" : "text-state-down"}`}
      >
        <span aria-hidden="true">{result.ok ? "✓" : "■"}</span>
        <span>{result.name}</span>
        <span className="text-ink-muted">→ {EXIT[result.got] ?? String(result.got)}</span>
      </button>
      {open && (
        <div className="mt-1 ml-5 flex flex-col gap-1">
          {(result.failures ?? []).map((f, i) => (
            <pre key={i} className="font-mono text-data whitespace-pre-wrap text-state-down">
              {f}
            </pre>
          ))}
          {result.output !== "" ? (
            <pre className={`${AREA} overflow-x-auto`}>{result.output}</pre>
          ) : (
            <p className="text-ink-muted">{t("compClasses.report.noOutput")}</p>
          )}
        </div>
      )}
    </div>
  );
}

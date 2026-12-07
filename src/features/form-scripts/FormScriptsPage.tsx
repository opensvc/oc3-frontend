import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CollectorList, type ListColumn } from "@/components/opensvc/CollectorList";
import type { ColumnFamily } from "@/components/opensvc/ColumnFamily";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { DateTime } from "@/components/ui/DateTime";
import { hasPrivilege, useEffectivePrivileges } from "@/lib/api/effective-privileges";
import { localPage, localValueStats, type ReadProp } from "@/lib/local-list";
import {
  mergeSearch,
  resetsScroll,
  resolveListSearch,
  type ResolvedListSearch,
} from "@/lib/list-search";
import { useViewPrefs, withSavedSearch } from "@/lib/user-prefs";
import {
  NEW_SCRIPT,
  RUNTIMES,
  importFormScripts,
  useFormScripts,
  useFormScriptsRunners,
  type FormScript,
  type FormScriptsImportReport,
} from "./form-scripts-api";

/** A script as a row of the list. */
interface FormScriptRow {
  name: string;
  runtime: string;
  timeout: string;
  description: string;
  changed_date?: string;
  changed_author?: string;
  changed_subject?: string;
}

function toRow(s: FormScript): FormScriptRow {
  return {
    name: s.name,
    runtime: s.runtime,
    timeout: s.timeout ?? "",
    description: s.description ?? "",
    changed_date: s.changed?.date,
    changed_author: s.changed?.author,
    changed_subject: s.changed?.subject,
  };
}

const PROPS = [
  "name",
  "runtime",
  "timeout",
  "description",
  "changed_date",
  "changed_author",
  "changed_subject",
] as const satisfies readonly (keyof FormScriptRow)[];

const DEFAULT_COLS: string[] = ["name", "runtime", "description", "changed_date", "changed_author"];

const DEFAULT_SORT = ["name"];

const FAMILY: Record<string, ColumnFamily> = {
  changed_date: "time",
  changed_author: "team",
};

const read: ReadProp<FormScriptRow> = (row, prop) =>
  (row as unknown as Record<string, string | undefined>)[prop];

const BUTTON =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) border border-line bg-surface px-2.5 text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-40";
const PRIMARY =
  "inline-flex h-7 items-center gap-1.5 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink disabled:opacity-60";
const CARD = "rounded-(--radius-panel) border border-line bg-surface-raised p-3";

/**
 * The catalog of the scripts the script outputs of the forms run, on the
 * collector: a Manager writes them, each on a page of its own, a commit of
 * the catalog each change; a FormsManager reads them to pick the Script of an
 * output. The scripts the outputs ran by Path move here by the import.
 */
export function FormScriptsPage() {
  const { t } = useTranslation();
  const prefs = useViewPrefs("formScripts");
  const search = resolveListSearch(
    withSavedSearch(useSearch({ from: "/form-scripts" }), prefs),
    DEFAULT_SORT,
  );
  const navigate = useNavigate({ from: "/form-scripts" });
  const scripts = useFormScripts();
  const privileges = useEffectivePrivileges();
  const canEdit = privileges.data !== undefined && hasPrivilege(privileges.data, ["Manager"]);
  const [importing, setImporting] = useState(false);

  const all = (scripts.data ?? []).map(toRow);
  const page = localPage(all, search, read);

  function update(next: Partial<ResolvedListSearch>) {
    if (next.sel !== undefined) {
      void navigate({ to: "/form-scripts/$name", params: { name: next.sel } });
      return;
    }
    prefs.saveSearch(next);
    void navigate({
      search: (previous) => mergeSearch(previous, next),
      resetScroll: resetsScroll(next),
    });
  }

  const columns: ListColumn<FormScriptRow>[] = PROPS.map((prop) => ({
    prop,
    labelKey: `formScripts.fields.${prop}`,
    family: FAMILY[prop] ?? "state",
    filter:
      prop === "runtime"
        ? { kind: "enum" as const, options: RUNTIMES.map((r) => ({ value: r, render: r })) }
        : undefined,
    render: (row: FormScriptRow) => {
      switch (prop) {
        case "name":
        case "runtime":
        case "timeout":
          return <span className="font-mono">{row[prop]}</span>;
        case "changed_date":
          return <DateTime value={row.changed_date} />;
        default:
          return row[prop];
      }
    },
  }));

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <ObjectIcon kind="form" className="h-5 w-5" />
          {t("formScripts.title")}
        </h1>
        {canEdit && (
          <>
            <button
              type="button"
              onClick={() => {
                void navigate({ to: "/form-scripts/$name", params: { name: NEW_SCRIPT } });
              }}
              className={PRIMARY}
            >
              {t("formScripts.new")}
            </button>
            <button
              type="button"
              className={BUTTON}
              aria-expanded={importing}
              onClick={() => {
                setImporting((v) => !v);
              }}
            >
              {t("formScripts.import.open")}
            </button>
          </>
        )}
      </div>
      <p className="mb-3 max-w-3xl text-ink-muted">{t("formScripts.intro")}</p>
      <Runners />
      {canEdit && importing && (
        <ImportPanel
          onClose={() => {
            setImporting(false);
          }}
        />
      )}

      <CollectorList
        viewPrefs={prefs}
        valueStats={(prop, filters) => Promise.resolve(localValueStats(all, prop, filters, read))}
        columns={columns}
        defaultCols={DEFAULT_COLS}
        rows={page.rows}
        rowId={(row) => row.name}
        search={search}
        onChange={update}
        isPending={scripts.isPending}
        isFetching={scripts.isFetching}
        errorMessage={scripts.isError ? scripts.error.message : null}
        hasMore={page.hasMore}
        total={page.total}
        exportPage={(p) => Promise.resolve(localPage(all, { ...search, ...p }, read))}
        filterable
      />
    </section>
  );
}

/**
 * The form runners alive, which run the scripts, each with its slots and
 * runtimes: none alive, the script outputs fail.
 */
function Runners() {
  const { t } = useTranslation();
  const runners = useFormScriptsRunners();
  if (runners.isPending) return null;
  if (runners.isError) {
    return <p className="mb-3 text-state-down">■ {runners.error.message}</p>;
  }
  const list = runners.data.runners;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-data">
      <span className="text-ink-muted">{t("formScripts.runners.title")}</span>
      {list.length === 0 ? (
        <span className="text-state-down">■ {t("formScripts.runners.none")}</span>
      ) : (
        list.map((x) => (
          <span key={x.id}>
            <span className="text-state-up" aria-hidden="true">
              ●
            </span>{" "}
            <span className="font-mono">{x.id}</span>{" "}
            <span className="text-ink-muted">
              {t("formScripts.runners.runner", { slots: x.slots, runtimes: x.runtimes.join(" ") })}
            </span>
          </span>
        ))
      )}
    </div>
  );
}

/**
 * The import of the scripts the outputs run by Path: the report of a dry run
 * first, what would be added and changed, then the import itself.
 */
function ImportPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [report, setReport] = useState<FormScriptsImportReport | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function run(dryRun: boolean) {
    setPending(true);
    setError(null);
    importFormScripts(dryRun)
      .then(async (r) => {
        setReport(r);
        if (!dryRun) await queryClient.invalidateQueries({ queryKey: ["form-scripts"] });
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  }

  const nothing =
    report !== null &&
    report.scripts.length === 0 &&
    report.outputs.length === 0 &&
    report.errors.length === 0;

  return (
    <div className={`${CARD} mb-3 max-w-4xl`}>
      <h2 className="mb-1 font-medium">{t("formScripts.import.title")}</h2>
      <p className="mb-2 text-ink-muted">{t("formScripts.import.intro")}</p>
      <div className="mb-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={BUTTON}
          disabled={pending}
          onClick={() => {
            run(true);
          }}
        >
          {pending && report === null
            ? t("formScripts.import.checking")
            : t("formScripts.import.check")}
        </button>
        {report !== null && report.dry_run && report.outputs.length > 0 && (
          <button
            type="button"
            className={PRIMARY}
            disabled={pending}
            onClick={() => {
              run(false);
            }}
          >
            {pending ? t("formScripts.import.applying") : t("formScripts.import.apply")}
          </button>
        )}
        <button type="button" className={BUTTON} onClick={onClose}>
          {t("formScripts.import.close")}
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="text-state-down">
          ■ {error}
        </p>
      )}
      {report !== null && (
        <div className="flex flex-col gap-2">
          <p className="font-medium">
            {report.dry_run ? t("formScripts.import.dryRunDone") : t("formScripts.import.done")}
          </p>
          {nothing && <p className="text-ink-muted">{t("formScripts.import.nothing")}</p>}
          {report.scripts.length > 0 && (
            <div>
              <h3 className="text-data text-ink-muted">{t("formScripts.import.scripts")}</h3>
              <ul className="list-disc pl-5">
                {report.scripts.map((s) => (
                  <li key={s.path}>
                    <span className="font-mono">{s.path}</span> →{" "}
                    <span className="font-mono">{s.script}</span> ({s.runtime})
                    {s.existing === true && (
                      <span className="text-ink-muted"> · {t("formScripts.import.existing")}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.outputs.length > 0 && (
            <div>
              <h3 className="text-data text-ink-muted">{t("formScripts.import.outputs")}</h3>
              <ul className="list-disc pl-5">
                {report.outputs.map((o) => (
                  <li key={`${String(o.form_id)}:${o.output_id}`}>
                    <Link
                      to="/forms"
                      search={{ sel: String(o.form_id) }}
                      className="hover:underline"
                    >
                      {o.form_name}
                    </Link>{" "}
                    · <span className="font-mono">{o.output_id}</span> →{" "}
                    <span className="font-mono">{o.script}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.errors.length > 0 && (
            <div>
              <h3 className="text-data text-state-warn">{t("formScripts.import.errors")}</h3>
              <ul className="list-disc pl-5">
                {report.errors.map((e) => (
                  <li key={`${String(e.form_id)}:${e.output_id}`}>
                    <Link
                      to="/forms"
                      search={{ sel: String(e.form_id) }}
                      className="hover:underline"
                    >
                      {e.form_name}
                    </Link>{" "}
                    · <span className="font-mono">{e.output_id}</span>: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

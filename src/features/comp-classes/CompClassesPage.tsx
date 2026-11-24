import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CollectorList, type ListColumn } from "@/components/opensvc/CollectorList";
import type { ColumnFamily } from "@/components/opensvc/ColumnFamily";
import { FLAG_FILTER_OPTIONS } from "@/components/opensvc/filter-options";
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
import { CompClassPanel, type ClassDraft } from "./CompClassPanel";
import { useCompClasses, type CompClass } from "./comp-classes-api";

/** A class as a row of the list. */
interface CompClassRow {
  name: string;
  /** "T" or "F", as the flags of the other lists. */
  builtin: string;
  fixable: string;
  prefix: string;
  aliases: string;
  description: string;
  /** Why the archive leaves out a class of the collector, "" when it ships. */
  error: string;
  changed_date?: string;
  changed_author?: string;
  changed_subject?: string;
}

function toRow(c: CompClass): CompClassRow {
  return {
    name: c.name,
    builtin: c.builtin ? "T" : "F",
    fixable: c.fixable ? "T" : "F",
    prefix: c.prefix,
    aliases: c.aliases.join(", "),
    // The first line: the list shows a summary, the panel the whole.
    description:
      c.description
        .trim()
        .split("\n")[0]
        ?.replace(/^\*\s*/, "") ?? "",
    error: c.error ?? "",
    changed_date: c.changed?.date,
    changed_author: c.changed?.author,
    changed_subject: c.changed?.subject,
  };
}

const PROPS = [
  "name",
  "builtin",
  "fixable",
  "prefix",
  "aliases",
  "description",
  "error",
  "changed_date",
  "changed_author",
  "changed_subject",
] as const satisfies readonly (keyof CompClassRow)[];

const DEFAULT_COLS: string[] = [
  "name",
  "builtin",
  "fixable",
  "description",
  "error",
  "changed_date",
];

const DEFAULT_SORT = ["name"];

const FAMILY: Record<string, ColumnFamily> = {
  changed_date: "time",
  changed_author: "team",
};

const read: ReadProp<CompClassRow> = (row, prop) =>
  (row as unknown as Record<string, string | undefined>)[prop];

/**
 * The classes of the compliance objects the om3 agents run, in Lua: the
 * builtin ones, shipped with the collector, and those a CompManager writes
 * here. A class of the collector is a commit of the modules repository, saved
 * when it passes its tests on mock hosts; the archive om node compliance
 * update installs brings it to the nodes. A builtin class is not changed: it
 * is copied under another name.
 */
export function CompClassesPage() {
  const { t } = useTranslation();
  const prefs = useViewPrefs("compClasses");
  const search = resolveListSearch(
    withSavedSearch(useSearch({ from: "/compliance/classes" }), prefs),
    DEFAULT_SORT,
  );
  const navigate = useNavigate({ from: "/compliance/classes" });
  const classes = useCompClasses();
  const privileges = useEffectivePrivileges();
  const canEdit = privileges.data !== undefined && hasPrivilege(privileges.data, ["CompManager"]);
  const [draft, setDraft] = useState<ClassDraft | undefined>();

  const all = (classes.data ?? []).map(toRow);
  const page = localPage(all, search, read);

  function update(next: Partial<ResolvedListSearch>) {
    // Choosing a row ends a class being written: the two drawers would overlap.
    if (next.sel !== undefined) setDraft(undefined);
    prefs.saveSearch(next);
    void navigate({
      search: (previous) => mergeSearch(previous, next),
      resetScroll: resetsScroll(next),
    });
  }

  const columns: ListColumn<CompClassRow>[] = PROPS.map((prop) => ({
    prop,
    labelKey: `compClasses.fields.${prop}`,
    family: FAMILY[prop] ?? "state",
    filter:
      prop === "builtin" || prop === "fixable"
        ? { kind: "enum" as const, options: FLAG_FILTER_OPTIONS }
        : undefined,
    render: (row: CompClassRow) => {
      switch (prop) {
        case "name":
        case "prefix":
        case "aliases":
          return <span className="font-mono">{row[prop]}</span>;
        case "builtin":
          return row.builtin === "T" ? t("compClasses.builtin") : t("compClasses.custom");
        case "fixable":
          return row.fixable === "T" ? t("compClasses.yes") : t("compClasses.no");
        case "error":
          return row.error === "" ? null : (
            <span className="text-state-warn">
              <span aria-hidden="true">▲</span> {row.error}
            </span>
          );
        case "changed_date":
          return <DateTime value={row.changed_date} />;
        default:
          return row[prop];
      }
    },
  }));

  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <ObjectIcon kind="compClass" className="h-5 w-5" />
          {t("compClasses.title")}
        </h1>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              update({ sel: undefined });
              setDraft({});
            }}
            className="h-7 rounded-(--radius-control) bg-accent px-3 font-medium text-accent-ink"
          >
            {t("compClasses.new")}
          </button>
        )}
      </div>
      <p className="mb-3 max-w-3xl text-ink-muted">{t("compClasses.intro")}</p>

      <CollectorList
        viewPrefs={prefs}
        valueStats={(prop, filters) => Promise.resolve(localValueStats(all, prop, filters, read))}
        columns={columns}
        defaultCols={DEFAULT_COLS}
        rows={page.rows}
        rowId={(row) => row.name}
        search={search}
        onChange={update}
        isPending={classes.isPending}
        isFetching={classes.isFetching}
        errorMessage={classes.isError ? classes.error.message : null}
        hasMore={page.hasMore}
        total={page.total}
        exportPage={(p) => Promise.resolve(localPage(all, { ...search, ...p }, read))}
        filterable
      />

      <CompClassPanel
        name={draft !== undefined ? undefined : search.sel}
        draft={draft}
        canEdit={canEdit}
        onClose={() => {
          setDraft(undefined);
          update({ sel: undefined });
        }}
        onCreated={(name) => {
          setDraft(undefined);
          update({ sel: name });
        }}
        onCopy={(next) => {
          update({ sel: undefined });
          setDraft(next);
        }}
      />
    </section>
  );
}

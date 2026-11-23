import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CollectorList, type ListColumn } from "@/components/opensvc/CollectorList";
import { CrossLink } from "@/components/opensvc/CrossLink";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { DateTime } from "@/components/ui/DateTime";
import { SlideOver } from "@/components/ui/SlideOver";
import { filterKey, filtersKey } from "@/lib/column-filters";
import {
  mergeSearch,
  resetsScroll,
  resolveListSearch,
  visibleProps,
  type ResolvedListSearch,
} from "@/lib/list-search";
import { useViewPrefs, withSavedSearch } from "@/lib/user-prefs";
import {
  BMC_EVENT_PROPS,
  RECENT_EVENTS,
  bmcEventStats,
  bmcHealthClass,
  fetchBmcEvents,
  useBmcEvent,
  useRecentBmcEvents,
  type BmcEventRow,
} from "./bmc-api";
import { ErrorLine, Prop } from "./BmcParts";

const DEFAULT_SORT = ["-created"];

/** Columns shown by default: when, how severe, on which server, what. */
const DEFAULT_COLS = ["created", "severity", "nodename", "log", "sensor", "message"];

const SEVERITIES = ["Critical", "Warning", "OK"];

const DATES = new Set(["created", "collected"]);

const text = (value: unknown) =>
  value === undefined || value === null || value === "" ? undefined : String(value);

/** The severity of an entry, colored as the health of the components. */
export function BmcSeverity({ severity }: { severity: string | undefined }) {
  const { t } = useTranslation();
  if (severity === undefined || severity === "") return null;
  return (
    <span
      className={`inline-block rounded-full px-2 whitespace-nowrap ${bmcHealthClass(severity)}`}
    >
      {SEVERITIES.includes(severity) ? t(`bmc.health.${severity}`) : severity}
    </span>
  );
}

/** The message of an entry, and its repair when the IML marks it repaired. */
function EventMessage({ row }: { row: BmcEventRow }) {
  const { t } = useTranslation();
  return (
    <span>
      {row.message}
      {row.repaired === true && (
        <span className="ml-1 text-ink-muted">({t("bmc.events.repaired")})</span>
      )}
    </span>
  );
}

const COLUMNS: ListColumn<BmcEventRow>[] = BMC_EVENT_PROPS.map((prop) => ({
  prop,
  labelKey: `bmc.events.fields.${prop}`,
  family:
    prop === "nodename" || prop === "node_id"
      ? ("node" as const)
      : prop === "app"
        ? ("app" as const)
        : prop === "severity" || prop === "repaired"
          ? ("state" as const)
          : DATES.has(prop)
            ? ("time" as const)
            : ("node" as const),
  numeric: prop === "id" || prop === "endpoint_id",
  filter:
    prop === "severity"
      ? {
          kind: "enum" as const,
          options: SEVERITIES.map((s) => ({ value: s, labelKey: `bmc.health.${s}` })),
        }
      : prop === "log"
        ? {
            kind: "enum" as const,
            options: ["iml", "sel"].map((l) => ({ value: l, labelKey: `bmc.events.logs.${l}` })),
          }
        : prop === "repaired"
          ? {
              kind: "enum" as const,
              options: [
                { value: "1", labelKey: "detail.yes" },
                { value: "0", labelKey: "detail.no" },
              ],
            }
          : undefined,
  render: (row: BmcEventRow) => {
    switch (prop) {
      case "severity":
        return <BmcSeverity severity={row.severity} />;
      case "nodename":
        return row.node_id === undefined || row.node_id === "" ? undefined : (
          <CrossLink kind="node" id={row.node_id}>
            {row.nodename === "" ? row.node_id : row.nodename}
          </CrossLink>
        );
      case "app":
        return row.app === undefined || row.app === "" ? undefined : (
          <CrossLink kind="app" id={row.app}>
            {row.app}
          </CrossLink>
        );
      case "address":
        return text(row.address) === undefined ? undefined : (
          <span className="font-mono">{row.address}</span>
        );
      case "log":
        return <LogName log={row.log} />;
      case "message":
        return <EventMessage row={row} />;
      case "repaired":
        return row.repaired === undefined ? undefined : row.repaired ? "✓" : "—";
      default: {
        const value = row[prop];
        if (DATES.has(prop) && typeof value === "string" && value !== "")
          return <DateTime value={value} />;
        return text(value);
      }
    }
  },
}));

function LogName({ log }: { log: string | undefined }) {
  const { t } = useTranslation();
  if (log === undefined || log === "") return null;
  return <>{t(`bmc.events.logs.${log}`, { defaultValue: log })}</>;
}

const ALL_PROPS = COLUMNS.map((c) => c.prop);

/** The props asked for: the columns shown, the id, and what their cells need. */
function queryProps(cols: string[] | undefined): string {
  const shown = visibleProps(cols, DEFAULT_COLS, ALL_PROPS);
  const extra = [
    ...(shown.includes("nodename") ? ["node_id"] : []),
    ...(shown.includes("message") ? ["repaired"] : []),
  ];
  return [...new Set(["id", ...shown, ...extra])].join(",");
}

function useEvents(search: ResolvedListSearch) {
  return useQuery({
    queryKey: [
      "bmc",
      "events",
      search.sort,
      search.offset,
      search.limit,
      search.cols,
      filtersKey(search.filters),
    ],
    meta: { liveTables: ["bmc_events"] },
    placeholderData: keepPreviousData,
    queryFn: () => fetchBmcEvents(search, queryProps(search.cols)),
  });
}

/**
 * The entries of the logs of events of the servers, the IML of the iLO and the
 * SEL of the iDRAC, a list as the others: sorted, the newest first by default,
 * filtered, its columns chosen; a click on a row opens the entry in a panel.
 */
export function EventsTab() {
  const { t } = useTranslation();
  const prefs = useViewPrefs("bmcEvents");
  const raw = useSearch({ from: "/bmc" });
  const search = resolveListSearch(withSavedSearch(raw, prefs), DEFAULT_SORT);
  const navigate = useNavigate({ from: "/bmc" });
  const { data, isPending, isError, error, isFetching } = useEvents(search);

  function update(next: Partial<ResolvedListSearch>) {
    prefs.saveSearch(next);
    void navigate({
      search: (previous) => mergeSearch(previous, next),
      resetScroll: resetsScroll(next),
    });
  }

  const selected = useBmcEvent(search.sel);

  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-3xl text-ink-muted">{t("bmc.events.intro")}</p>
      <CollectorList
        viewPrefs={prefs}
        columns={COLUMNS}
        defaultCols={DEFAULT_COLS}
        rows={data?.rows ?? []}
        rowId={(row) => (row.id === undefined ? undefined : String(row.id))}
        search={search}
        onChange={update}
        isPending={isPending}
        isFetching={isFetching}
        errorMessage={isError ? error.message : null}
        hasMore={data?.hasMore ?? false}
        exportPage={(page) => fetchBmcEvents({ ...search, ...page }, queryProps(page.cols))}
        total={data?.total}
        valueStats={bmcEventStats}
        filterable
      />
      <EventPanel
        open={search.sel !== undefined}
        event={selected.data ?? undefined}
        error={selected.isError ? selected.error.message : undefined}
        onClose={() => {
          update({ sel: undefined });
        }}
      />
    </div>
  );
}

/** An entry of a log of events, all it tells, its BMC and its node. */
function EventPanel({
  open,
  event,
  error,
  onClose,
}: {
  open: boolean;
  event: BmcEventRow | undefined;
  error: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SlideOver
      open={open}
      title={t("bmc.events.one")}
      leading={<ObjectIcon kind="bmc" className="h-5 w-5" />}
      onClose={onClose}
      closeLabel={t("detail.close")}
      resizeLabel={t("detail.resize")}
    >
      {error !== undefined && <ErrorLine message={error} />}
      {event !== undefined && (
        <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
          <Prop label={t("bmc.events.fields.created")}>
            {event.created !== undefined && <DateTime value={event.created} />}
          </Prop>
          <Prop label={t("bmc.events.fields.severity")}>
            <BmcSeverity severity={event.severity} />
          </Prop>
          <Prop label={t("bmc.events.fields.message")}>
            <EventMessage row={event} />
          </Prop>
          <Prop label={t("bmc.events.fields.sensor")}>{event.sensor || "—"}</Prop>
          <Prop label={t("bmc.events.fields.message_id")}>
            <span className="font-mono">{event.message_id || "—"}</span>
          </Prop>
          <Prop label={t("bmc.events.fields.log")}>
            <LogName log={event.log} /> · <span className="font-mono">{event.entry_id}</span>
          </Prop>
          <Prop label={t("bmc.events.fields.nodename")}>
            {event.node_id === undefined || event.node_id === "" ? (
              <span className="text-ink-muted">{t("bmc.noNode")}</span>
            ) : (
              <CrossLink kind="node" id={event.node_id}>
                {event.nodename === "" ? event.node_id : event.nodename}
              </CrossLink>
            )}
          </Prop>
          <Prop label={t("bmc.events.fields.address")}>
            <Link
              to="/bmc"
              search={{ sel: String(event.endpoint_id) }}
              className="font-mono text-accent hover:underline"
            >
              {event.address}
            </Link>
          </Prop>
          <Prop label={t("bmc.events.fields.collected")}>
            {event.collected !== undefined && <DateTime value={event.collected} />}
          </Prop>
        </dl>
      )}
    </SlideOver>
  );
}

/**
 * The newest entries of the logs of events of a node or of a BMC, and a link
 * to all of them in the list of the events.
 */
export function BmcRecentEvents({
  prop,
  id,
  section = false,
}: {
  prop: "node_id" | "endpoint_id";
  id: string;
  /** A section of a panel, its title as those of the other sections. */
  section?: boolean;
}) {
  const { t } = useTranslation();
  const events = useRecentBmcEvents(prop, id);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        {section ? (
          <h2 className="font-semibold">{t("bmc.events.recent")}</h2>
        ) : (
          <h4 className="font-medium">{t("bmc.events.recent")}</h4>
        )}
        <Link
          to="/bmc"
          search={{ section: "events", [filterKey(prop)]: `eq:${id}` }}
          className="ml-auto text-accent hover:underline"
        >
          {t("bmc.events.all")}
        </Link>
      </div>
      {events.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : events.isError ? (
        <ErrorLine message={events.error.message} />
      ) : events.data.length === 0 ? (
        <p className="text-ink-muted">{t("bmc.events.none")}</p>
      ) : (
        <table className="w-full border-collapse text-data">
          <caption className="sr-only">
            {t("bmc.events.recentCaption", { count: RECENT_EVENTS })}
          </caption>
          <tbody>
            {events.data.map((e) => (
              <tr key={e.id} className="border-b border-line/40 align-top last:border-b-0">
                <td className="py-1 pr-2 whitespace-nowrap">
                  {e.created !== undefined && <DateTime value={e.created} />}
                </td>
                <td className="py-1 pr-2">
                  <BmcSeverity severity={e.severity} />
                </td>
                <td className="py-1">
                  <EventMessage row={e} />
                  {e.sensor !== undefined && e.sensor !== "" && (
                    <span className="text-ink-muted"> · {e.sensor}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

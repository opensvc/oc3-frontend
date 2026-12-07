import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FlashScope } from "@/components/opensvc/Flash";
import { RelatedTable, type RelatedColumn } from "@/components/opensvc/RelatedTable";
import { DateTime } from "@/components/ui/DateTime";
import { SearchBox } from "@/components/ui/SearchBox";
import { filterKey } from "@/lib/column-filters";
import { matchesSearch } from "@/lib/search-match";
import {
  NODE_BMC_EVENTS_LIMIT,
  useBmcEnabled,
  useNodeBmcEvents,
  type BmcEventRow,
} from "./bmc-api";
import { BmcSeverity } from "./BmcEventsTab";

/**
 * The entries of the logs of events of the BMC of a node (IML, SEL), the
 * newest first: the BMC tab of the Logs of the node panel. The latest
 * `NODE_BMC_EVENTS_LIMIT` show here; the Events tab of the BMC page, filtered
 * on the node, has them all.
 */
export function NodeBmcEvents({ nodeId }: { nodeId: string; locale: string }) {
  const { t } = useTranslation();
  const enabled = useBmcEnabled();
  const events = useNodeBmcEvents(nodeId, enabled);
  const all = events.data?.rows ?? [];
  const total = events.data?.total;
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const rows = all.filter((row) =>
    matchesSearch(
      needle,
      row.created,
      row.severity,
      row.address,
      row.log,
      row.sensor,
      row.message_id,
      row.message,
    ),
  );

  const columns: RelatedColumn<BmcEventRow>[] = [
    {
      key: "created",
      label: t("bmc.events.fields.created"),
      render: (row) => (row.created === undefined ? null : <DateTime value={row.created} />),
    },
    {
      key: "severity",
      label: t("bmc.events.fields.severity"),
      render: (row) => <BmcSeverity severity={row.severity} />,
    },
    {
      key: "log",
      label: t("bmc.events.fields.log"),
      render: (row) =>
        row.log === undefined ? null : t(`bmc.events.logs.${row.log}`, { defaultValue: row.log }),
    },
    { key: "sensor", label: t("bmc.events.fields.sensor"), render: (row) => row.sensor },
    {
      key: "message",
      label: t("bmc.events.fields.message"),
      grow: true,
      render: (row) => (
        <span>
          {row.message}
          {row.repaired === true && (
            <span className="ml-1 text-ink-muted">({t("bmc.events.repaired")})</span>
          )}
          {row.message_id !== undefined && row.message_id !== "" && (
            <span className="block font-mono text-ink-muted">{row.message_id}</span>
          )}
        </span>
      ),
    },
  ];

  if (!enabled) return <p className="text-ink-muted">{t("bmc.disabled")}</p>;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} label={t("bmc.events.search")} />
        {events.isSuccess && (
          <p role="status" className="text-ink-muted tabular-nums">
            {needle === ""
              ? t("bmc.events.count", { count: all.length })
              : t("bmc.events.matching", { count: rows.length, total: all.length })}
          </p>
        )}
      </div>
      {/* Rows a search brings back are no live update: they do not flash. */}
      <FlashScope subject={needle}>
        <RelatedTable
          columns={columns}
          groups={[{ key: "all", label: "", rows }]}
          rowKey={(row) => String(row.id)}
          isPending={events.isPending}
          errorMessage={events.isError ? events.error.message : null}
          empty={needle === "" ? t("bmc.events.nodeEmpty") : t("bmc.events.noMatch")}
          caption={t("bmc.events.title")}
        />
      </FlashScope>
      {all.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 text-ink-muted">
          {events.data?.hasMore === true &&
            t("bmc.events.latest", {
              count: NODE_BMC_EVENTS_LIMIT,
              total: total ?? NODE_BMC_EVENTS_LIMIT,
            })}
          <Link
            to="/bmc"
            search={{ section: "events", [filterKey("node_id")]: `eq:${nodeId}` }}
            className="text-accent hover:underline"
          >
            {t("bmc.events.all")}
          </Link>
        </p>
      )}
    </div>
  );
}

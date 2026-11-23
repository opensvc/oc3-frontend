import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CollectorList, type ListColumn } from "@/components/opensvc/CollectorList";
import { CrossLink } from "@/components/opensvc/CrossLink";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { useHasPrivilege } from "@/lib/api/effective-privileges";
import { filtersKey } from "@/lib/column-filters";
import {
  mergeSearch,
  resetsScroll,
  resolveListSearch,
  visibleProps,
  type ResolvedListSearch,
} from "@/lib/list-search";
import { useViewPrefs, withSavedSearch } from "@/lib/user-prefs";
import {
  BMC_ENDPOINT_PROPS,
  BMC_KEY,
  applyEndpoint,
  bmcEndpointIds,
  bmcEndpointStats,
  deleteEndpoint,
  eachOf,
  endpointInput,
  fetchBmcEndpoints,
  fetchEndpoint,
  refreshEndpoint,
  updateEndpoint,
  useBmcCredentials,
  useBmcPollers,
  useBmcStatus,
  type BmcEndpointRow,
  type BmcState,
} from "./bmc-api";
import { BmcEndpointPanel, type BmcPanelState } from "./BmcEndpointPanel";
import { BUTTON, BmcHealthBadge, BmcStateBadge, PRIMARY, SELECT } from "./BmcParts";

const DEFAULT_SORT = ["address"];

/** Columns shown by default: which BMC, of which node, in which state and health. */
const DEFAULT_COLS = [
  "address",
  "nodename",
  "state",
  "health",
  "last_collect",
  "poller_name",
  "credential_name",
];

const STATES: BmcState[] = [
  "new",
  "ok",
  "pending",
  "unreachable",
  "auth_failed",
  "error",
  "unmatched",
  "ambiguous",
  "mismatch",
];

const DATES = new Set(["last_collect", "last_health", "refresh_requested", "created", "updated"]);

const text = (value: unknown) =>
  value === undefined || value === null || value === "" ? undefined : String(value);

const COLUMNS: ListColumn<BmcEndpointRow>[] = BMC_ENDPOINT_PROPS.map((prop) => ({
  prop,
  labelKey: `bmc.list.${prop}`,
  family:
    prop === "nodename" || prop === "node_id" || prop === "app"
      ? prop === "app"
        ? ("app" as const)
        : ("node" as const)
      : prop === "state" || prop === "health" || prop === "last_error"
        ? ("state" as const)
        : DATES.has(prop)
          ? ("time" as const)
          : prop === "credential_name" || prop === "insecure"
            ? ("safe" as const)
            : ("node" as const),
  numeric: prop === "id",
  filter:
    prop === "state"
      ? {
          kind: "enum" as const,
          options: STATES.map((s) => ({ value: s, labelKey: `bmc.state.${s}` })),
        }
      : prop === "health"
        ? {
            kind: "enum" as const,
            options: ["Critical", "Warning", "OK"].map((h) => ({
              value: h,
              labelKey: `bmc.health.${h}`,
            })),
          }
        : prop === "insecure" || prop === "approved"
          ? {
              kind: "enum" as const,
              options: [
                { value: "1", labelKey: "detail.yes" },
                { value: "0", labelKey: "detail.no" },
              ],
            }
          : undefined,
  render: (row: BmcEndpointRow) => {
    switch (prop) {
      case "address":
        return <span className="font-mono">{row.address}</span>;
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
      case "state":
        return row.state === undefined ? undefined : (
          <BmcStateBadge state={row.state as BmcState} error={row.last_error} />
        );
      case "health":
        return row.health === undefined ? undefined : (
          <BmcHealthBadge health={row.health} read={row.last_health} />
        );
      case "insecure":
      case "approved": {
        const value = row[prop];
        return value === undefined ? undefined : value ? "✓" : "—";
      }
      case "last_error":
        return row.last_error === "" ? undefined : (
          <span className="text-state-down">{row.last_error}</span>
        );
      default: {
        const value = row[prop];
        if (DATES.has(prop) && typeof value === "string" && value !== "")
          return <DateTime value={value} />;
        return text(value);
      }
    }
  },
}));

const ALL_PROPS = COLUMNS.map((c) => c.prop);

/** The props asked for: the columns shown, the id, and what their cells need. */
function queryProps(cols: string[] | undefined): string {
  const shown = visibleProps(cols, DEFAULT_COLS, ALL_PROPS);
  const extra = [
    ...(shown.includes("nodename") ? ["node_id"] : []),
    ...(shown.includes("state") ? ["last_error"] : []),
    ...(shown.includes("health") ? ["last_health"] : []),
  ];
  return [...new Set(["id", ...shown, ...extra])].join(",");
}

function useEndpoints(search: ResolvedListSearch) {
  return useQuery({
    queryKey: [
      "bmc",
      "endpoints",
      search.sort,
      search.offset,
      search.limit,
      search.cols,
      filtersKey(search.filters),
    ],
    meta: { liveTables: ["bmc_endpoints", "node_bmc", "bmc_health"] },
    // The rows on display stay while the next ones load, as in the other lists.
    placeholderData: keepPreviousData,
    queryFn: () => fetchBmcEndpoints(search, queryProps(search.cols)),
  });
}

/**
 * The BMC, a list as the others: sorted, filtered, its columns chosen; a click
 * on a row opens its panel, which holds its actions; the selection takes the
 * actions on several.
 */
export function EndpointsTab() {
  const { t } = useTranslation();
  const prefs = useViewPrefs("bmc");
  const raw = useSearch({ from: "/bmc" });
  const search = resolveListSearch(withSavedSearch(raw, prefs), DEFAULT_SORT);
  const navigate = useNavigate({ from: "/bmc" });
  const { data, isPending, isError, error, isFetching } = useEndpoints(search);
  const canChange = useHasPrivilege(["NodeManager"]);
  const manager = useHasPrivilege(["Manager"]);
  const status = useBmcStatus();
  const unattached = status.data?.unattached ?? 0;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);

  function update(next: Partial<ResolvedListSearch>) {
    // Columns, sort, filters and page size follow the account, the rest the URL.
    prefs.saveSearch(next);
    void navigate({
      search: (previous) => mergeSearch(previous, next),
      resetScroll: resetsScroll(next),
    });
  }

  const selectedId = search.sel === undefined ? undefined : Number(search.sel);
  const panel: BmcPanelState = creating
    ? { mode: "create" }
    : selectedId !== undefined && Number.isInteger(selectedId)
      ? { mode: "detail", id: selectedId, editing }
      : undefined;
  const address = data?.rows.find((row) => row.id === selectedId)?.address;
  const withoutNode = search.filters.node_id === "empty";

  return (
    <div className="flex flex-col gap-3">
      {unattached > 0 && !withoutNode && (
        <p role="status" className="text-state-warn">
          ▲ {t("bmc.unattached", { count: unattached })}{" "}
          <button
            type="button"
            onClick={() => {
              update({ filters: { ...search.filters, node_id: "empty" }, offset: 0 });
            }}
            className="text-accent hover:underline"
          >
            {t("bmc.unattachedShow")}
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {canChange && (
          <button
            type="button"
            onClick={() => {
              update({ sel: undefined });
              setCreating(true);
            }}
            className={PRIMARY}
          >
            {t("bmc.declareTitle")}
          </button>
        )}
        {canChange && selectedIds.length > 0 && (
          <BulkActions
            ids={selectedIds}
            manager={manager}
            onDeleted={(ids) => {
              setDeleted(ids);
              if (search.sel !== undefined && ids.includes(search.sel)) update({ sel: undefined });
            }}
          />
        )}
      </div>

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
        exportPage={(page) => fetchBmcEndpoints({ ...search, ...page }, queryProps(page.cols))}
        total={data?.total}
        onSelectionChange={setSelectedIds}
        selectAllMatching={() => bmcEndpointIds(search.filters)}
        unselect={deleted}
        valueStats={bmcEndpointStats}
        filterable
      />

      <BmcEndpointPanel
        state={panel}
        address={address}
        onClose={() => {
          setCreating(false);
          setEditing(false);
          update({ sel: undefined });
        }}
        onEdit={setEditing}
        onSelect={(id) => {
          setCreating(false);
          setEditing(false);
          update({ sel: String(id) });
        }}
      />
    </div>
  );
}

/**
 * The actions on the BMC selected, a page or the whole selection: the
 * credentials and the poller (a Manager's), a refresh, the changes of the
 * pending ones applied, and the deletion. Each BMC is read first, so that a
 * change keeps its other settings.
 */
function BulkActions({
  ids,
  manager,
  onDeleted,
}: {
  ids: string[];
  manager: boolean;
  onDeleted: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const credentials = useBmcCredentials(manager);
  const pollers = useBmcPollers(manager);
  const [credentialId, setCredentialId] = useState("");
  const [pollerId, setPollerId] = useState("");
  const numbers = ids.map(Number).filter(Number.isInteger);
  const run = useMutation({
    mutationFn: (action: (id: number) => Promise<unknown>) => eachOf(numbers, action),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BMC_KEY }),
  });
  const idOf = (value: string) => (value === "none" ? null : Number(value));
  const change = (patch: { credential_id?: number | null; poller_id?: number | null }) => {
    run.mutate(async (id) => {
      const e = await fetchEndpoint(id);
      await updateEndpoint(id, endpointInput(e, patch));
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-ink-muted">{t("bmc.bulk.selected", { count: ids.length })}</span>
      {manager && (
        <>
          <select
            aria-label={t("bmc.bulk.credentials")}
            value={credentialId}
            onChange={(event) => {
              setCredentialId(event.target.value);
            }}
            className={SELECT}
          >
            <option value="">{t("bmc.bulk.credentials")}</option>
            <option value="none">{t("bmc.bulk.noCredentials")}</option>
            {(credentials.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={credentialId === "" || run.isPending}
            onClick={() => {
              change({ credential_id: idOf(credentialId) });
            }}
            className={BUTTON}
          >
            {t("bmc.bulk.assign")}
          </button>
          <select
            aria-label={t("bmc.bulk.poller")}
            value={pollerId}
            onChange={(event) => {
              setPollerId(event.target.value);
            }}
            className={SELECT}
          >
            <option value="">{t("bmc.bulk.poller")}</option>
            <option value="none">{t("bmc.bulk.noPoller")}</option>
            {(pollers.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={pollerId === "" || run.isPending}
            onClick={() => {
              change({ poller_id: idOf(pollerId) });
            }}
            className={BUTTON}
          >
            {t("bmc.bulk.assign")}
          </button>
        </>
      )}
      <button
        type="button"
        disabled={run.isPending}
        onClick={() => {
          run.mutate((id) => refreshEndpoint(id));
        }}
        className={BUTTON}
      >
        {t("bmc.refresh")}
      </button>
      <button
        type="button"
        disabled={run.isPending}
        onClick={() => {
          // the pending ones only: the others have nothing to approve
          run.mutate(async (id) => {
            const e = await fetchEndpoint(id);
            if (e.state === "pending") await applyEndpoint(id);
          });
        }}
        className={BUTTON}
      >
        {t("bmc.bulk.applyPending")}
      </button>
      <ConfirmButton
        label={t("bmc.bulk.delete")}
        question={t("bmc.bulk.deleteQuestion", { count: ids.length })}
        confirmLabel={t("detail.deleteConfirm")}
        cancelLabel={t("detail.cancel")}
        pendingLabel={t("detail.deleting")}
        pending={run.isPending}
        onConfirm={() => {
          const all = [...ids];
          run.mutate((id) => deleteEndpoint(id), {
            onSuccess: (failures) => {
              const failed = new Set(failures.map((f) => String(f.item)));
              onDeleted(all.filter((id) => !failed.has(id)));
            },
          });
        }}
      />
      {run.isPending && <span className="text-ink-muted">{t("bmc.bulk.running")}</span>}
      {run.isSuccess &&
        (run.data.length === 0 ? (
          <span role="status" className="text-state-up">
            {t("bmc.bulk.done", { count: ids.length })}
          </span>
        ) : (
          <div role="alert" className="basis-full text-state-down">
            {run.data.map((f) => (
              <p key={f.item}>
                ■ {f.item}: {f.message}
              </p>
            ))}
          </div>
        ))}
    </div>
  );
}

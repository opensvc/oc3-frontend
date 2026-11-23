import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CrossLink } from "@/components/opensvc/CrossLink";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { SelectionBar } from "@/components/opensvc/SelectionBar";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { PencilIcon, RefreshIcon } from "@/components/ui/icons";
import { TabList } from "@/components/ui/Tabs";
import { tabPanelProps, useTabsId } from "@/components/ui/tabs-ids";
import { useHasPrivilege } from "@/lib/api/effective-privileges";
import {
  BMC_KEY,
  applyEndpoint,
  bmcDegraded,
  deleteEndpoint,
  eachOf,
  endpointInput,
  refreshEndpoint,
  updateEndpoint,
  useBmcCredentials,
  useBmcEndpoints,
  useBmcPollers,
  useBmcStatus,
  BMC_SECTIONS,
  type BmcEndpoint,
  type BmcSection,
} from "./bmc-api";
import { CredentialsTab, PollersTab, RulesTab } from "./BmcAdminTabs";
import { DiscoveryTab } from "./BmcDiscoveryTab";
import { BmcEndpointPanel, type BmcPanelState } from "./BmcEndpointPanel";
import {
  BUTTON,
  BmcHealthBadge,
  BmcStateBadge,
  ErrorLine,
  PRIMARY,
  SELECT,
  TABLE,
  TD,
  TH,
} from "./BmcParts";

/**
 * The BMC of the servers (HPE iLO, Dell iDRAC…): the pollers read them by Redfish
 * and the collector sets the properties of their node from what they report, by
 * the rules of the properties, once an operator approved the first changes. The
 * page shows only when the collector enables the integration (bmc.enable); the
 * pollers and the credentials profiles are a Manager's, the API serving them to a
 * Manager only. The tab and the selected BMC live in the URL; the tab under its
 * own key, `section`, since opening a record elsewhere clears `tab`.
 */
export function BmcPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: "/bmc" });
  const navigate = useNavigate({ from: "/bmc" });
  const status = useBmcStatus();
  const manager = useHasPrivilege(["Manager"]);
  const tabsId = useTabsId();
  const enabled = status.data?.enabled === true;
  const sections = BMC_SECTIONS.filter(
    (s) => manager || (s !== "pollers" && s !== "credentials" && s !== "discovery"),
  );
  const active = sections.find((s) => s === search.section) ?? "endpoints";

  return (
    <section>
      <h1 className="mb-3 flex items-center gap-2 text-title font-semibold">
        <ObjectIcon kind="bmc" className="h-5 w-5" />
        {t("bmc.title")}
      </h1>
      <p className="mb-3 max-w-3xl text-ink-muted">{t("bmc.intro")}</p>
      {status.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : !enabled ? (
        <p className="text-ink-muted">{t("bmc.disabled")}</p>
      ) : (
        <>
          {manager && status.data?.pollers === 0 && (
            <p className="mb-3 text-state-warn">▲ {t("bmc.noPoller")}</p>
          )}
          <div className="mb-4">
            <TabList
              tabs={sections.map((key) => ({ key, label: t(`bmc.tabs.${key}`) }))}
              active={active}
              onChange={(key) => {
                void navigate({
                  search: (previous) => ({
                    ...previous,
                    section: key === "endpoints" ? undefined : (key as BmcSection),
                  }),
                });
              }}
              label={t("bmc.title")}
              idPrefix={tabsId}
            />
          </div>
          <div {...tabPanelProps(tabsId, active)} className="outline-none">
            {active === "endpoints" && (
              <EndpointsTab
                sel={search.sel}
                onSelect={(sel) => {
                  void navigate({ search: (previous) => ({ ...previous, sel }) });
                }}
              />
            )}
            {active === "discovery" && <DiscoveryTab />}
            {active === "pollers" && <PollersTab />}
            {active === "credentials" && <CredentialsTab />}
            {active === "rules" && <RulesTab manager={manager} />}
          </div>
        </>
      )}
    </section>
  );
}

/** The BMC, a row each, ticked for the actions on several, one opening its panel. */
function EndpointsTab({
  sel,
  onSelect,
}: {
  sel: string | undefined;
  onSelect: (sel: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const endpoints = useBmcEndpoints();
  // Declaring and changing a BMC: a Manager, or a NodeManager for the nodes they
  // are responsible for, which the API checks.
  const canChange = useHasPrivilege(["NodeManager"]);
  const manager = useHasPrivilege(["Manager"]);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const selectedId = sel === undefined ? undefined : Number(sel);
  const selected = endpoints.data?.find((e) => e.id === selectedId);
  const panel: BmcPanelState = creating
    ? { mode: "create" }
    : selectedId !== undefined && Number.isInteger(selectedId)
      ? { mode: "detail", id: selectedId, editing }
      : undefined;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: BMC_KEY });
  const refresh = useMutation({ mutationFn: refreshEndpoint, onSettled: invalidate });
  const remove = useMutation({
    mutationFn: deleteEndpoint,
    onSuccess: async (_, id) => {
      if (id === selectedId) onSelect(undefined);
      await invalidate();
    },
  });

  function open(id: number, edit: boolean) {
    setCreating(false);
    setEditing(edit);
    onSelect(String(id));
  }

  const [onlyDegraded, setOnlyDegraded] = useState(false);
  const [withoutNode, setWithoutNode] = useState(false);
  const status = useBmcStatus();
  const unattached = status.data?.unattached ?? 0;
  const all = endpoints.data ?? [];
  const rows = all.filter(
    (e) => (!onlyDegraded || bmcDegraded(e.health)) && (!withoutNode || e.node_id === ""),
  );
  const tickedRows = rows.filter((e) => ticked.has(e.id));
  const allTicked = rows.length > 0 && tickedRows.length === rows.length;

  return (
    <div className="flex flex-col gap-3">
      {unattached > 0 && !withoutNode && (
        <p role="status" className="text-state-warn">
          ▲ {t("bmc.unattached", { count: unattached })}{" "}
          <button
            type="button"
            onClick={() => {
              setWithoutNode(true);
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
              onSelect(undefined);
              setCreating(true);
            }}
            className={PRIMARY}
          >
            {t("bmc.declareTitle")}
          </button>
        )}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={onlyDegraded}
            onChange={() => {
              setOnlyDegraded((v) => !v);
            }}
            className="accent-(--accent)"
          />
          {t("bmc.onlyDegraded")}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={withoutNode}
            onChange={() => {
              setWithoutNode((v) => !v);
            }}
            className="accent-(--accent)"
          />
          {t("bmc.withoutNode")}
        </label>
        <SelectionBar
          count={tickedRows.length}
          onClear={() => {
            setTicked(new Set());
          }}
        >
          <BulkActions
            endpoints={tickedRows}
            manager={manager}
            canChange={canChange}
            onDone={invalidate}
          />
        </SelectionBar>
      </div>
      {refresh.isError && <ErrorLine message={refresh.error.message} />}
      {remove.isError && <ErrorLine message={remove.error.message} />}
      {endpoints.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : endpoints.isError ? (
        <ErrorLine message={endpoints.error.message} />
      ) : all.length === 0 ? (
        <p className="text-ink-muted">{t("bmc.empty")}</p>
      ) : rows.length === 0 ? (
        <p className="text-ink-muted">
          {onlyDegraded && !withoutNode ? t("bmc.noneDegraded") : t("bmc.noneFiltered")}
        </p>
      ) : (
        <div className={TABLE}>
          <table className="w-full border-collapse text-data">
            <caption className="sr-only">{t("bmc.tabs.endpoints")}</caption>
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                <th scope="col" className="w-8 px-3 py-1.5">
                  <input
                    type="checkbox"
                    aria-label={t("list.selectAll")}
                    checked={allTicked}
                    onChange={() => {
                      setTicked(allTicked ? new Set() : new Set(rows.map((e) => e.id)));
                    }}
                    className="accent-(--accent)"
                  />
                </th>
                {[
                  "address",
                  "node",
                  "state",
                  "health",
                  "last_collect",
                  "poller",
                  "credentials",
                ].map((key) => (
                  <th key={key} scope="col" className={TH}>
                    {t(`bmc.fields.${key}`)}
                  </th>
                ))}
                <th scope="col" className={TH}>
                  <span className="sr-only">{t("bmc.fields.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr
                  key={e.id}
                  className={`border-b border-line/60 align-top last:border-b-0 ${
                    e.id === selectedId ? "bg-accent-soft" : ""
                  }`}
                >
                  <td className="px-3 py-1.5">
                    <input
                      type="checkbox"
                      aria-label={t("bmc.selectRow", { address: e.address })}
                      checked={ticked.has(e.id)}
                      onChange={() => {
                        setTicked((previous) => {
                          const next = new Set(previous);
                          if (next.has(e.id)) next.delete(e.id);
                          else next.add(e.id);
                          return next;
                        });
                      }}
                      className="accent-(--accent)"
                    />
                  </td>
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <button
                      type="button"
                      onClick={() => {
                        open(e.id, false);
                      }}
                      className="font-mono font-medium text-accent hover:underline"
                    >
                      {e.address}
                    </button>
                  </th>
                  <td className={TD}>
                    {e.node_id === "" ? (
                      <span className="text-ink-muted">{t("bmc.noNode")}</span>
                    ) : (
                      <CrossLink kind="node" id={e.node_id}>
                        {e.nodename === "" ? e.node_id : e.nodename}
                      </CrossLink>
                    )}
                  </td>
                  <td className={TD}>
                    <BmcStateBadge state={e.state} error={e.last_error} />
                  </td>
                  <td className={TD}>
                    <BmcHealthBadge health={e.health} read={e.last_health} />
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>
                    {e.last_collect === null || e.last_collect === undefined ? (
                      <span className="text-ink-muted">{t("bmc.never")}</span>
                    ) : (
                      <DateTime value={e.last_collect} />
                    )}
                  </td>
                  <td className={TD}>
                    {e.poller_name === "" ? (
                      <span className="text-ink-muted">—</span>
                    ) : (
                      e.poller_name
                    )}
                  </td>
                  <td className={TD}>
                    {e.credential_name === "" ? (
                      <span className="text-ink-muted">—</span>
                    ) : (
                      e.credential_name
                    )}
                  </td>
                  <td className={`${TD} text-right whitespace-nowrap`}>
                    {canChange && (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          title={t("bmc.refresh")}
                          disabled={refresh.isPending && refresh.variables === e.id}
                          onClick={() => {
                            refresh.mutate(e.id);
                          }}
                          className="text-ink-muted hover:text-ink disabled:opacity-40"
                        >
                          <RefreshIcon className="h-4 w-4" />
                          <span className="sr-only">{t("bmc.refresh")}</span>
                        </button>
                        <button
                          type="button"
                          title={t("bmc.edit")}
                          onClick={() => {
                            open(e.id, true);
                          }}
                          className="text-ink-muted hover:text-ink"
                        >
                          <PencilIcon className="h-4 w-4" />
                          <span className="sr-only">{t("bmc.edit")}</span>
                        </button>
                        <ConfirmButton
                          inline
                          label={t("bmc.delete")}
                          question={t("bmc.deleteQuestion", { address: e.address })}
                          confirmLabel={t("detail.deleteConfirm")}
                          cancelLabel={t("detail.cancel")}
                          pendingLabel={t("detail.deleting")}
                          pending={remove.isPending && remove.variables === e.id}
                          onConfirm={() => {
                            remove.mutate(e.id);
                          }}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <BmcEndpointPanel
        state={panel}
        endpoint={selected}
        onClose={() => {
          setCreating(false);
          setEditing(false);
          onSelect(undefined);
        }}
        onEdit={setEditing}
        onSelect={(id) => {
          open(id, false);
        }}
      />
    </div>
  );
}

/**
 * The actions on the ticked BMC: assigning a credentials profile or a poller, a
 * Manager's since only a Manager reads their lists, and asking a refresh. Each
 * BMC is changed on its own, its other settings kept; the refusals are listed.
 */
function BulkActions({
  endpoints,
  manager,
  canChange,
  onDone,
}: {
  endpoints: BmcEndpoint[];
  manager: boolean;
  canChange: boolean;
  onDone: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const credentials = useBmcCredentials(manager);
  const pollers = useBmcPollers(manager);
  const [credentialId, setCredentialId] = useState("");
  const [pollerId, setPollerId] = useState("");
  const run = useMutation({
    mutationFn: (action: (e: BmcEndpoint) => Promise<unknown>) => eachOf(endpoints, action),
    onSettled: onDone,
  });
  const idOf = (value: string) => (value === "none" ? null : Number(value));
  const pending = endpoints.filter((e) => e.state === "pending");

  if (!canChange) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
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
              const credential_id = idOf(credentialId);
              run.mutate((e) => updateEndpoint(e.id, endpointInput(e, { credential_id })));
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
              const poller_id = idOf(pollerId);
              run.mutate((e) => updateEndpoint(e.id, endpointInput(e, { poller_id })));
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
          run.mutate((e) => refreshEndpoint(e.id));
        }}
        className={BUTTON}
      >
        {t("bmc.refresh")}
      </button>
      {pending.length > 0 && (
        <button
          type="button"
          disabled={run.isPending}
          onClick={() => {
            // the pending ones only: the others have nothing to approve
            run.mutate((e) => (e.state === "pending" ? applyEndpoint(e.id) : Promise.resolve()));
          }}
          className={BUTTON}
        >
          {t("bmc.bulk.apply", { count: pending.length })}
        </button>
      )}
      <ConfirmButton
        label={t("bmc.bulk.delete")}
        question={t("bmc.bulk.deleteQuestion", { count: endpoints.length })}
        confirmLabel={t("detail.deleteConfirm")}
        cancelLabel={t("detail.cancel")}
        pendingLabel={t("detail.deleting")}
        pending={run.isPending}
        onConfirm={() => {
          run.mutate((e) => deleteEndpoint(e.id));
        }}
      />
      {run.isPending && <span className="text-ink-muted">{t("bmc.bulk.running")}</span>}
      {run.isSuccess &&
        (run.data.length === 0 ? (
          <span role="status" className="text-state-up">
            {t("bmc.bulk.done", { count: endpoints.length })}
          </span>
        ) : (
          <div role="alert" className="basis-full text-state-down">
            {run.data.map((f) => (
              <p key={f.item.id}>
                ■ {f.item.address}: {f.message}
              </p>
            ))}
          </div>
        ))}
    </div>
  );
}

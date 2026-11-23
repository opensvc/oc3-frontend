import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { BmcRecentEvents } from "./BmcEventsTab";
import { DateTime } from "@/components/ui/DateTime";
import { useHasPrivilege } from "@/lib/api/effective-privileges";
import {
  BMC_KEY,
  applyEndpoint,
  bmcWebUrl,
  createEndpoint,
  nodeBmcKey,
  refreshEndpoint,
  useBmcCredentials,
  useBmcEnabled,
  useBmcPollers,
  useFieldLabel,
  useNodeBmc,
  type BmcEndpointDetail,
} from "./bmc-api";
import {
  BUTTON,
  BmcHealthBadge,
  BmcHealthComponents,
  BmcStateBadge,
  ErrorLine,
  INPUT,
  PRIMARY,
  SELECT,
} from "./BmcParts";

/**
 * The BMC of a node, under its hardware properties, when the BMC integration is
 * on: the address opening its web interface, the state of its last collect, and
 * the changes waiting for an approval. `editable` tells the user may change the
 * node (a NodeManager responsible for it); a Manager may anyway. Nothing at all
 * while the integration is off, or not known to be on.
 */
export function NodeBmcSection({ nodeId, editable }: { nodeId: string; editable: boolean }) {
  const { t } = useTranslation();
  const enabled = useBmcEnabled();
  const manager = useHasPrivilege(["Manager"]);
  const canChange = editable || manager;
  const bmcs = useNodeBmc(nodeId, enabled);
  const [associating, setAssociating] = useState(false);
  if (!enabled) return null;

  return (
    <section aria-label={t("bmc.node.title")} className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 font-semibold text-ink-muted">
        <ObjectIcon kind="bmc" />
        {t("bmc.node.title")}
      </h3>
      {bmcs.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : bmcs.isError ? (
        <ErrorLine message={bmcs.error.message} />
      ) : (
        <>
          {bmcs.data.length === 0 && <p className="text-ink-muted">{t("bmc.node.none")}</p>}
          {bmcs.data.map((detail) => (
            <NodeBmcEntry
              key={detail.endpoint.id}
              nodeId={nodeId}
              detail={detail}
              canChange={canChange}
            />
          ))}
          {bmcs.data.length > 0 && <BmcRecentEvents prop="node_id" id={nodeId} />}
          {bmcs.data.length === 0 &&
            canChange &&
            (associating ? (
              <AssociateForm
                nodeId={nodeId}
                manager={manager}
                onDone={() => {
                  setAssociating(false);
                }}
              />
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setAssociating(true);
                  }}
                  className={BUTTON}
                >
                  {t("bmc.node.associate")}
                </button>
              </div>
            ))}
        </>
      )}
    </section>
  );
}

/** A BMC of the node: its state, its refresh, and its changes to approve. */
function NodeBmcEntry({
  nodeId,
  detail,
  canChange,
}: {
  nodeId: string;
  detail: BmcEndpointDetail;
  canChange: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const label = useFieldLabel();
  const e = detail.endpoint;
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: nodeBmcKey(nodeId) });
    await queryClient.invalidateQueries({ queryKey: BMC_KEY });
  };
  const refresh = useMutation({ mutationFn: () => refreshEndpoint(e.id), onSuccess: invalidate });
  const apply = useMutation({
    mutationFn: () => applyEndpoint(e.id),
    // The node properties changed: its panel reads them again, their sources too.
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["node", nodeId] });
      await queryClient.invalidateQueries({ queryKey: ["nodes"] });
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
    },
  });
  const refreshAsked = e.refresh_requested !== null && e.refresh_requested !== undefined;

  return (
    <div className="flex flex-col gap-1.5 rounded-(--radius-control) border border-line/70 p-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a
          href={bmcWebUrl(e.address)}
          target="_blank"
          rel="noopener noreferrer"
          title={t("bmc.node.openWeb")}
          className="font-mono font-medium text-accent hover:underline"
        >
          {e.address}
        </a>
        <BmcStateBadge state={e.state} error={e.last_error} />
        {(e.health !== "" || detail.health !== undefined) && (
          <BmcHealthBadge health={e.health} read={e.last_health} />
        )}
        {canChange && (
          <button
            type="button"
            disabled={refresh.isPending || refreshAsked}
            onClick={() => {
              refresh.mutate();
            }}
            className={`${BUTTON} ml-auto`}
          >
            {refreshAsked ? t("bmc.refreshAsked") : t("bmc.refresh")}
          </button>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-data">
        <dt className="text-ink-muted">{t("bmc.fields.last_collect")}</dt>
        <dd>
          {e.last_collect === null || e.last_collect === undefined ? (
            <span className="text-ink-muted">{t("bmc.never")}</span>
          ) : (
            <DateTime value={e.last_collect} />
          )}
        </dd>
        <dt className="text-ink-muted">{t("bmc.fields.poller")}</dt>
        <dd>{e.poller_name === "" ? <span className="text-ink-muted">—</span> : e.poller_name}</dd>
        {e.last_error !== "" && (
          <>
            <dt className="text-ink-muted">{t("bmc.fields.last_error")}</dt>
            <dd className="text-state-down">{e.last_error}</dd>
          </>
        )}
      </dl>
      {refresh.isError && <ErrorLine message={refresh.error.message} />}
      {detail.health !== undefined && bmcHealthShown(detail) && (
        <BmcHealthComponents health={detail.health} />
      )}
      {e.state === "pending" && detail.changes.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-state-warn">{t("bmc.pendingIntro")}</p>
          <ChangesTable changes={detail.changes} label={label} />
          {canChange && (
            <div>
              <button
                type="button"
                disabled={apply.isPending}
                onClick={() => {
                  apply.mutate();
                }}
                className={PRIMARY}
              >
                {apply.isPending ? t("bmc.applying") : t("bmc.apply")}
              </button>
            </div>
          )}
          {apply.isError && <ErrorLine message={apply.error.message} />}
        </div>
      )}
    </div>
  );
}

/**
 * Whether the node shows the health of the components: always but for a BMC of
 * another server, whose components are not the node's.
 */
function bmcHealthShown(detail: BmcEndpointDetail): boolean {
  return detail.endpoint.state !== "mismatch" && detail.endpoint.state !== "unmatched";
}

/** The changes a BMC makes to its node: the property, its value now, the one of the BMC. */
export function ChangesTable({
  changes,
  label,
}: {
  changes: BmcEndpointDetail["changes"];
  label: (field: string) => string;
}) {
  const { t } = useTranslation();
  return (
    <table className="w-full border-collapse text-data">
      <thead>
        <tr className="border-b border-line text-left text-ink-muted">
          <th scope="col" className="py-1 pr-2 font-medium">
            {t("bmc.fields.field")}
          </th>
          <th scope="col" className="py-1 pr-2 font-medium">
            {t("bmc.fields.current")}
          </th>
          <th scope="col" className="py-1 font-medium">
            {t("bmc.fields.bmcValue")}
          </th>
        </tr>
      </thead>
      <tbody>
        {changes.map((c) => (
          <tr key={c.field} className="border-b border-line/60 align-top last:border-b-0">
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {label(c.field)}
            </th>
            <td className="py-1 pr-2 font-mono break-all">
              {c.from === "" ? <span className="font-sans text-ink-muted">—</span> : c.from}
            </td>
            <td className="py-1 font-mono break-all">
              <span aria-hidden="true" className="mr-1 text-ink-muted">
                →
              </span>
              {c.to}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Declaring the BMC of the node by its address. The credentials and poller
 * lists are a Manager's only, as the API serves them: a NodeManager declares
 * the address, a Manager assigning them later.
 */
function AssociateForm({
  nodeId,
  manager,
  onDone,
}: {
  nodeId: string;
  manager: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const credentials = useBmcCredentials(manager);
  const pollers = useBmcPollers(manager);
  const [address, setAddress] = useState("");
  const [credentialId, setCredentialId] = useState("");
  const [pollerId, setPollerId] = useState("");
  const create = useMutation({
    mutationFn: () =>
      createEndpoint({
        address: address.trim(),
        node_id: nodeId,
        ...(credentialId === "" ? {} : { credential_id: Number(credentialId) }),
        ...(pollerId === "" ? {} : { poller_id: Number(pollerId) }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: nodeBmcKey(nodeId) });
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 rounded-(--radius-control) border border-line/70 p-2"
    >
      <div>
        <label htmlFor={`${id}-addr`} className="mb-1 block font-medium">
          {t("bmc.fields.address")}
        </label>
        <input
          id={`${id}-addr`}
          required
          autoFocus
          value={address}
          placeholder={t("bmc.addressPlaceholder")}
          onChange={(event) => {
            setAddress(event.target.value);
          }}
          className={`${INPUT} font-mono`}
        />
        <p className="mt-1 text-ink-muted">{t("bmc.addressHint")}</p>
      </div>
      {manager && (
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2">
            <span className="text-ink-muted">{t("bmc.fields.credentials")}</span>
            <select
              value={credentialId}
              onChange={(event) => {
                setCredentialId(event.target.value);
              }}
              className={SELECT}
            >
              <option value="">{t("bmc.noneChosen")}</option>
              {(credentials.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-ink-muted">{t("bmc.fields.poller")}</span>
            <select
              value={pollerId}
              onChange={(event) => {
                setPollerId(event.target.value);
              }}
              className={SELECT}
            >
              <option value="">{t("bmc.noneChosen")}</option>
              {(pollers.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {create.isError && <ErrorLine message={create.error.message} />}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={create.isPending || address.trim() === ""}
          className={PRIMARY}
        >
          {create.isPending ? t("bmc.declaring") : t("bmc.declare")}
        </button>
        <button type="button" onClick={onDone} className={BUTTON}>
          {t("detail.cancel")}
        </button>
      </div>
    </form>
  );
}

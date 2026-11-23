import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CrossLink } from "@/components/opensvc/CrossLink";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { SlideOver } from "@/components/ui/SlideOver";
import { BmcRecentEvents } from "./BmcEventsTab";
import { useReportDirty } from "@/components/ui/use-report-dirty";
import { useHasPrivilege } from "@/lib/api/effective-privileges";
import { useAppCodes } from "@/features/apps/use-app-codes";
import {
  BMC_KEY,
  applyEndpoint,
  bmcWebUrl,
  createEndpoint,
  createNodeForBmc,
  deleteEndpoint,
  eachOf,
  endpointInput,
  parseDeclareLines,
  refreshEndpoint,
  updateEndpoint,
  useBmcCredentials,
  useBmcEndpoint,
  useBmcPollers,
  useFieldLabel,
  type BmcEndpoint,
  type BmcEndpointInput,
} from "./bmc-api";
import {
  BUTTON,
  BmcHealthBadge,
  BmcHealthComponents,
  BmcStateBadge,
  ErrorLine,
  Field,
  INPUT,
  PRIMARY,
} from "./BmcParts";
import { ChangesTable } from "./NodeBmcSection";

/** What the panel shows: the form declaring a BMC, or a BMC, being edited or not. */
export type BmcPanelState =
  { mode: "create" } | { mode: "detail"; id: number; editing: boolean } | undefined;

/**
 * The panel of the BMC page: declaring a BMC, or a BMC with its inventory and
 * the changes it makes to its node, which an operator applies the first time. A
 * click beside the panel closes it, unless the form holds an entry not saved yet.
 */
export function BmcEndpointPanel({
  state,
  address,
  onClose,
  onEdit,
  onSelect,
}: {
  state: BmcPanelState;
  /** The address of the BMC as the list shows it, the title while its detail loads. */
  address: string | undefined;
  onClose: () => void;
  onEdit: (editing: boolean) => void;
  onSelect: (id: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <SlideOver
      open={state !== undefined}
      title={state?.mode === "detail" ? (address ?? t("bmc.detailTitle")) : t("bmc.declareTitle")}
      leading={<ObjectIcon kind="bmc" className="h-5 w-5" />}
      onClose={onClose}
      closeLabel={t("detail.close")}
      resizeLabel={t("detail.resize")}
      size="wide"
    >
      {state?.mode === "create" && <CreateForms onSaved={(saved) => onSelect(saved.id)} />}
      {state?.mode === "detail" && (
        <EndpointDetail
          key={state.id}
          id={state.id}
          editing={state.editing}
          onEdit={onEdit}
          onDeleted={onClose}
        />
      )}
    </SlideOver>
  );
}

/** Declaring one BMC, its panel opening once saved, or several from a list. */
function CreateForms({ onSaved }: { onSaved: (saved: BmcEndpoint) => void }) {
  const { t } = useTranslation();
  const [several, setSeveral] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={t("bmc.declareTitle")} className="flex gap-2">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={several === value}
            onClick={() => {
              setSeveral(value);
            }}
            className={several === value ? PRIMARY : BUTTON}
          >
            {value ? t("bmc.declareSeveral") : t("bmc.declareOne")}
          </button>
        ))}
      </div>
      {several ? <SeveralForm /> : <EndpointForm onSaved={onSaved} />}
    </div>
  );
}

/**
 * Declaring several BMC at once from a list of addresses, the credentials, the
 * poller and the certificate setting the same for all: their nodes are found
 * by their serials at their first collect.
 */
function SeveralForm() {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const manager = useHasPrivilege(["Manager"]);
  const credentials = useBmcCredentials(manager);
  const pollers = useBmcPollers(manager);
  const [text, setText] = useState("");
  const [credentialId, setCredentialId] = useState("");
  const [pollerId, setPollerId] = useState("");
  const [insecure, setInsecure] = useState(true);
  useReportDirty(text.trim() !== "");
  const lines = parseDeclareLines(text);
  const declare = useMutation({
    mutationFn: async () => ({
      total: lines.length,
      failures: await eachOf(lines, (l) =>
        createEndpoint({
          address: l.address,
          insecure,
          ...(manager
            ? {
                credential_id: credentialId === "" ? null : Number(credentialId),
                poller_id: pollerId === "" ? null : Number(pollerId),
              }
            : {}),
        }),
      ),
    }),
    onSuccess: async ({ failures }) => {
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      // keep the addresses that failed, to correct them
      setText(failures.map((f) => f.item.address).join("\n"));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    declare.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-ink-muted">{t("bmc.several.intro")}</p>
      <Field id={`${id}-list`} label={t("bmc.several.list")} hint={t("bmc.several.hint")}>
        <textarea
          id={`${id}-list`}
          rows={10}
          value={text}
          placeholder={t("bmc.several.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className="w-full rounded-(--radius-control) border border-line bg-surface p-2 font-mono"
        />
      </Field>
      {manager && (
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2">
            <span className="text-ink-muted">{t("bmc.fields.credentials")}</span>
            <select
              value={credentialId}
              onChange={(event) => {
                setCredentialId(event.target.value);
              }}
              className={INPUT}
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
              className={INPUT}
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
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={insecure}
          onChange={(event) => {
            setInsecure(event.target.checked);
          }}
          className="mt-1 accent-(--accent)"
        />
        <span>
          {t("bmc.fields.insecure")}
          <span className="block text-ink-muted">{t("bmc.insecureHint")}</span>
        </span>
      </label>
      {declare.isSuccess && (
        <div role="status">
          <p className="text-state-up">
            {t("bmc.several.done", { count: declare.data.total - declare.data.failures.length })}
          </p>
          {declare.data.failures.map((f) => (
            <p key={f.item.address} className="text-state-down">
              ■ {f.item.address}: {f.message}
            </p>
          ))}
        </div>
      )}
      {declare.isError && <ErrorLine message={declare.error.message} />}
      <div>
        <button
          type="submit"
          disabled={declare.isPending || lines.length === 0}
          className={PRIMARY}
        >
          {declare.isPending
            ? t("bmc.declaring")
            : t("bmc.several.declare", { count: lines.length })}
        </button>
      </div>
    </form>
  );
}

/**
 * Creating the node of a BMC no node bears the serial of, a server without
 * agent: a new node of the name and app given, which the BMC is attached to.
 */
function CreateNodeSection({ endpointId, suggestion }: { endpointId: number; suggestion: string }) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const apps = useAppCodes();
  const [open, setOpen] = useState(false);
  const [nodename, setNodename] = useState(suggestion);
  const [app, setApp] = useState("");
  const create = useMutation({
    mutationFn: () => createNodeForBmc(endpointId, nodename.trim(), app),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      await queryClient.invalidateQueries({ queryKey: ["nodes"] });
      setOpen(false);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{t("bmc.createNode.title")}</h2>
      <p className="text-ink-muted">{t("bmc.createNode.intro")}</p>
      {!open ? (
        <div>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
            className={BUTTON}
          >
            {t("bmc.createNode.open")}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <Field id={`${id}-name`} label={t("bmc.createNode.nodename")}>
            <input
              id={`${id}-name`}
              required
              value={nodename}
              onChange={(event) => {
                setNodename(event.target.value);
              }}
              className={`${INPUT} font-mono`}
            />
          </Field>
          <Field id={`${id}-app`} label={t("bmc.createNode.app")}>
            <select
              id={`${id}-app`}
              required
              value={app}
              onChange={(event) => {
                setApp(event.target.value);
              }}
              className={INPUT}
            >
              <option value="">{t("bmc.noneChosen")}</option>
              {(apps.data ?? []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="submit"
            disabled={create.isPending || nodename.trim() === "" || app === ""}
            className={PRIMARY}
          >
            {t("bmc.createNode.create")}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
            }}
            className={BUTTON}
          >
            {t("detail.cancel")}
          </button>
        </form>
      )}
      {create.isError && <ErrorLine message={create.error.message} />}
    </section>
  );
}

function EndpointDetail({
  id,
  editing,
  onEdit,
  onDeleted,
}: {
  id: number;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const label = useFieldLabel();
  // The API checks the responsibility for the node: a NodeManager may try, its
  // refusal shown.
  const canChange = useHasPrivilege(["NodeManager"]);
  const detail = useBmcEndpoint(id);
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: BMC_KEY });
  };
  const refresh = useMutation({ mutationFn: () => refreshEndpoint(id), onSuccess: invalidate });
  const apply = useMutation({
    mutationFn: () => applyEndpoint(id),
    onSuccess: async (result) => {
      await invalidate();
      // The properties of the node changed: its panel reads them again.
      await queryClient.invalidateQueries({ queryKey: ["node", result.endpoint.node_id] });
      await queryClient.invalidateQueries({ queryKey: ["nodes"] });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteEndpoint(id),
    onSuccess: async () => {
      await invalidate();
      onDeleted();
    },
  });
  // The node of the BMC chosen among the candidates, or none to match it again
  // by its serial, then read at once.
  const setNode = useMutation({
    mutationFn: async (nodeId: string) => {
      if (!detail.isSuccess) return;
      await updateEndpoint(id, endpointInput(detail.data.endpoint, { node_id: nodeId }));
      await refreshEndpoint(id);
    },
    onSuccess: invalidate,
  });

  if (detail.isPending) return <p className="text-ink-muted">{t("list.loading")}</p>;
  if (detail.isError) return <ErrorLine message={detail.error.message} />;
  const e = detail.data.endpoint;
  const inventory = detail.data.inventory;
  const refreshAsked = e.refresh_requested !== null && e.refresh_requested !== undefined;

  if (editing)
    return (
      <EndpointForm
        endpoint={e}
        onSaved={() => {
          onEdit(false);
        }}
        onCancel={() => {
          onEdit(false);
        }}
      />
    );

  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
        <dt className="text-ink-muted">{t("bmc.fields.address")}</dt>
        <dd>
          <a
            href={bmcWebUrl(e.address)}
            target="_blank"
            rel="noopener noreferrer"
            title={t("bmc.node.openWeb")}
            className="font-mono text-accent hover:underline"
          >
            {e.address}
          </a>
        </dd>
        <dt className="text-ink-muted">{t("bmc.fields.state")}</dt>
        <dd>
          <BmcStateBadge state={e.state} error={e.last_error} />
          <BmcHealthBadge health={e.health} read={e.last_health} />
        </dd>
        {e.last_error !== "" && (
          <>
            <dt className="text-ink-muted">{t("bmc.fields.last_error")}</dt>
            <dd className="text-state-down">{e.last_error}</dd>
          </>
        )}
        <dt className="text-ink-muted">{t("bmc.fields.node")}</dt>
        <dd>
          {e.node_id === "" ? (
            <span className="text-ink-muted">{t("bmc.noNode")}</span>
          ) : (
            <CrossLink kind="node" id={e.node_id}>
              {e.nodename === "" ? e.node_id : e.nodename}
            </CrossLink>
          )}
        </dd>
        <dt className="text-ink-muted">{t("bmc.fields.credentials")}</dt>
        <dd>{e.credential_name === "" ? <None /> : e.credential_name}</dd>
        <dt className="text-ink-muted">{t("bmc.fields.poller")}</dt>
        <dd>{e.poller_name === "" ? <None /> : e.poller_name}</dd>
        <dt className="text-ink-muted">{t("bmc.fields.insecure")}</dt>
        <dd>{e.insecure ? t("bmc.insecureYes") : t("bmc.insecureNo")}</dd>
        <dt className="text-ink-muted">{t("bmc.fields.last_collect")}</dt>
        <dd>
          {e.last_collect === null || e.last_collect === undefined ? (
            <span className="text-ink-muted">{t("bmc.never")}</span>
          ) : (
            <DateTime value={e.last_collect} />
          )}
          {refreshAsked && <span className="text-ink-muted"> · {t("bmc.refreshAsked")}</span>}
        </dd>
        <dt className="text-ink-muted">{t("bmc.fields.created")}</dt>
        <dd>
          <DateTime value={e.created} />
          {e.created_by !== "" && <span className="text-ink-muted"> · {e.created_by}</span>}
        </dd>
      </dl>

      {canChange && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={refresh.isPending || refreshAsked}
            onClick={() => {
              refresh.mutate();
            }}
            className={BUTTON}
          >
            {refreshAsked ? t("bmc.refreshAsked") : t("bmc.refresh")}
          </button>
          <button
            type="button"
            onClick={() => {
              onEdit(true);
            }}
            className={BUTTON}
          >
            {t("bmc.edit")}
          </button>
          {e.node_id !== "" && (
            <button
              type="button"
              disabled={setNode.isPending}
              title={t("bmc.rematchHint")}
              onClick={() => {
                setNode.mutate("");
              }}
              className={BUTTON}
            >
              {t("bmc.rematch")}
            </button>
          )}
        </div>
      )}
      {refresh.isError && <ErrorLine message={refresh.error.message} />}

      {detail.data.changes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{t("bmc.changes")}</h2>
          <p className={e.state === "pending" ? "text-state-warn" : "text-ink-muted"}>
            {e.state === "pending" ? t("bmc.pendingIntro") : t("bmc.changesIntro")}
          </p>
          <ChangesTable changes={detail.data.changes} label={label} />
          {e.state === "pending" && canChange && (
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
        </section>
      )}

      {detail.data.candidates !== undefined && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{t("bmc.candidates.title")}</h2>
          <p className="text-ink-muted">
            {e.state === "mismatch"
              ? t("bmc.candidates.introMismatch")
              : e.state === "ambiguous"
                ? t("bmc.candidates.introAmbiguous")
                : t("bmc.candidates.intro")}
          </p>
          {detail.data.candidates.length === 0 ? (
            <p className="text-ink-muted">{t("bmc.candidates.none")}</p>
          ) : (
            <table className="w-full border-collapse text-data">
              <thead>
                <tr className="border-b border-line text-left text-ink-muted">
                  {["node", "app", "serial", "model"].map((key) => (
                    <th key={key} scope="col" className="py-1 pr-2 font-medium">
                      {t(`bmc.candidates.${key}`)}
                    </th>
                  ))}
                  <th scope="col" className="py-1">
                    <span className="sr-only">{t("bmc.fields.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.data.candidates.map((n) => (
                  <tr key={n.node_id} className="border-b border-line/60 last:border-b-0">
                    <th scope="row" className="py-1 pr-2 text-left font-normal">
                      <CrossLink kind="node" id={n.node_id}>
                        {n.nodename === "" ? n.node_id : n.nodename}
                      </CrossLink>
                      <span className="block font-mono text-[0.7rem] text-ink-muted">
                        {n.node_id}
                      </span>
                    </th>
                    <td className="py-1 pr-2">{n.app}</td>
                    <td className="py-1 pr-2 font-mono">{n.serial}</td>
                    <td className="py-1 pr-2">{n.model}</td>
                    <td className="py-1 text-right">
                      {canChange && (
                        <button
                          type="button"
                          disabled={setNode.isPending}
                          onClick={() => {
                            setNode.mutate(n.node_id);
                          }}
                          className={BUTTON}
                        >
                          {t("bmc.candidates.choose")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {setNode.isError && <ErrorLine message={setNode.error.message} />}
        </section>
      )}

      {canChange && e.node_id === "" && e.state === "unmatched" && (
        <CreateNodeSection
          endpointId={e.id}
          suggestion={inventory?.host_name.split(".")[0] || inventory?.serials[0] || ""}
        />
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("bmc.healthTitle")}</h2>
        <BmcHealthComponents health={detail.data.health} read={e.last_health} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("bmc.events.title")}</h2>
        <BmcRecentEvents prop="endpoint_id" id={String(e.id)} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("bmc.inventory")}</h2>
        {inventory === undefined ? (
          <p className="text-ink-muted">{t("bmc.noInventory")}</p>
        ) : (
          <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1">
            {detail.data.collected !== null && detail.data.collected !== undefined && (
              <>
                <dt className="text-ink-muted">{t("bmc.fields.collected")}</dt>
                <dd>
                  <DateTime value={detail.data.collected} />
                </dd>
              </>
            )}
            <dt className="text-ink-muted">{t("bmc.fields.host_name")}</dt>
            <dd className="font-mono">
              {inventory.host_name === "" ? <None /> : inventory.host_name}
            </dd>
            <dt className="text-ink-muted">{t("bmc.fields.serials")}</dt>
            <dd className="font-mono">
              {inventory.serials.length === 0 ? <None /> : inventory.serials.join(", ")}
            </dd>
            {Object.entries(inventory.fields)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([field, value]) => (
                <div key={field} className="contents">
                  <dt className="text-ink-muted">{label(field)}</dt>
                  <dd className="font-mono break-all">{value === "" ? <None /> : value}</dd>
                </div>
              ))}
          </dl>
        )}
      </section>

      {remove.isError && <ErrorLine message={remove.error.message} />}
      {canChange && (
        <div className="border-t border-line pt-3">
          <ConfirmButton
            label={t("bmc.delete")}
            question={t("bmc.deleteQuestion", { address: e.address })}
            confirmLabel={t("detail.deleteConfirm")}
            cancelLabel={t("detail.cancel")}
            pendingLabel={t("detail.deleting")}
            pending={remove.isPending}
            onConfirm={() => {
              remove.mutate();
            }}
          />
        </div>
      )}
    </div>
  );
}

function None() {
  return <span className="font-sans text-ink-muted">—</span>;
}

/**
 * Declaring a BMC, or changing one. The credentials profile and the poller are
 * a Manager's choice, the API serving their lists to a Manager only: the form of
 * a NodeManager keeps those of the BMC. Without node, the first collect looks
 * for it by serial or host name, which a Manager only may ask.
 */
function EndpointForm({
  endpoint,
  onSaved,
  onCancel,
}: {
  endpoint?: BmcEndpoint;
  onSaved: (saved: BmcEndpoint) => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const manager = useHasPrivilege(["Manager"]);
  const credentials = useBmcCredentials(manager);
  const pollers = useBmcPollers(manager);
  const initial = {
    address: endpoint?.address ?? "",
    credentialId: endpoint?.credential_id?.toString() ?? "",
    pollerId: endpoint?.poller_id?.toString() ?? "",
    insecure: endpoint?.insecure ?? true,
  };
  const [draft, setDraft] = useState(initial);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useReportDirty(dirty);
  const save = useMutation({
    mutationFn: () => {
      const change: BmcEndpointInput = {
        address: draft.address.trim(),
        insecure: draft.insecure,
        ...(manager
          ? {
              credential_id: draft.credentialId === "" ? null : Number(draft.credentialId),
              poller_id: draft.pollerId === "" ? null : Number(draft.pollerId),
            }
          : {}),
      };
      return endpoint === undefined
        ? createEndpoint(change)
        : updateEndpoint(endpoint.id, endpointInput(endpoint, change));
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      onSaved(saved);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const set = (change: Partial<typeof draft>) => {
    setDraft((previous) => ({ ...previous, ...change }));
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {endpoint === undefined && <p className="text-ink-muted">{t("bmc.declareIntro")}</p>}
      <Field id={`${id}-addr`} label={t("bmc.fields.address")} hint={t("bmc.addressHint")}>
        <input
          id={`${id}-addr`}
          required
          value={draft.address}
          placeholder={t("bmc.addressPlaceholder")}
          onChange={(event) => {
            set({ address: event.target.value });
          }}
          className={`${INPUT} font-mono`}
        />
      </Field>
      {manager && (
        <>
          <Field id={`${id}-cred`} label={t("bmc.fields.credentials")}>
            <select
              id={`${id}-cred`}
              value={draft.credentialId}
              onChange={(event) => {
                set({ credentialId: event.target.value });
              }}
              className={INPUT}
            >
              <option value="">{t("bmc.noneChosen")}</option>
              {(credentials.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.username})
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-poller`} label={t("bmc.fields.poller")}>
            <select
              id={`${id}-poller`}
              value={draft.pollerId}
              onChange={(event) => {
                set({ pollerId: event.target.value });
              }}
              className={INPUT}
            >
              <option value="">{t("bmc.noneChosen")}</option>
              {(pollers.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.site === "" ? p.name : `${p.name} (${p.site})`}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={draft.insecure}
          onChange={(event) => {
            set({ insecure: event.target.checked });
          }}
          className="mt-1 accent-(--accent)"
        />
        <span>
          {t("bmc.fields.insecure")}
          <span className="block text-ink-muted">{t("bmc.insecureHint")}</span>
        </span>
      </label>
      {save.isError && <ErrorLine message={save.error.message} />}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || draft.address.trim() === ""}
          className={PRIMARY}
        >
          {endpoint === undefined
            ? save.isPending
              ? t("bmc.declaring")
              : t("bmc.declare")
            : save.isPending
              ? t("bmc.saving")
              : t("bmc.save")}
        </button>
        {onCancel !== undefined && (
          <button type="button" onClick={onCancel} className={BUTTON}>
            {t("detail.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

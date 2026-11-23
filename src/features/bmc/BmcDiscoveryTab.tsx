import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { useReportDirty } from "@/components/ui/use-report-dirty";
import {
  BMC_KEY,
  createDiscovery,
  deleteDiscovery,
  runDiscovery,
  updateDiscovery,
  useBmcCredentials,
  useBmcDiscoveries,
  useBmcPollers,
  type BmcDiscovery,
} from "./bmc-api";
import {
  BUTTON,
  EditPanel,
  ErrorLine,
  Field,
  INPUT,
  PRIMARY,
  SELECT,
  TABLE,
  TD,
  TH,
} from "./BmcParts";

/** The row being edited: a new one, or an existing one by id. */
type Editing = "new" | number | undefined;

/** The recurrences offered, in seconds: on request only, daily, weekly. */
const EVERY = [0, 86400, 604800] as const;

/**
 * The discoveries: ranges of addresses a poller probes for HPE and Dell BMC,
 * declaring those found with the credentials, the certificate setting and the
 * poller of the discovery; their nodes are then found by their serials.
 * Manager only.
 */
export function DiscoveryTab() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const discoveries = useBmcDiscoveries(true);
  const [editing, setEditing] = useState<Editing>();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: BMC_KEY });
  const remove = useMutation({ mutationFn: deleteDiscovery, onSuccess: invalidate });
  const run = useMutation({ mutationFn: runDiscovery, onSuccess: invalidate });
  const max = discoveries.data?.max_addresses ?? 1024;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <p className="max-w-3xl text-ink-muted">{t("bmc.discovery.intro", { max })}</p>
        <button
          type="button"
          onClick={() => {
            setEditing("new");
          }}
          className={`${PRIMARY} ml-auto shrink-0`}
        >
          {t("bmc.discovery.new")}
        </button>
      </div>
      {remove.isError && <ErrorLine message={remove.error.message} />}
      {run.isError && <ErrorLine message={run.error.message} />}
      {discoveries.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : discoveries.isError ? (
        <ErrorLine message={discoveries.error.message} />
      ) : discoveries.data.data.length === 0 ? (
        <p className="text-ink-muted">{t("bmc.discovery.empty")}</p>
      ) : (
        <div className={TABLE}>
          <table className="w-full border-collapse text-data">
            <caption className="sr-only">{t("bmc.tabs.discovery")}</caption>
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                {["addresses", "poller", "credentials", "every", "last_run", "result"].map(
                  (key) => (
                    <th key={key} scope="col" className={TH}>
                      {t(`bmc.discovery.fields.${key}`)}
                    </th>
                  ),
                )}
                <th scope="col" className={TH}>
                  <span className="sr-only">{t("bmc.fields.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {discoveries.data.data.map((d) => (
                <tr key={d.id} className="border-b border-line/60 align-top last:border-b-0">
                  <th scope="row" className={`${TD} text-left font-normal break-all`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(d.id);
                      }}
                      className="text-left font-mono text-accent hover:underline"
                    >
                      {d.addresses}
                    </button>
                    {(d.scheme !== "https" || d.port !== 443) && (
                      <span className="block text-ink-muted">
                        {d.scheme}:{d.port}
                      </span>
                    )}
                  </th>
                  <td className={TD}>
                    {d.poller_name === "" ? (
                      <span className="text-state-warn">{t("bmc.discovery.noPoller")}</span>
                    ) : (
                      d.poller_name
                    )}
                  </td>
                  <td className={TD}>{d.credential_name === "" ? "—" : d.credential_name}</td>
                  <td className={`${TD} whitespace-nowrap`}>{everyLabel(t, d.every_s)}</td>
                  <td className={`${TD} whitespace-nowrap`}>
                    {d.last_run === null || d.last_run === undefined ? (
                      <span className="text-ink-muted">{t("bmc.never")}</span>
                    ) : (
                      <DateTime value={d.last_run} />
                    )}
                    {d.run_requested !== null && d.run_requested !== undefined && (
                      <span className="block text-ink-muted">{t("bmc.discovery.runAsked")}</span>
                    )}
                  </td>
                  <td className={TD}>
                    {d.last_error !== "" ? (
                      <span className="text-state-down">{d.last_error}</span>
                    ) : d.last_run === null || d.last_run === undefined ? (
                      "—"
                    ) : (
                      t("bmc.discovery.result", {
                        probed: d.probed,
                        found: d.found,
                        declared: d.declared,
                      })
                    )}
                  </td>
                  <td className={`${TD} text-right whitespace-nowrap`}>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={
                          (run.isPending && run.variables === d.id) ||
                          (d.run_requested !== null && d.run_requested !== undefined)
                        }
                        onClick={() => {
                          run.mutate(d.id);
                        }}
                        className={BUTTON}
                      >
                        {t("bmc.discovery.run")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(d.id);
                        }}
                        className={BUTTON}
                      >
                        {t("bmc.edit")}
                      </button>
                      <ConfirmButton
                        inline
                        label={t("bmc.delete")}
                        question={t("bmc.discovery.deleteQuestion", { addresses: d.addresses })}
                        confirmLabel={t("detail.deleteConfirm")}
                        cancelLabel={t("detail.cancel")}
                        pendingLabel={t("detail.deleting")}
                        pending={remove.isPending && remove.variables === d.id}
                        onConfirm={() => {
                          remove.mutate(d.id);
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <EditPanel
        title={
          editing === undefined
            ? undefined
            : editing === "new"
              ? t("bmc.discovery.new")
              : t("bmc.discovery.editTitle", {
                  name: discoveries.data?.data.find((d) => d.id === editing)?.addresses ?? "",
                })
        }
        onClose={() => {
          setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <DiscoveryForm
            key={String(editing)}
            discovery={
              editing === "new" ? undefined : discoveries.data?.data.find((d) => d.id === editing)
            }
            max={max}
            onDone={() => {
              setEditing(undefined);
            }}
          />
        )}
      </EditPanel>
    </div>
  );
}

function everyLabel(
  t: (key: string, o?: Record<string, unknown>) => string,
  everyS: number,
): string {
  if (everyS === 0) return t("bmc.discovery.every.0");
  if (everyS === 86400) return t("bmc.discovery.every.86400");
  if (everyS === 604800) return t("bmc.discovery.every.604800");
  return t("bmc.discovery.everyHours", { count: Math.round(everyS / 3600) });
}

function DiscoveryForm({
  discovery,
  max,
  onDone,
}: {
  discovery?: BmcDiscovery;
  max: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const credentials = useBmcCredentials(true);
  const pollers = useBmcPollers(true);
  const [addresses, setAddresses] = useState(discovery?.addresses ?? "");
  const [scheme, setScheme] = useState<"https" | "http">(discovery?.scheme ?? "https");
  const [port, setPort] = useState(String(discovery?.port ?? 443));
  const [pollerId, setPollerId] = useState(discovery?.poller_id?.toString() ?? "");
  const [credentialId, setCredentialId] = useState(discovery?.credential_id?.toString() ?? "");
  const [insecure, setInsecure] = useState(discovery?.insecure ?? true);
  const [every, setEvery] = useState(String(discovery?.every_s ?? 0));
  useReportDirty(
    addresses !== (discovery?.addresses ?? "") ||
      pollerId !== (discovery?.poller_id?.toString() ?? "") ||
      credentialId !== (discovery?.credential_id?.toString() ?? ""),
  );
  const save = useMutation({
    mutationFn: () => {
      const body = {
        addresses: addresses.trim(),
        scheme,
        port: Number(port),
        poller_id: pollerId === "" ? null : Number(pollerId),
        credential_id: credentialId === "" ? null : Number(credentialId),
        insecure,
        every_s: Number(every),
      };
      return discovery === undefined ? createDiscovery(body) : updateDiscovery(discovery.id, body);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field
        id={`${id}-addresses`}
        label={t("bmc.discovery.fields.addresses")}
        hint={t("bmc.discovery.addressesHint", { max })}
      >
        <input
          id={`${id}-addresses`}
          required
          value={addresses}
          placeholder="10.10.0.0/24, 10.20.0.10-10.20.0.40"
          onChange={(event) => {
            setAddresses(event.target.value);
          }}
          className={`${INPUT} font-mono`}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-scheme`} label={t("bmc.discovery.fields.scheme")}>
          <select
            id={`${id}-scheme`}
            value={scheme}
            onChange={(event) => {
              const next = event.target.value === "http" ? "http" : "https";
              setScheme(next);
              setPort(next === "http" ? "80" : "443");
            }}
            className={INPUT}
          >
            <option value="https">https</option>
            <option value="http">http</option>
          </select>
        </Field>
        <Field id={`${id}-port`} label={t("bmc.discovery.fields.port")}>
          <input
            id={`${id}-port`}
            type="number"
            min={1}
            max={65535}
            value={port}
            onChange={(event) => {
              setPort(event.target.value);
            }}
            className={INPUT}
          />
        </Field>
        <Field id={`${id}-poller`} label={t("bmc.discovery.fields.poller")}>
          <select
            id={`${id}-poller`}
            required
            value={pollerId}
            onChange={(event) => {
              setPollerId(event.target.value);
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
        <Field id={`${id}-cred`} label={t("bmc.discovery.fields.credentials")}>
          <select
            id={`${id}-cred`}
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
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <span className="text-ink-muted">{t("bmc.discovery.fields.every")}</span>
          <select
            value={every}
            onChange={(event) => {
              setEvery(event.target.value);
            }}
            className={SELECT}
          >
            {(EVERY.includes(Number(every) as (typeof EVERY)[number])
              ? EVERY
              : [...EVERY, Number(every)]
            ).map((s) => (
              <option key={s} value={s}>
                {everyLabel(t, s)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={insecure}
            onChange={(event) => {
              setInsecure(event.target.checked);
            }}
            className="accent-(--accent)"
          />
          {t("bmc.fields.insecure")}
        </label>
      </div>
      {save.isError && <ErrorLine message={save.error.message} />}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || addresses.trim() === "" || pollerId === ""}
          className={PRIMARY}
        >
          {discovery === undefined
            ? t("bmc.discovery.create")
            : save.isPending
              ? t("bmc.saving")
              : t("bmc.save")}
        </button>
        <button type="button" onClick={onDone} className={BUTTON}>
          {t("detail.cancel")}
        </button>
      </div>
    </form>
  );
}

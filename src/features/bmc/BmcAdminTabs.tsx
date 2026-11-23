import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Combobox } from "@/components/ui/Combobox";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { DateTime } from "@/components/ui/DateTime";
import { useReportDirty } from "@/components/ui/use-report-dirty";
import {
  BMC_KEY,
  BMC_RULES,
  deleteCredential,
  deletePoller,
  rulesToSave,
  saveCredential,
  savePoller,
  saveRules,
  useBmcCredentials,
  useBmcPollers,
  useBmcRules,
  useFieldLabel,
  useUserOptions,
  type BmcCredential,
  type BmcPoller,
  type BmcRuleName,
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

/**
 * The pollers: oc3-bmc instances, each signing in as its own collector user, so
 * that the collector tells them apart and hands each its BMC. Manager only.
 */
export function PollersTab() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const pollers = useBmcPollers(true);
  const [editing, setEditing] = useState<Editing>();
  const remove = useMutation({
    mutationFn: deletePoller,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BMC_KEY }),
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <p className="max-w-3xl text-ink-muted">{t("bmc.pollers.intro")}</p>
        <button
          type="button"
          onClick={() => {
            setEditing("new");
          }}
          className={`${PRIMARY} ml-auto shrink-0`}
        >
          {t("bmc.pollers.new")}
        </button>
      </div>
      {remove.isError && <ErrorLine message={remove.error.message} />}
      {pollers.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : pollers.isError ? (
        <ErrorLine message={pollers.error.message} />
      ) : pollers.data.length === 0 ? (
        <p className="text-ink-muted">{t("bmc.pollers.empty")}</p>
      ) : (
        <div className={TABLE}>
          <table className="w-full border-collapse text-data">
            <caption className="sr-only">{t("bmc.tabs.pollers")}</caption>
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                {["name", "site", "user", "version", "last_seen"].map((key) => (
                  <th key={key} scope="col" className={TH}>
                    {t(`bmc.pollers.fields.${key}`)}
                  </th>
                ))}
                <th scope="col" className={TH}>
                  <span className="sr-only">{t("bmc.fields.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pollers.data.map((p) => (
                <tr key={p.id} className="border-b border-line/60 align-top last:border-b-0">
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(p.id);
                      }}
                      className="font-mono font-medium text-accent hover:underline"
                    >
                      {p.name}
                    </button>
                  </th>
                  <td className={TD}>{p.site === "" ? "—" : p.site}</td>
                  <td className={TD}>{p.user_email}</td>
                  <td className={`${TD} font-mono`}>{p.version === "" ? "—" : p.version}</td>
                  <td className={`${TD} whitespace-nowrap`}>
                    {p.last_seen === null || p.last_seen === undefined ? (
                      <span className="text-ink-muted">{t("bmc.never")}</span>
                    ) : (
                      <DateTime value={p.last_seen} />
                    )}
                  </td>
                  <td className={`${TD} text-right whitespace-nowrap`}>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(p.id);
                        }}
                        className={BUTTON}
                      >
                        {t("bmc.edit")}
                      </button>
                      <ConfirmButton
                        inline
                        label={t("bmc.delete")}
                        question={t("bmc.pollers.deleteQuestion", { name: p.name })}
                        confirmLabel={t("detail.deleteConfirm")}
                        cancelLabel={t("detail.cancel")}
                        pendingLabel={t("detail.deleting")}
                        pending={remove.isPending && remove.variables === p.id}
                        onConfirm={() => {
                          remove.mutate(p.id);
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
              ? t("bmc.pollers.new")
              : t("bmc.pollers.editTitle", {
                  name: (pollers.data ?? []).find((p) => p.id === editing)?.name ?? "",
                })
        }
        onClose={() => {
          setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <PollerForm
            key={String(editing)}
            poller={
              editing === "new" ? undefined : (pollers.data ?? []).find((p) => p.id === editing)
            }
            onDone={() => {
              setEditing(undefined);
            }}
          />
        )}
      </EditPanel>
    </div>
  );
}

function PollerForm({ poller, onDone }: { poller?: BmcPoller; onDone: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const users = useUserOptions(true);
  const [name, setName] = useState(poller?.name ?? "");
  const [site, setSite] = useState(poller?.site ?? "");
  const [userId, setUserId] = useState(poller === undefined ? "" : String(poller.user_id));
  useReportDirty(
    name !== (poller?.name ?? "") ||
      site !== (poller?.site ?? "") ||
      userId !== (poller === undefined ? "" : String(poller.user_id)),
  );
  const save = useMutation({
    mutationFn: () =>
      savePoller(poller?.id, { name: name.trim(), site: site.trim(), user_id: Number(userId) }),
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
      <div className="flex flex-col gap-3">
        <Field id={`${id}-name`} label={t("bmc.pollers.fields.name")}>
          <input
            id={`${id}-name`}
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            className={`${INPUT} font-mono`}
          />
        </Field>
        <Field id={`${id}-site`} label={t("bmc.pollers.fields.site")}>
          <input
            id={`${id}-site`}
            value={site}
            onChange={(event) => {
              setSite(event.target.value);
            }}
            className={INPUT}
          />
        </Field>
        <Field id={`${id}-user`} label={t("bmc.pollers.fields.user")}>
          {users.isError ? (
            <ErrorLine message={users.error.message} />
          ) : (
            <Combobox
              id={`${id}-user`}
              options={users.data ?? []}
              value={userId}
              onChange={setUserId}
              label={t("bmc.pollers.fields.user")}
              placeholder={t("bmc.pollers.userPlaceholder")}
              emptyText={t("actionsMenu.choiceNone")}
              inputClassName="h-8"
            />
          )}
        </Field>
      </div>
      <p className="text-ink-muted">{t("bmc.pollers.userHint")}</p>
      {save.isError && <ErrorLine message={save.error.message} />}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || name.trim() === "" || userId === ""}
          className={PRIMARY}
        >
          {save.isPending ? t("bmc.saving") : t("bmc.save")}
        </button>
        <button type="button" onClick={onDone} className={BUTTON}>
          {t("detail.cancel")}
        </button>
      </div>
    </form>
  );
}

/**
 * The credentials profiles the pollers sign in to the BMC with. Their password
 * is sealed by the collector and never read back: the form sends one only when
 * typed, an empty field keeping the one saved. Manager only.
 */
export function CredentialsTab() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const credentials = useBmcCredentials(true);
  const [editing, setEditing] = useState<Editing>();
  const remove = useMutation({
    mutationFn: deleteCredential,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BMC_KEY }),
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <p className="max-w-3xl text-ink-muted">{t("bmc.credentials.intro")}</p>
        <button
          type="button"
          onClick={() => {
            setEditing("new");
          }}
          className={`${PRIMARY} ml-auto shrink-0`}
        >
          {t("bmc.credentials.new")}
        </button>
      </div>
      {remove.isError && <ErrorLine message={remove.error.message} />}
      {credentials.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : credentials.isError ? (
        <ErrorLine message={credentials.error.message} />
      ) : credentials.data.length === 0 ? (
        <p className="text-ink-muted">{t("bmc.credentials.empty")}</p>
      ) : (
        <div className={TABLE}>
          <table className="w-full border-collapse text-data">
            <caption className="sr-only">{t("bmc.tabs.credentials")}</caption>
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                {["name", "username", "password", "updated"].map((key) => (
                  <th key={key} scope="col" className={TH}>
                    {t(`bmc.credentials.fields.${key}`)}
                  </th>
                ))}
                <th scope="col" className={TH}>
                  <span className="sr-only">{t("bmc.fields.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {credentials.data.map((c) => (
                <tr key={c.id} className="border-b border-line/60 align-top last:border-b-0">
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(c.id);
                      }}
                      className="font-mono font-medium text-accent hover:underline"
                    >
                      {c.name}
                    </button>
                  </th>
                  <td className={`${TD} font-mono`}>{c.username}</td>
                  <td className={TD}>
                    {c.has_password ? (
                      t("bmc.credentials.passwordSet")
                    ) : (
                      <span className="text-state-warn">{t("bmc.credentials.passwordNone")}</span>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <DateTime value={c.updated} />
                    {c.updated_by !== "" && (
                      <span className="block text-ink-muted">{c.updated_by}</span>
                    )}
                  </td>
                  <td className={`${TD} text-right whitespace-nowrap`}>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(c.id);
                        }}
                        className={BUTTON}
                      >
                        {t("bmc.edit")}
                      </button>
                      <ConfirmButton
                        inline
                        label={t("bmc.delete")}
                        question={t("bmc.credentials.deleteQuestion", { name: c.name })}
                        confirmLabel={t("detail.deleteConfirm")}
                        cancelLabel={t("detail.cancel")}
                        pendingLabel={t("detail.deleting")}
                        pending={remove.isPending && remove.variables === c.id}
                        onConfirm={() => {
                          remove.mutate(c.id);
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
              ? t("bmc.credentials.new")
              : t("bmc.credentials.editTitle", {
                  name: (credentials.data ?? []).find((c) => c.id === editing)?.name ?? "",
                })
        }
        onClose={() => {
          setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <CredentialForm
            key={String(editing)}
            credential={
              editing === "new" ? undefined : (credentials.data ?? []).find((c) => c.id === editing)
            }
            onDone={() => {
              setEditing(undefined);
            }}
          />
        )}
      </EditPanel>
    </div>
  );
}

function CredentialForm({
  credential,
  onDone,
}: {
  credential?: BmcCredential;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState(credential?.name ?? "");
  const [username, setUsername] = useState(credential?.username ?? "");
  const [password, setPassword] = useState("");
  useReportDirty(
    name !== (credential?.name ?? "") ||
      username !== (credential?.username ?? "") ||
      password !== "",
  );
  const save = useMutation({
    mutationFn: () =>
      saveCredential(credential?.id, {
        name: name.trim(),
        username: username.trim(),
        // Absent, the password saved is kept.
        ...(password === "" ? {} : { password }),
      }),
    onSuccess: async () => {
      setPassword("");
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={submit} autoComplete="off" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <Field id={`${id}-name`} label={t("bmc.credentials.fields.name")}>
          <input
            id={`${id}-name`}
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            className={`${INPUT} font-mono`}
          />
        </Field>
        <Field id={`${id}-user`} label={t("bmc.credentials.fields.username")}>
          <input
            id={`${id}-user`}
            required
            autoComplete="off"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
            }}
            className={`${INPUT} font-mono`}
          />
        </Field>
        <Field
          id={`${id}-pw`}
          label={t("bmc.credentials.fields.password")}
          hint={credential === undefined ? undefined : t("bmc.credentials.passwordKeep")}
        >
          <input
            id={`${id}-pw`}
            type="password"
            // A new password for the BMC, not the one of the user signed in: the
            // browser must not fill it in.
            autoComplete="new-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            className={INPUT}
          />
        </Field>
      </div>
      {save.isError && <ErrorLine message={save.error.message} />}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={save.isPending || name.trim() === "" || username.trim() === ""}
          className={PRIMARY}
        >
          {save.isPending ? t("bmc.saving") : t("bmc.save")}
        </button>
        <button type="button" onClick={onDone} className={BUTTON}>
          {t("detail.cancel")}
        </button>
      </div>
    </form>
  );
}

/**
 * The rule of each node property a BMC may set: editable by a Manager, read by
 * the others. A property set back to its default is saved as such.
 */
export function RulesTab({ manager }: { manager: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const label = useFieldLabel();
  const rules = useBmcRules();
  const [draft, setDraft] = useState<Record<string, BmcRuleName>>({});
  const toSave = rules.data === undefined ? undefined : rulesToSave(rules.data, draft);
  const save = useMutation({
    mutationFn: saveRules,
    onSuccess: async (saved) => {
      queryClient.setQueryData(["bmc", "rules"], saved);
      setDraft({});
      await queryClient.invalidateQueries({ queryKey: BMC_KEY });
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="max-w-3xl text-ink-muted">
        <p>{t("bmc.rules.intro")}</p>
        <ul className="mt-1 list-disc pl-5">
          {BMC_RULES.map((rule) => (
            <li key={rule}>
              <span className="font-medium text-ink">{t(`bmc.rule.${rule}`)}</span>
              {" — "}
              {t(`bmc.ruleHint.${rule}`)}
            </li>
          ))}
        </ul>
      </div>
      {rules.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : rules.isError ? (
        <ErrorLine message={rules.error.message} />
      ) : (
        <>
          <div className={TABLE}>
            <table className="w-full border-collapse text-data">
              <caption className="sr-only">{t("bmc.tabs.rules")}</caption>
              <thead>
                <tr className="border-b border-line text-left text-ink-muted">
                  {["field", "rule", "default"].map((key) => (
                    <th key={key} scope="col" className={TH}>
                      {t(`bmc.rules.fields.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rules.data.map((r) => {
                  const value = draft[r.field] ?? r.rule;
                  return (
                    <tr key={r.field} className="border-b border-line/60 last:border-b-0">
                      <th scope="row" className={`${TD} text-left font-normal`}>
                        {label(r.field)}
                        <span className="ml-2 font-mono text-ink-muted">{r.field}</span>
                      </th>
                      <td className={TD}>
                        {manager ? (
                          <select
                            aria-label={t("bmc.rules.ruleOf", { field: label(r.field) })}
                            value={value}
                            onChange={(event) => {
                              const rule = event.target.value as BmcRuleName;
                              setDraft((previous) => ({ ...previous, [r.field]: rule }));
                            }}
                            className={`${SELECT} ${value === r.rule ? "" : "border-accent"}`}
                          >
                            {BMC_RULES.map((rule) => (
                              <option key={rule} value={rule}>
                                {t(`bmc.rule.${rule}`)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={r.rule === r.default ? "" : "font-medium"}>
                            {t(`bmc.rule.${r.rule}`)}
                          </span>
                        )}
                      </td>
                      <td className={`${TD} text-ink-muted`}>{t(`bmc.rule.${r.default}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {manager && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={toSave === undefined || save.isPending}
                onClick={() => {
                  if (toSave !== undefined) save.mutate(toSave);
                }}
                className={toSave === undefined ? BUTTON : PRIMARY}
              >
                {save.isPending ? t("bmc.saving") : t("bmc.save")}
              </button>
              {toSave !== undefined && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({});
                  }}
                  className={BUTTON}
                >
                  {t("detail.cancel")}
                </button>
              )}
            </div>
          )}
          {save.isError && <ErrorLine message={save.error.message} />}
        </>
      )}
    </div>
  );
}

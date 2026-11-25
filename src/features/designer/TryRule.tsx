import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { StatusBadge, type ObjectState } from "@/components/opensvc/StatusBadge";
import { Combobox } from "@/components/ui/Combobox";
import { useTargetOptions } from "@/features/orchestrations/api";
import type { Variable } from "./model";
import {
  cancelTry,
  tryPhase,
  tryVerdict,
  useQueueTry,
  useTryResult,
  TRY_TIMEOUT_MS,
  type TryAction,
  type TryVerdict,
} from "./try-rule";
import { BUTTON } from "./ui";

const VERDICT_STATE: Record<TryVerdict, ObjectState> = { ok: "up", nok: "down", na: "unknown" };

/**
 * The try of a variable of the draft on a node: the check, or the fixable test, of
 * the object of its class run there on its value as the draft holds it, committed or
 * not, nothing attached. The node is picked among those the user sees; the result,
 * read from the action queue as the node posts it, shows below.
 */
export function TryRule({ variable, onClose }: { variable: Variable; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const nodes = useTargetOptions("node", true);
  const [nodeId, setNodeId] = useState("");
  const [action, setAction] = useState<TryAction>("check");
  const [queued, setQueued] = useState<{ id: string; queuedAt: number } | undefined>();
  const [stopped, setStopped] = useState(false);
  // The id of the try given up on, past TRY_TIMEOUT_MS without an answer.
  const [timedOutId, setTimedOutId] = useState<string | undefined>();
  const [cancelError, setCancelError] = useState<string | null>(null);
  const queue = useQueueTry();
  const timedOut = queued !== undefined && timedOutId === queued.id;
  const result = useTryResult(queued, !stopped && !timedOut);
  const row = result.data;
  const phase = row === null || row === undefined ? "queued" : tryPhase(row.status);
  const following =
    queued !== undefined && !stopped && !timedOut && phase !== "done" && phase !== "cancelled";

  useEffect(() => {
    if (queued === undefined) return;
    const timer = setTimeout(
      () => {
        setTimedOutId(queued.id);
      },
      Math.max(0, queued.queuedAt + TRY_TIMEOUT_MS - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [queued]);

  const submit = () => {
    setStopped(false);
    setCancelError(null);
    queue.mutate(
      { nodeId, varClass: variable.varClass, value: variable.value, action },
      {
        onSuccess: (q) => {
          setQueued(q);
        },
      },
    );
  };

  return (
    <div className="mt-2 space-y-2 rounded-(--radius-control) border border-accent p-2">
      <p className="text-ink-muted">{t("designer.try.help")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Combobox
          options={nodes.data ?? []}
          value={nodeId}
          onChange={setNodeId}
          label={t("designer.try.node")}
          placeholder={nodes.isPending ? "…" : t("designer.try.chooseNode")}
          emptyText={t("designer.noMatch")}
          className="w-64"
        />
        <div role="radiogroup" aria-label={t("designer.try.action")} className="flex gap-1">
          {(["check", "fixable"] as const).map((a) => (
            <label
              key={a}
              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-(--radius-control) border border-line px-3 has-checked:border-accent has-checked:bg-accent-soft has-checked:text-ink"
            >
              <input
                type="radio"
                name={`try-action-${String(variable.id)}`}
                checked={action === a}
                onChange={() => {
                  setAction(a);
                }}
              />
              {t(`designer.try.actions.${a}`)}
            </label>
          ))}
        </div>
        <button
          type="button"
          className={BUTTON}
          disabled={nodeId === "" || variable.value === "" || queue.isPending || following}
          onClick={submit}
        >
          {t("designer.try.run")}
        </button>
        {following && (
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              setStopped(true);
              if (queued !== undefined && phase === "queued")
                void cancelTry(queued.id).then((refusal) => {
                  setCancelError(refusal);
                  void queryClient.invalidateQueries({ queryKey: ["actions"] });
                });
            }}
          >
            {t("designer.try.cancel")}
          </button>
        )}
        <button type="button" className={`${BUTTON} ml-auto`} onClick={onClose}>
          {t("designer.try.close")}
        </button>
      </div>
      {variable.value === "" && <p className="text-ink-muted">{t("designer.try.noValue")}</p>}
      {queue.isError && (
        <p role="alert" className="text-state-down">
          ■ {queue.error.message}
        </p>
      )}
      {cancelError !== null && (
        <p role="alert" className="text-state-down">
          ■ {cancelError}
        </p>
      )}
      {queued !== undefined && (
        <TryResult
          id={queued.id}
          phase={
            (stopped || timedOut) && phase !== "done" && phase !== "cancelled" ? "stopped" : phase
          }
          ret={row?.ret ?? ""}
          stdout={row?.stdout ?? ""}
          stderr={row?.stderr ?? ""}
          error={result.isError ? result.error.message : undefined}
          timedOut={timedOut}
        />
      )}
    </div>
  );
}

function TryResult({
  id,
  phase,
  ret,
  stdout,
  stderr,
  error,
  timedOut,
}: {
  id: string;
  phase: ReturnType<typeof tryPhase> | "stopped";
  ret: string;
  stdout: string;
  stderr: string;
  error: string | undefined;
  timedOut: boolean;
}) {
  const { t } = useTranslation();
  const verdict = tryVerdict(ret);
  return (
    <section aria-live="polite" className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {phase === "done" ? (
          <StatusBadge
            state={VERDICT_STATE[verdict]}
            label={t(`designer.try.verdict.${verdict}`)}
          />
        ) : (
          <StatusBadge
            state={phase === "cancelled" || phase === "stopped" ? "unknown" : "warn"}
            label={t(`designer.try.phase.${phase}`)}
          />
        )}
        <span className="text-ink-muted">
          {phase === "done"
            ? t("designer.try.exitCode", { code: ret })
            : timedOut
              ? t("designer.try.timedOut")
              : t(`designer.try.phaseHelp.${phase}`)}
        </span>
        <span className="text-ink-muted">{t("designer.try.actionId", { id })}</span>
      </div>
      {error !== undefined && (
        <p role="alert" className="text-state-down">
          ■ {error}
        </p>
      )}
      {stdout !== "" && (
        <pre className="max-h-80 overflow-auto rounded-(--radius-control) bg-surface-sunken p-2 font-mono text-data whitespace-pre-wrap">
          {stdout}
        </pre>
      )}
      {stderr !== "" && (
        <pre className="max-h-80 overflow-auto rounded-(--radius-control) bg-surface-sunken p-2 font-mono text-data whitespace-pre-wrap text-state-down">
          {stderr}
        </pre>
      )}
      {phase === "done" && stdout === "" && stderr === "" && (
        <p className="text-ink-muted">{t("actions.noOutput")}</p>
      )}
    </section>
  );
}

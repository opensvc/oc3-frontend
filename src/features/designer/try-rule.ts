import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { problemText } from "@/lib/api/problem";
import { readProp } from "@/lib/row";
import { toActionRows, type ActionRow } from "@/features/actions/action-row";

/** What a try runs on the node: the check of the rule, or its fixable test; never a fix. */
export type TryAction = "check" | "fixable";

/**
 * Where a try stands, from the status of its action queue entry (the statuses of
 * `actiond`): waiting for the node to take it (W, N, S), run by the node (R),
 * done (T), or cancelled (C).
 */
export type TryPhase = "queued" | "running" | "done" | "cancelled";

export function tryPhase(status: string): TryPhase {
  switch (status) {
    case "R":
      return "running";
    case "T":
      return "done";
    case "C":
      return "cancelled";
    default:
      return "queued";
  }
}

/** The verdict of the object by its exit code: 0 ok, 2 n/a, anything else nok. */
export type TryVerdict = "ok" | "nok" | "na";

export function tryVerdict(ret: string): TryVerdict {
  if (ret === "0") return "ok";
  if (ret === "2") return "na";
  return "nok";
}

/** How often the entry is read while the node has not answered. */
export const TRY_POLL_MS = 2000;
/** How long the entry is followed: an om3 node takes its actions within a minute or so. */
export const TRY_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * The interval of the next read of the entry, or false to stop: once the node has
 * answered or the try was cancelled, or past the timeout since it was queued.
 */
export function tryRefetchInterval(
  row: ActionRow | null | undefined,
  queuedAt: number,
  now: number,
): number | false {
  if (row !== null && row !== undefined) {
    const phase = tryPhase(row.status);
    if (phase === "done" || phase === "cancelled") return false;
  }
  if (now - queuedAt >= TRY_TIMEOUT_MS) return false;
  return TRY_POLL_MS;
}

/** Queues the try of a rule on a node; the id of the action queue entry it gets. */
export function useQueueTry() {
  return useMutation({
    mutationFn: async (input: {
      nodeId: string;
      varClass: string;
      value: string;
      action: TryAction;
    }) => {
      const { data, error } = await api.POST("/compliance/try", {
        body: {
          node_id: input.nodeId,
          class: input.varClass,
          value: input.value,
          action: input.action,
        },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return { id: String(data.id), queuedAt: Date.now() };
    },
  });
}

/**
 * The action queue entry of a try, read every TRY_POLL_MS until the node answered,
 * while `active`: the reads stop when the user stops following it, the last one kept.
 */
export function useTryResult(
  queued: { id: string; queuedAt: number } | undefined,
  active: boolean,
) {
  return useQuery({
    queryKey: ["designer", "try", queued?.id],
    enabled: queued !== undefined && active,
    // Followed by its own interval, not by the change notifications of the queue.
    meta: { liveTables: [] },
    refetchInterval: (query) =>
      queued === undefined || !active
        ? false
        : tryRefetchInterval(query.state.data, queued.queuedAt, Date.now()),
    queryFn: async (): Promise<ActionRow | null> => {
      const { data, error } = await api.GET("/actions/{id}", {
        params: {
          path: { id: queued?.id ?? "" },
          query: { props: "id,status,ret,stdout,stderr,date_queued,date_dequeued" },
        },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return toActionRows(data.data)[0] ?? null;
    },
  });
}

/** Cancels a try the node has not taken yet; the refusal of the API, or null. */
export async function cancelTry(id: string): Promise<string | null> {
  const { data, error } = await api.POST("/actions", { body: { id, status: "C" } });
  if (error !== undefined) return problemText(error);
  const refusal = readProp(data, "error");
  return typeof refusal === "string" && refusal !== "" ? refusal : null;
}

/**
 * Whether an agent of that version is an om3 one, as the collector tells it
 * (agentOM3): a major version of 3 or more. A try runs on an om3 node only.
 */
export function isOM3(version: unknown): boolean {
  if (typeof version !== "string") return false;
  const major = Number.parseInt(version.replace(/^[vV]/, "").split(".")[0] ?? "", 10);
  return Number.isFinite(major) && major >= 3;
}

/** The nodes a rule may be tried on: those the user sees running an om3 agent, by name. */
export function useTryNodes(enabled: boolean) {
  return useQuery({
    queryKey: ["compliance-try-nodes"],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<{ value: string; label: string }[]> => {
      const { data, error } = await api.GET("/nodes", {
        params: { query: { props: "node_id,nodename,version", orderby: "nodename", limit: 0 } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      const rows: { node_id?: string; nodename?: string; version?: string }[] = Array.isArray(
        data.data,
      )
        ? data.data
        : [];
      return rows.flatMap((row) =>
        row.node_id === undefined || !isOM3(row.version)
          ? []
          : [{ value: row.node_id, label: row.nodename ?? row.node_id }],
      );
    },
  });
}

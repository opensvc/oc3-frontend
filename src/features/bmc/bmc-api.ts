import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/client";
import { problemText } from "@/lib/api/problem";
import { parseListSearch, type ListSearch, type ResolvedListSearch } from "@/lib/list-search";
import { toPage, type ListPage } from "@/lib/api/page";
import { filterQuery, type ColumnFilters } from "@/lib/column-filters";
import { STATS_LIMIT, toValueStats, type ValueStats } from "@/lib/api/value-stats";

export type BmcStatus = components["schemas"]["BmcStatus"];
export type BmcPoller = components["schemas"]["BmcPoller"];
export type BmcPollerInput = components["schemas"]["BmcPollerInput"];
export type BmcCredential = components["schemas"]["BmcCredential"];
export type BmcCredentialInput = components["schemas"]["BmcCredentialInput"];
export type BmcEndpoint = components["schemas"]["BmcEndpoint"];
export type BmcEndpointInput = components["schemas"]["BmcEndpointInput"];
export type BmcEndpointDetail = components["schemas"]["BmcEndpointDetail"];
export type BmcState = BmcEndpoint["state"];
export type BmcHealth = components["schemas"]["BmcHealth"];
export type BmcHealthComponent = components["schemas"]["BmcHealthComponent"];
export type BmcCandidate = components["schemas"]["BmcCandidate"];
export type BmcDiscovery = components["schemas"]["BmcDiscovery"];
export type BmcDiscoveryInput = components["schemas"]["BmcDiscoveryInput"];
/** The worst health of the components of a BMC, "" until read. */
export type BmcHealthValue = BmcEndpoint["health"];
export type BmcRule = components["schemas"]["BmcRule"];
export type BmcRuleName = components["schemas"]["BmcRuleName"];
export type NodeFieldSource = components["schemas"]["NodeFieldSource"];
export type NodeFieldOwner = components["schemas"]["NodeFieldOwner"];

/** Every state of a BMC, in the order a reader goes through them. */
export const BMC_STATES: readonly BmcState[] = [
  "new",
  "ok",
  "pending",
  "unreachable",
  "auth_failed",
  "error",
  "unmatched",
  "mismatch",
];

export const BMC_RULES: readonly BmcRuleName[] = ["owned", "fill", "off"];

/**
 * The tint of the badge of each state: green when the collect went through,
 * orange when an operator has something to do (approve, match, check the
 * serial), red when the poller could not read the BMC, neutral before the first
 * collect. The classes are written out in full: Tailwind does not see names
 * built at runtime.
 */
/** The colors of a health, the same as the states: an unknown one muted. */
export function bmcHealthClass(health: string): string {
  switch (health) {
    case "OK":
      return "bg-state-up-soft text-state-up";
    case "Warning":
      return "bg-state-warn-soft text-state-warn";
    case "Critical":
      return "bg-state-down-soft text-state-down";
    default:
      return "bg-surface-sunken text-ink-muted";
  }
}

/** Whether a health tells of a problem. */
export function bmcDegraded(health: string): boolean {
  return health === "Warning" || health === "Critical";
}

export const BMC_STATE_CLASS: Record<BmcState, string> = {
  new: "bg-surface-sunken text-ink-muted",
  ok: "bg-state-up-soft text-state-up",
  pending: "bg-state-warn-soft text-state-warn",
  unmatched: "bg-state-warn-soft text-state-warn",
  ambiguous: "bg-state-warn-soft text-state-warn",
  mismatch: "bg-state-warn-soft text-state-warn",
  unreachable: "bg-state-down-soft text-state-down",
  auth_failed: "bg-state-down-soft text-state-down",
  error: "bg-state-down-soft text-state-down",
};

/**
 * The address of the web interface of a BMC: the address as declared when it
 * names its scheme, https otherwise, as the poller reads it. A bare IPv6
 * address takes its brackets, without which the browser would read its last
 * group as a port.
 */
export function bmcWebUrl(address: string): string {
  const trimmed = address.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  const bareIpv6 = !trimmed.startsWith("[") && (trimmed.match(/:/g)?.length ?? 0) > 1;
  return `https://${bareIpv6 ? `[${trimmed}]` : trimmed}`;
}

/**
 * The body changing some settings of a BMC and keeping the others: the API
 * replaces them all, a field absent taking its default (no node, no credentials,
 * no poller, certificate not checked), so the current ones are sent along.
 */
export function endpointInput(
  endpoint: BmcEndpoint,
  change: Partial<BmcEndpointInput> = {},
): BmcEndpointInput {
  return {
    address: endpoint.address,
    ...(endpoint.node_id === "" ? {} : { node_id: endpoint.node_id }),
    credential_id: endpoint.credential_id ?? null,
    poller_id: endpoint.poller_id ?? null,
    insecure: endpoint.insecure,
    ...change,
  };
}

/**
 * The rules to save: those of the draft, every property named, a property given
 * its default rule having it, as the API reads it. Undefined when the draft
 * changes nothing.
 */
export function rulesToSave(
  rules: readonly BmcRule[],
  draft: Readonly<Record<string, BmcRuleName>>,
): Record<string, BmcRuleName> | undefined {
  const next = Object.fromEntries(rules.map((r) => [r.field, draft[r.field] ?? r.rule]));
  return rules.some((r) => next[r.field] !== r.rule) ? next : undefined;
}

/**
 * Runs `action` on each item one after the other, so as not to flood the API with
 * a large selection, and returns the failures with their message: a refusal of
 * one item does not stop the others.
 */
export async function eachOf<T>(
  items: readonly T[],
  action: (item: T) => Promise<unknown>,
): Promise<{ item: T; message: string }[]> {
  const failures: { item: T; message: string }[] = [];
  for (const item of items) {
    try {
      await action(item);
    } catch (error) {
      failures.push({ item, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return failures;
}

/** The root of the query keys of the BMC, which their table changes refresh. */
export const BMC_KEY = ["bmc"] as const;

/** The query key of the BMC of a node, under the node for its live refreshes. */
export function nodeBmcKey(nodeId: string) {
  return ["node", nodeId, "bmc"] as const;
}

export function nodeFieldSourcesKey(nodeId: string) {
  return ["node", nodeId, "field-sources"] as const;
}

/**
 * Whether the BMC integration is on, which every BMC control waits for: off, the
 * API answers 404 to every BMC route. A collector that does not know the route,
 * or any failure to read it, counts as off.
 */
export function useBmcStatus() {
  return useQuery({
    queryKey: ["bmc", "status"],
    // Read by every node panel: it changes with the configuration, and the
    // count of the BMC of no node with the BMC.
    staleTime: 5 * 60 * 1000,
    meta: { liveTables: ["bmc_endpoints"] },
    queryFn: async (): Promise<BmcStatus> => {
      const { data, error } = await api.GET("/bmc/status");
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** True once the collector says the BMC integration is on. */
export function useBmcEnabled(): boolean {
  return useBmcStatus().data?.enabled === true;
}

export type BmcEndpointRow = components["schemas"]["BmcEndpointRow"];

/** The props of the BMC list, in the order of the columns on offer. */
export const BMC_ENDPOINT_PROPS = [
  "address",
  "nodename",
  "app",
  "state",
  "health",
  "last_collect",
  "last_health",
  "poller_name",
  "credential_name",
  "insecure",
  "approved",
  "last_error",
  "refresh_requested",
  "created_by",
  "created",
  "updated",
  "id",
  "node_id",
] as const satisfies readonly (keyof BmcEndpointRow)[];

/** One page of the BMC list, with the sort, the filters and the columns of search. */
export async function fetchBmcEndpoints(
  search: ResolvedListSearch,
  props: string,
): Promise<ListPage<BmcEndpointRow>> {
  // One row more than the page: the list does not return the total of a selection.
  const { data, error } = await api.GET("/bmc/endpoints", {
    params: {
      query: {
        props,
        orderby: search.sort.join(","),
        offset: search.offset,
        limit: search.limit + 1,
        filter: filterQuery(search.filters),
      },
    },
  });
  if (error !== undefined) throw new Error(problemText(error));
  const rows: BmcEndpointRow[] = Array.isArray(data.data) ? data.data : [];
  return toPage(rows, data.meta, search.limit);
}

export type BmcEventRow = components["schemas"]["BmcEventRow"];

/** The properties of an entry of a log of events, in the order of the columns. */
export const BMC_EVENT_PROPS = [
  "created",
  "severity",
  "nodename",
  "app",
  "address",
  "log",
  "sensor",
  "message",
  "message_id",
  "entry_id",
  "repaired",
  "collected",
  "id",
  "node_id",
  "endpoint_id",
] as const;

/** The entries of the logs of events of the BMC (IML, SEL), a page of the list. */
export async function fetchBmcEvents(
  search: ResolvedListSearch,
  props: string,
): Promise<ListPage<BmcEventRow>> {
  const { data, error } = await api.GET("/bmc/events", {
    params: {
      query: {
        props,
        orderby: search.sort.join(","),
        offset: search.offset,
        limit: search.limit + 1,
        filter: filterQuery(search.filters),
      },
    },
  });
  if (error !== undefined) throw new Error(problemText(error));
  const rows: BmcEventRow[] = Array.isArray(data.data) ? data.data : [];
  return toPage(rows, data.meta, search.limit);
}

/** The distribution of the values of a column of the events over the selection. */
export async function bmcEventStats(prop: string, filters: ColumnFilters): Promise<ValueStats> {
  const query = { props: prop, stats: "1", limit: STATS_LIMIT, filter: filterQuery(filters) };
  const response = await api.GET("/bmc/events", { params: { query } });
  if (response.error !== undefined) throw new Error(problemText(response.error));
  return toValueStats(response.data.data, response.data.meta, prop);
}

/** The newest entries of the logs of events of a node or a BMC, `prop` and `id` saying which. */
export function useRecentBmcEvents(prop: "node_id" | "endpoint_id", id: string, enabled = true) {
  return useQuery({
    queryKey: ["bmc", "events", "recent", prop, id],
    enabled: enabled && id !== "",
    meta: { liveTables: ["bmc_events"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/events", {
        params: {
          query: {
            props: "id,created,severity,log,sensor,message,repaired",
            orderby: "-created",
            limit: RECENT_EVENTS,
            filter: [`${prop}:eq:${id}`],
          },
        },
      });
      if (error !== undefined) throw new Error(problemText(error));
      const rows: BmcEventRow[] = Array.isArray(data.data) ? data.data : [];
      return rows;
    },
  });
}

/** The entries of the logs of events of a node the node panel shows, the newest. */
export const NODE_BMC_EVENTS_LIMIT = 100;

/**
 * The latest entries of the logs of events of the BMC of a node, the newest
 * first, and how many there are in all.
 */
export function useNodeBmcEvents(nodeId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["bmc", "events", "node", nodeId],
    enabled: enabled && nodeId !== undefined,
    meta: { liveTables: ["bmc_events"] },
    queryFn: async ({ signal }) => {
      const { data, error } = await api.GET("/bmc/events", {
        signal,
        params: {
          query: {
            props:
              "id,created,severity,address,endpoint_id,log,entry_id,sensor,message_id,message,repaired",
            orderby: "-created,-id",
            // One more than shown: whether older entries remain.
            limit: NODE_BMC_EVENTS_LIMIT + 1,
            meta: "1",
            filter: [`node_id:eq:${nodeId ?? ""}`],
          },
        },
      });
      if (error !== undefined) throw new Error(problemText(error));
      const rows: BmcEventRow[] = Array.isArray(data.data) ? data.data : [];
      return toPage(rows, data.meta, NODE_BMC_EVENTS_LIMIT);
    },
  });
}

/** An entry of a log of events, all its properties, for its panel. */
export function useBmcEvent(id: string | undefined) {
  return useQuery({
    queryKey: ["bmc", "events", "one", id],
    enabled: id !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/events", {
        params: {
          query: { props: BMC_EVENT_PROPS.join(","), limit: 1, filter: [`id:eq:${id ?? ""}`] },
        },
      });
      if (error !== undefined) throw new Error(problemText(error));
      const rows: BmcEventRow[] = Array.isArray(data.data) ? data.data : [];
      return rows.at(0) ?? null;
    },
  });
}

/** The entries of the logs of events a node or a BMC shows, the newest. */
export const RECENT_EVENTS = 10;

/** The distribution of the values of a column over the selection. */
export async function bmcEndpointStats(prop: string, filters: ColumnFilters): Promise<ValueStats> {
  const query = { props: prop, stats: "1", limit: STATS_LIMIT, filter: filterQuery(filters) };
  const response = await api.GET("/bmc/endpoints", { params: { query } });
  if (response.error !== undefined) throw new Error(problemText(response.error));
  return toValueStats(response.data.data, response.data.meta, prop);
}

/** The ids of every BMC of the selection, filters applied, all pages. */
export async function bmcEndpointIds(filters: ColumnFilters): Promise<string[]> {
  const { data, error } = await api.GET("/bmc/endpoints", {
    params: { query: { props: "id", limit: 0, filter: filterQuery(filters) } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  const rows: BmcEndpointRow[] = Array.isArray(data.data) ? data.data : [];
  return rows.flatMap((row) => (row.id === undefined ? [] : [String(row.id)]));
}

/** A BMC, for an action on it: its settings as the panel shows them. */
export async function fetchEndpoint(id: number): Promise<BmcEndpoint> {
  const { data, error } = await api.GET("/bmc/endpoints/{endpoint_id}", {
    params: { path: { endpoint_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data.endpoint;
}

/** A BMC with its last inventory and the changes it makes to its node. */
export function useBmcEndpoint(id: number | undefined) {
  return useQuery({
    queryKey: ["bmc", "endpoint", id],
    enabled: id !== undefined,
    meta: { liveTables: ["bmc_endpoints", "node_bmc", "bmc_field_rules"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/endpoints/{endpoint_id}", {
        params: { path: { endpoint_id: id ?? 0 } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** The pollers, read by a Manager only, as the API allows. */
export function useBmcPollers(enabled: boolean) {
  return useQuery({
    queryKey: ["bmc", "pollers"],
    enabled,
    meta: { liveTables: ["bmc_pollers"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/pollers");
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** The credentials profiles, read by a Manager only, as the API allows. */
export function useBmcCredentials(enabled: boolean) {
  return useQuery({
    queryKey: ["bmc", "credentials"],
    enabled,
    meta: { liveTables: ["bmc_credentials"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/credentials");
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** The discoveries, and the count of addresses one probes at most. Manager. */
export function useBmcDiscoveries(enabled: boolean) {
  return useQuery({
    queryKey: ["bmc", "discoveries"],
    enabled,
    meta: { liveTables: ["bmc_discoveries"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/discoveries");
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

export async function createDiscovery(body: BmcDiscoveryInput): Promise<BmcDiscovery> {
  const { data, error } = await api.POST("/bmc/discoveries", { body });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function updateDiscovery(id: number, body: BmcDiscoveryInput): Promise<BmcDiscovery> {
  const { data, error } = await api.POST("/bmc/discoveries/{discovery_id}", {
    params: { path: { discovery_id: id } },
    body,
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function deleteDiscovery(id: number): Promise<void> {
  const { error } = await api.DELETE("/bmc/discoveries/{discovery_id}", {
    params: { path: { discovery_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
}

export async function runDiscovery(id: number): Promise<BmcDiscovery> {
  const { data, error } = await api.POST("/bmc/discoveries/{discovery_id}/run", {
    params: { path: { discovery_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

/**
 * Creates the node of a BMC no node bears the serial of, a server without
 * agent: a new node of the name and app given, whatever the nodes of that
 * name; the BMC is attached to it and read at once.
 */
export async function createNodeForBmc(
  id: number,
  nodename: string,
  app: string,
): Promise<BmcEndpoint> {
  const { data, error } = await api.POST("/bmc/endpoints/{endpoint_id}/node", {
    params: { path: { endpoint_id: id } },
    body: { nodename, app },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export function useBmcRules(enabled = true) {
  return useQuery({
    queryKey: ["bmc", "rules"],
    enabled,
    meta: { liveTables: ["bmc_field_rules"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/bmc/rules");
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** The BMC of a node, read only once the integration is known to be on. */
export function useNodeBmc(nodeId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: nodeBmcKey(nodeId ?? ""),
    enabled: enabled && nodeId !== undefined,
    meta: { liveTables: ["bmc_endpoints", "node_bmc"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/nodes/{node_id}/bmc", {
        params: { path: { node_id: nodeId ?? "" } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/**
 * Who wrote last the properties of a node a BMC may set, and those a BMC owns,
 * which a user can not change. Read whether the integration is on or not: the
 * agent and the users are sources too.
 */
export function useNodeFieldSources(nodeId: string | undefined) {
  return useQuery({
    queryKey: nodeFieldSourcesKey(nodeId ?? ""),
    enabled: nodeId !== undefined,
    meta: { liveTables: ["nodes", "node_bmc"] },
    queryFn: async () => {
      const { data, error } = await api.GET("/nodes/{node_id}/field_sources", {
        params: { path: { node_id: nodeId ?? "" } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** The users, by email, for the user a poller signs in as. */
export function useUserOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["users", "bmc-options"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await api.GET("/users", {
        params: { query: { props: "id,email,first_name,last_name", limit: 0 } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      const rows = Array.isArray(data.data) ? data.data : [];
      return rows
        .flatMap((row) => {
          if (row.id === undefined) return [];
          const name = [row.first_name, row.last_name].filter(Boolean).join(" ");
          const email = row.email ?? "";
          return [
            {
              value: String(row.id),
              label: name === "" ? email : email === "" ? name : `${name} <${email}>`,
            },
          ];
        })
        .sort((a, b) => a.label.localeCompare(b.label));
    },
  });
}

export async function createEndpoint(body: BmcEndpointInput): Promise<BmcEndpoint> {
  const { data, error } = await api.POST("/bmc/endpoints", { body });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function updateEndpoint(id: number, body: BmcEndpointInput): Promise<BmcEndpoint> {
  const { data, error } = await api.POST("/bmc/endpoints/{endpoint_id}", {
    params: { path: { endpoint_id: id } },
    body,
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function deleteEndpoint(id: number): Promise<void> {
  const { error } = await api.DELETE("/bmc/endpoints/{endpoint_id}", {
    params: { path: { endpoint_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
}

export async function refreshEndpoint(id: number): Promise<BmcEndpoint> {
  const { data, error } = await api.POST("/bmc/endpoints/{endpoint_id}/refresh", {
    params: { path: { endpoint_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function applyEndpoint(id: number): Promise<BmcEndpointDetail> {
  const { data, error } = await api.POST("/bmc/endpoints/{endpoint_id}/apply", {
    params: { path: { endpoint_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function savePoller(id: number | undefined, body: BmcPollerInput): Promise<BmcPoller> {
  const { data, error } =
    id === undefined
      ? await api.POST("/bmc/pollers", { body })
      : await api.POST("/bmc/pollers/{poller_id}", { params: { path: { poller_id: id } }, body });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function deletePoller(id: number): Promise<void> {
  const { error } = await api.DELETE("/bmc/pollers/{poller_id}", {
    params: { path: { poller_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
}

export async function saveCredential(
  id: number | undefined,
  body: BmcCredentialInput,
): Promise<BmcCredential> {
  const { data, error } =
    id === undefined
      ? await api.POST("/bmc/credentials", { body })
      : await api.POST("/bmc/credentials/{credential_id}", {
          params: { path: { credential_id: id } },
          body,
        });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

export async function deleteCredential(id: number): Promise<void> {
  const { error } = await api.DELETE("/bmc/credentials/{credential_id}", {
    params: { path: { credential_id: id } },
  });
  if (error !== undefined) throw new Error(problemText(error));
}

export async function saveRules(rules: Record<string, BmcRuleName>): Promise<BmcRule[]> {
  const { data, error } = await api.PUT("/bmc/rules", { body: { rules } });
  if (error !== undefined) throw new Error(problemText(error));
  return data.data;
}

/** The label of a node property, as the node panel names it. */
export function useFieldLabel() {
  const { t } = useTranslation();
  return (field: string) => t(`nodes.fields.${field}`, { defaultValue: field });
}

/** The tabs of the BMC page. */
export type BmcSection = "endpoints" | "events" | "discovery" | "pollers" | "credentials" | "rules";

export const BMC_SECTIONS: readonly BmcSection[] = [
  "endpoints",
  "events",
  "discovery",
  "pollers",
  "credentials",
  "rules",
];

/**
 * The search of the page: that of the lists, which holds the BMC selected (`sel`)
 * and the record a badge opens over the page (`peek`), and the tab on display.
 */
export function parseBmcSearch(raw: Record<string, unknown>): ListSearch & {
  section?: BmcSection;
} {
  return { ...parseListSearch(raw), section: BMC_SECTIONS.find((s) => s === raw.section) };
}

/** An address of the list of BMC to declare, and its line. */
export interface DeclareLine {
  line: number;
  address: string;
}

/**
 * The addresses of a list of BMC to declare: one or more a line, separated by
 * spaces, commas or semicolons; the empty lines and those starting with #
 * are skipped, and an address listed twice is declared once.
 */
export function parseDeclareLines(text: string): DeclareLine[] {
  const seen = new Set<string>();
  return text.split("\n").flatMap((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return [];
    return line.split(/[\s,;]+/).flatMap((address) => {
      const key = address.toLowerCase();
      if (address === "" || seen.has(key)) return [];
      seen.add(key);
      return [{ line: i + 1, address }];
    });
  });
}

/**
 * The panel open: creating a record, or a record by id, shown or being edited.
 */
export type Open = "new" | { id: number; editing: boolean } | undefined;

/** The id of the record of a panel open on one, else undefined. */
export function openId(open: Open): number | undefined {
  return open === undefined || open === "new" ? undefined : open.id;
}

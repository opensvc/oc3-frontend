import { useQuery } from "@tanstack/react-query";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/client";
import { problemText } from "@/lib/api/problem";

export type FormScript = components["schemas"]["FormScript"];
export type FormScriptDetail = components["schemas"]["FormScriptDetail"];
export type FormScriptUsage = components["schemas"]["FormScriptUsage"];
export type FormScriptsImportReport = components["schemas"]["FormScriptsImportReport"];
export type FormScriptsRunners = components["schemas"]["FormScriptsRunners"];
export type FormScriptRuntime = FormScript["runtime"];

/** The runtimes of the catalog: an interpreter of the collector, or the script itself. */
export const RUNTIMES: readonly FormScriptRuntime[] = ["sh", "bash", "python3", "binary"];

/** The name of a script: a lowercase letter, then lowercase letters, digits, _ or -. */
export const SCRIPT_NAME = /^[a-z][a-z0-9_-]{0,63}$/;

/** A timeout: empty for the limit of the collector, or a duration as 30s, 2m, 1m30s. */
export const TIMEOUT = /^$|^(\d+(\.\d+)?(ms|s|m|h))+$/;

/** The path of the page of a new script, a name no script may have. */
export const NEW_SCRIPT = "new-script";

/**
 * A change refused because the script changed since it was read: the API
 * answers 412, and the page offers to reload it.
 */
export class StaleScriptError extends Error {}

function failure(error: unknown, response: Response): Error {
  const text = problemText(error);
  return response.status === 412 ? new StaleScriptError(text) : new Error(text);
}

function optional(s: string): string | undefined {
  const v = s.trim();
  return v === "" ? undefined : v;
}

/** The scripts of the catalog, by name. */
export function useFormScripts() {
  return useQuery({
    queryKey: ["form-scripts"],
    queryFn: async () => {
      const { data, error } = await api.GET("/form_scripts");
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** A script with its content and history, now or as it was at revision. */
export function useFormScript(name: string | undefined, revision?: string) {
  return useQuery({
    queryKey: ["form-scripts", name, revision ?? ""],
    enabled: name !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET("/form_scripts/{name}", {
        params: { path: { name: name ?? "" }, query: { revision } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** The outputs of the forms running a script. */
export function useFormScriptUsage(name: string | undefined) {
  return useQuery({
    queryKey: ["form-scripts", name, "usage"],
    enabled: name !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET("/form_scripts/{name}/usage", {
        params: { path: { name: name ?? "" } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** What a script is written from: its manifest and its content. */
export interface ScriptDraft {
  runtime: FormScriptRuntime;
  timeout: string;
  description: string;
  content: string;
  /** base64 for a binary content. */
  encoding: "text" | "base64";
  message: string;
  /** The hosts it may reach, one a line. */
  hosts: string;
  /** The private networks they may resolve to, one a line. */
  networks: string;
  /** The form connectors it gets the url and secrets of, one a line. */
  connectors: string;
  /** Whether it gets a token of the submitter for the collector API. */
  api: boolean;
}

/** The items of a text, one a line or separated by spaces or commas. */
export function splitList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((v) => v.trim())
    .filter((v) => v !== "");
}

/** A list as the text of a field, one a line. */
export function joinList(list: string[] | undefined): string {
  return (list ?? []).join("\n");
}

function listOrNone(text: string): string[] | undefined {
  const l = splitList(text);
  return l.length === 0 ? undefined : l;
}

function writeBody(d: ScriptDraft) {
  return {
    runtime: d.runtime,
    timeout: optional(d.timeout),
    description: optional(d.description),
    content: d.content,
    encoding: d.encoding,
    message: optional(d.message),
    hosts: listOrNone(d.hosts),
    networks: listOrNone(d.networks),
    connectors: listOrNone(d.connectors),
    api: d.api ? true : undefined,
  };
}

/** The draft of a script read. */
export function draftOf(s: FormScriptDetail | undefined, content: string): ScriptDraft {
  return {
    runtime: s?.runtime ?? "sh",
    timeout: s?.timeout ?? "",
    description: s?.description ?? "",
    content: s?.content ?? content,
    encoding: s?.encoding ?? "text",
    message: "",
    hosts: joinList(s?.hosts),
    networks: joinList(s?.networks),
    connectors: joinList(s?.connectors),
    api: s?.api ?? false,
  };
}

/** The form runners alive, which run the scripts. */
export function useFormScriptsRunners() {
  return useQuery({
    queryKey: ["form-scripts-runners"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await api.GET("/form_scripts_runners");
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** Stops the scripts a submission runs; returns how many were told to. */
export async function cancelFormScripts(resultsId: number): Promise<number> {
  const { data, error } = await api.POST("/form_output_results/{results_id}/cancel", {
    params: { path: { results_id: resultsId } },
  });
  if (error !== undefined) throw new Error(problemText(error));
  return data.cancelled;
}

/** Adds a script to the catalog. */
export async function createFormScript(name: string, d: ScriptDraft): Promise<FormScriptDetail> {
  const { data, error, response } = await api.POST("/form_scripts", {
    body: { name, ...writeBody(d) },
  });
  if (error !== undefined) throw failure(error, response);
  return data;
}

/** Replaces a script, from its revision base. */
export async function putFormScript(
  name: string,
  base: string,
  d: ScriptDraft,
): Promise<FormScriptDetail> {
  const { data, error, response } = await api.PUT("/form_scripts/{name}", {
    params: { path: { name } },
    body: { base, ...writeBody(d) },
  });
  if (error !== undefined) throw failure(error, response);
  return data;
}

/** Restores a script as it was at revision, over its state at base. */
export async function restoreFormScript(
  name: string,
  revision: string,
  base: string,
): Promise<FormScriptDetail> {
  const { data, error, response } = await api.POST("/form_scripts/{name}/restore", {
    params: { path: { name } },
    body: { revision, base },
  });
  if (error !== undefined) throw failure(error, response);
  return data;
}

/** Removes a script no output runs, from its revision base. */
export async function deleteFormScript(name: string, base: string): Promise<void> {
  const { error, response } = await api.DELETE("/form_scripts/{name}", {
    params: { path: { name }, query: { base } },
  });
  if (error !== undefined) throw failure(error, response);
}

/** Moves the scripts the outputs run by Path into the catalog; dryRun reports only. */
export async function importFormScripts(dryRun: boolean): Promise<FormScriptsImportReport> {
  const { data, error } = await api.POST("/form_scripts_import", { body: { dry_run: dryRun } });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

/** The size of a base64 content, in bytes. */
export function base64Size(content: string): number {
  const s = content.replace(/\s/g, "");
  if (s === "") return 0;
  const padding = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.floor((s.length * 3) / 4) - padding;
}

/** The base64 of the bytes of a file. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Whether bytes read are text a code editor shows: valid UTF-8, no NUL. */
export function isText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** The runtime a content says it is of, from its interpreter line or its magic number. */
export function guessRuntime(content: string): FormScriptRuntime | undefined {
  if (content.startsWith("\x7fELF")) return "binary";
  const first = content.split("\n", 1)[0]?.trim() ?? "";
  if (!first.startsWith("#!")) return undefined;
  const words = first.slice(2).trim().split(/\s+/);
  let interp = (words[0] ?? "").split("/").pop() ?? "";
  if (interp === "env" && words[1] !== undefined) interp = words[1];
  if (interp === "sh" || interp === "dash" || interp === "ash") return "sh";
  if (interp === "bash") return "bash";
  if (interp === "python3" || interp === "python") return "python3";
  return undefined;
}

/** The skeleton of a new script of a runtime. */
export function scriptTemplate(runtime: FormScriptRuntime): string {
  switch (runtime) {
    case "python3":
      return `#!/usr/bin/env python3
# The input, as json on stdin: data (the form data), output_id, results (of
# the outputs before it), results_id, form, submitter, script. The data, the
# output id and the results are also the arguments. Each line written is
# logged; a non-zero exit code fails the output. A json written on the file
# descriptor 3 is the data the output returns.
import json
import os
import sys

inp = json.load(sys.stdin)
print("submitted:", inp["data"])
with os.fdopen(3, "w") as result:
    json.dump({"ok": True}, result)
`;
    case "binary":
      return "";
    default:
      return `#!/bin/${runtime}
# The data of the form, as json, is $1, the output id $2, the results of the
# outputs before it $3; all of it, as json, on stdin. Each line written is
# logged; a non-zero exit code fails the output. A json written on the file
# descriptor 3 is the data the output returns.
set -e
echo "submitted: $1"
echo '{"ok": true}' >&3
`;
  }
}

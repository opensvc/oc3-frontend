import { useQuery } from "@tanstack/react-query";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/client";
import { problemText } from "@/lib/api/problem";

export type CompClass = components["schemas"]["ComplianceClass"];
export type CompClassDetail = components["schemas"]["ComplianceClassDetail"];
export type CompClassTestReport = components["schemas"]["ComplianceClassTestReport"];

/** The name of a class: a lowercase letter, then lowercase letters, digits and _. */
export const CLASS_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * A change refused because the class changed since it was read: the API
 * answers 412, and the panel offers to reload it.
 */
export class StaleClassError extends Error {}

function failure(error: unknown, response: Response): Error {
  const text = problemText(error);
  return response.status === 412 ? new StaleClassError(text) : new Error(text);
}

/** The classes, builtin and of the collector, by name. */
export function useCompClasses() {
  return useQuery({
    queryKey: ["compliance-classes"],
    queryFn: async () => {
      const { data, error } = await api.GET("/compliance/classes");
      if (error !== undefined) throw new Error(problemText(error));
      return data.data;
    },
  });
}

/** A class with its source, and its history for a class of the collector. */
export function useCompClass(name: string | undefined) {
  return useQuery({
    queryKey: ["compliance-classes", name],
    enabled: name !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET("/compliance/classes/{name}", {
        params: { path: { name: name ?? "" } },
      });
      if (error !== undefined) throw new Error(problemText(error));
      return data;
    },
  });
}

/** Checks a class and runs its tests on mock hosts, nothing written. */
export async function testCompClass(name: string, source: string): Promise<CompClassTestReport> {
  const { data, error } = await api.POST("/compliance/classes_test", { body: { name, source } });
  if (error !== undefined) throw new Error(problemText(error));
  return data;
}

/** Creates a class of the collector: refused unless it loads and passes its tests. */
export async function createCompClass(
  name: string,
  source: string,
  message: string,
): Promise<CompClassDetail> {
  const { data, error, response } = await api.POST("/compliance/classes", {
    body: { name, source, message: message.trim() === "" ? undefined : message.trim() },
  });
  if (error !== undefined) throw failure(error, response);
  return data;
}

/** Replaces the source of a class of the collector, from its revision base. */
export async function putCompClass(
  name: string,
  base: string,
  source: string,
  message: string,
): Promise<CompClassDetail> {
  const { data, error, response } = await api.PUT("/compliance/classes/{name}", {
    params: { path: { name } },
    body: { source, base, message: message.trim() === "" ? undefined : message.trim() },
  });
  if (error !== undefined) throw failure(error, response);
  return data;
}

/** Removes a class of the collector, from its revision base. */
export async function deleteCompClass(name: string, base: string): Promise<void> {
  const { error, response } = await api.DELETE("/compliance/classes/{name}", {
    params: { path: { name }, query: { base } },
  });
  if (error !== undefined) throw failure(error, response);
}

/**
 * The source with the class named name: the `class = "..."` field of the
 * class table, the first one, renamed. A copy of a class takes the name it
 * is saved under.
 */
export function renameClassSource(source: string, name: string): string {
  return source.replace(/(\bclass\s*=\s*)(["'])[^"']*\2/, `$1$2${name}$2`);
}

/**
 * The source of a copy: renamed, its aliases dropped, as they stay with the
 * class copied.
 */
export function copyClassSource(source: string, name: string): string {
  return renameClassSource(source, name).replace(/^\s*aliases\s*=\s*\{[^}]*\},?[ \t]*\n/m, "");
}

/** The skeleton of a new class, its tests included: a class saves when they pass. */
export function classTemplate(name: string): string {
  const prefix = `OSVC_COMP_${name.toUpperCase()}_`;
  return `-- ${name}: what the class keeps on target.
local obj = {
  class = "${name}",
  prefix = "${prefix}",
  description = [[
* Verify the file of a rule holds its line
]],
  example = { path = "/etc/motd", line = "Authorized use only" },
  form = {
    desc = "A line a file must hold.",
    inputs = {
      { id = "path", label = "Path", type = "string", mandatory = true },
      { id = "line", label = "Line", type = "string", mandatory = true },
    },
  },
}

-- validate returns why a rule is refused, nil for a valid one: one invalid
-- rule and none runs.
function obj.validate(rule)
  if type(rule) ~= "table" then return "a rule is a dict" end
  if type(rule.path) ~= "string" or rule.path:sub(1, 1) ~= "/" then return "path must be absolute" end
  if type(rule.line) ~= "string" or rule.line == "" then return "line is mandatory" end
end

local function has_line(content, line)
  for l in (content .. "\\n"):gmatch("(.-)\\n") do
    if l == line then return true end
  end
  return false
end

function obj.check(rule)
  local content = fs.read(rule.path)
  if content == nil then
    log.err("%s does not exist", rule.path)
    return NOK
  end
  if not has_line(content, rule.line) then
    log.err("%s has no line %q", rule.path, rule.line)
    return NOK
  end
  log.info("%s has the line %q", rule.path, rule.line)
  return OK
end

function obj.fix(rule)
  local content = fs.read(rule.path) or ""
  if has_line(content, rule.line) then return OK end
  if content ~= "" and content:sub(-1) ~= "\\n" then content = content .. "\\n" end
  fs.write(rule.path, content .. rule.line .. "\\n")
  log.info("added the line %q to %s", rule.line, rule.path)
  return OK
end

-- The tests run on mock hosts when the class is saved: files, commands
-- answered, the result wanted.
obj.tests = {
  {
    name = "the line is there",
    files = { ["/etc/motd"] = "Authorized use only\\n" },
    rule = { path = "/etc/motd", line = "Authorized use only" },
    want = OK,
  },
  {
    name = "the line is missing",
    files = { ["/etc/motd"] = "Welcome\\n" },
    rule = { path = "/etc/motd", line = "Authorized use only" },
    want = NOK, want_out = "has no line",
  },
  {
    name = "fix adds the line",
    action = "fix",
    files = { ["/etc/motd"] = "Welcome\\n" },
    rule = { path = "/etc/motd", line = "Authorized use only" },
    want = OK, want_files = { ["/etc/motd"] = "Welcome\\nAuthorized use only\\n" },
  },
  {
    name = "a relative path is refused",
    rule = { path = "motd", line = "x" },
    want = NOK, want_out = "path must be absolute",
  },
}

return obj
`;
}

/** The path of the page of a new class, a name no class may have; from: the class copied. */
export const NEW_CLASS = "new-class";

/**
 * The line of the source declaring the test of that name, 1 for the first,
 * undefined when none does: a test failed is shown there.
 */
export function testLine(source: string, name: string): number | undefined {
  const lines = source.split("\n");
  for (const [i, line] of lines.entries()) {
    for (const q of ['"', "'"]) {
      if (line.includes(`name = ${q}${name}${q}`) || line.includes(`name=${q}${name}${q}`))
        return i + 1;
    }
  }
  return undefined;
}

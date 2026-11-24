import { describe, expect, it } from "vitest";
import { CLASS_NAME, classTemplate, copyClassSource, renameClassSource } from "./comp-classes-api";

const SOURCE = `local obj = {
  class = "authkey",
  prefix = "OSVC_COMP_AUTHKEY_",
  aliases = { "authkey_list" },
  description = "x",
}
function obj.check(rule) return OK end
return obj
`;

describe("class sources", () => {
  it("renames the class field only", () => {
    const out = renameClassSource(SOURCE, "mykey");
    expect(out).toContain('class = "mykey"');
    expect(out).toContain('prefix = "OSVC_COMP_AUTHKEY_"');
  });

  it("drops the aliases of a copy, which stay with the class copied", () => {
    const out = copyClassSource(SOURCE, "mykey");
    expect(out).toContain('class = "mykey"');
    expect(out).not.toContain("aliases");
    expect(out).toContain('description = "x"');
  });

  it("starts a new class from a skeleton named after it", () => {
    const out = classTemplate("motd_line");
    expect(out).toContain('class = "motd_line"');
    expect(out).toContain('prefix = "OSVC_COMP_MOTD_LINE_"');
    expect(out).toContain("obj.tests = {");
  });

  it("checks the names", () => {
    expect(CLASS_NAME.test("motd_line")).toBe(true);
    for (const bad of ["Motd", "9x", "a-b", ""]) expect(CLASS_NAME.test(bad)).toBe(false);
  });
});

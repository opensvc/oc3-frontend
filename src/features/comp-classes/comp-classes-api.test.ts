import { describe, expect, it } from "vitest";
import {
  CLASS_NAME,
  classTemplate,
  copyClassSource,
  renameClassSource,
  testLine,
} from "./comp-classes-api";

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
  it("renames the class and the prefix of its name", () => {
    const out = renameClassSource(SOURCE, "mykey");
    expect(out).toContain('class = "mykey"');
    expect(out).toContain('prefix = "OSVC_COMP_MYKEY_"');
  });

  it("keeps a prefix chosen otherwise on a rename", () => {
    const src = SOURCE.replace("OSVC_COMP_AUTHKEY_", "OSVC_COMP_SSH_");
    expect(renameClassSource(src, "mykey")).toContain('prefix = "OSVC_COMP_SSH_"');
  });

  it("gives a copy the prefix of its name and drops the aliases, which stay with the class copied", () => {
    const src = SOURCE.replace("OSVC_COMP_AUTHKEY_", "OSVC_COMP_KEYVAL_");
    const out = copyClassSource(src, "mykey");
    expect(out).toContain('class = "mykey"');
    expect(out).toContain('prefix = "OSVC_COMP_MYKEY_"');
    expect(out).not.toContain("aliases");
    expect(out).toContain('description = "x"');
    // the tests naming the prefix follow it
    const withEnv = `${src}obj.tests = { { env = { OSVC_COMP_KEYVAL_1 = "x" } } }\n`;
    expect(copyClassSource(withEnv, "mykey")).toContain("OSVC_COMP_MYKEY_1");
    // the name typed then: the prefix follows
    expect(renameClassSource(out, "mykey2")).toContain('prefix = "OSVC_COMP_MYKEY2_"');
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

describe("testLine", () => {
  it("finds the line naming a test", () => {
    const src = 'obj.tests = {\n  {\n    name = "fix adds the line",\n    want = OK,\n  },\n}\n';
    expect(testLine(src, "fix adds the line")).toBe(3);
    expect(testLine(src, "nope")).toBeUndefined();
  });
});

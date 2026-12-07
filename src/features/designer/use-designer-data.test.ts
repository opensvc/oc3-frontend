import { describe, expect, it } from "vitest";
import { writesVariable } from "./use-designer-data";

describe("writesVariable", () => {
  it("keeps the forms writing a compliance variable, and those without outputs", () => {
    expect(writesVariable({ Outputs: [{ Dest: "compliance variable", Class: "sysctl" }] })).toBe(
      true,
    );
    expect(writesVariable({ Inputs: [] })).toBe(true);
    expect(writesVariable(null)).toBe(true);
  });
  it("drops an embedded form, its output writing no variable", () => {
    expect(writesVariable({ Outputs: [{ Format: "list of dict", Type: "json" }] })).toBe(false);
    expect(writesVariable({ Outputs: [{ Dest: "rest" }] })).toBe(false);
  });
});

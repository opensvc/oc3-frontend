import { describe, expect, test } from "vitest";
import { parseDeclareLines } from "./bmc-api";

describe("the list of BMC to declare", () => {
  test("reads the addresses of each line, skipping blank lines, comments and repeats", () => {
    expect(
      parseDeclareLines("ilo-a.example.com\n\n# lab\n10.0.0.2, 10.0.0.3;10.0.0.4\n  10.0.0.2  \n"),
    ).toEqual([
      { line: 1, address: "ilo-a.example.com" },
      { line: 4, address: "10.0.0.2" },
      { line: 4, address: "10.0.0.3" },
      { line: 4, address: "10.0.0.4" },
    ]);
  });
});

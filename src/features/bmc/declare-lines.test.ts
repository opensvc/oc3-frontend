import { describe, expect, test } from "vitest";
import { parseDeclareLines } from "./bmc-api";

describe("the list of BMC to declare", () => {
  test("reads an address and a node a line, skipping blank lines and comments", () => {
    expect(
      parseDeclareLines(
        "ilo-a.example.com  node-a\n\n# lab\n10.0.0.2, node-b\n10.0.0.3;node-c\n  10.0.0.4  \n",
      ),
    ).toEqual([
      { line: 1, address: "ilo-a.example.com", nodename: "node-a" },
      { line: 4, address: "10.0.0.2", nodename: "node-b" },
      { line: 5, address: "10.0.0.3", nodename: "node-c" },
      { line: 6, address: "10.0.0.4", nodename: "" },
    ]);
  });
});

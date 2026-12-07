import { describe, expect, it } from "vitest";
import {
  formatCapacityMiB,
  formatDuration,
  formatPercent,
  formatSizeBytes,
  formatSizeMiB,
} from "./format";
import { formatBytes } from "@/features/safe/use-safe";
import { matchesFilter, sortRows } from "./local-list";

// A datum never reported reaches the client as null: it shows empty, never as a
// 0, "0 B", "NaN" or a crash.
describe("formatters with a null value", () => {
  it("leave a size empty", () => {
    expect(formatSizeMiB(null, "en")).toBe("");
    expect(formatSizeBytes(null, "en")).toBe("");
    expect(formatCapacityMiB(null, "en")).toBe("");
    expect(formatBytes(null, "en")).toBe("");
  });

  it("leave a duration and a percent empty", () => {
    expect(formatDuration(null, "en")).toBe("");
    expect(formatDuration(undefined, "en")).toBe("");
    expect(formatDuration(Number.NaN, "en")).toBe("");
    expect(formatPercent(null, "en")).toBe("");
    expect(formatPercent(Number.NaN, "en")).toBe("");
  });

  it("still format a real value", () => {
    expect(formatSizeMiB(4096, "en")).toBe("4 GiB");
    expect(formatSizeBytes(512, "en")).toBe("512 B");
    expect(formatCapacityMiB(2 * 1024 * 1024, "en")).toBe("2 TiB");
    expect(formatDuration(0, "en")).toBe("0s");
    expect(formatDuration(90, "en")).toBe("1m 30s");
    expect(formatPercent(0, "en")).toBe("0 %");
    expect(formatBytes(0, "en")).toBe("0 B");
  });
});

describe("local lists with a null value", () => {
  it("filter it as empty", () => {
    expect(matchesFilter(null, "empty")).toBe(true);
    expect(matchesFilter(null, "!empty")).toBe(false);
    expect(matchesFilter(null, "0")).toBe(false);
    expect(matchesFilter(0, "empty")).toBe(false);
  });

  it("sort it first, as SQL", () => {
    const rows = [{ v: 2 }, { v: null }, { v: 0 }];
    const sorted = sortRows(rows, ["v"], (row, prop) => row[prop as "v"]);
    expect(sorted.map((row) => row.v)).toEqual([null, 0, 2]);
  });
});

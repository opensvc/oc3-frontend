import { describe, expect, it } from "vitest";
import {
  SCRIPT_NAME,
  TIMEOUT,
  base64Size,
  draftOf,
  joinList,
  splitList,
  guessRuntime,
  isText,
  scriptTemplate,
  toBase64,
} from "./form-scripts-api";

describe("form scripts", () => {
  it("checks the names", () => {
    for (const ok of ["provision", "vm-request_2"]) expect(SCRIPT_NAME.test(ok)).toBe(true);
    for (const bad of ["Provision", "9x", "a.b", "", "a".repeat(65)])
      expect(SCRIPT_NAME.test(bad)).toBe(false);
  });

  it("checks the timeouts", () => {
    for (const ok of ["", "30s", "2m", "1m30s", "1.5h", "500ms"])
      expect(TIMEOUT.test(ok)).toBe(true);
    for (const bad of ["soon", "30", "-1s", "1d"]) expect(TIMEOUT.test(bad)).toBe(false);
  });

  it("reads the runtime of a content", () => {
    expect(guessRuntime("#!/bin/sh\necho")).toBe("sh");
    expect(guessRuntime("#! /usr/bin/env bash\n")).toBe("bash");
    expect(guessRuntime("#!/usr/bin/env python\n")).toBe("python3");
    expect(guessRuntime("\x7fELF\x02")).toBe("binary");
    expect(guessRuntime("#!/usr/bin/perl\n")).toBeUndefined();
    expect(guessRuntime("echo")).toBeUndefined();
  });

  it("starts a script from a skeleton of its runtime", () => {
    expect(scriptTemplate("bash")).toMatch(/^#!\/bin\/bash\n/);
    expect(scriptTemplate("python3")).toMatch(/^#!\/usr\/bin\/env python3\n/);
    expect(scriptTemplate("binary")).toBe("");
  });

  it("encodes a binary and tells its size", () => {
    const bytes = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0, 1, 2, 0xff]);
    const b64 = toBase64(bytes);
    expect(b64).toBe("f0VMRgABAv8=");
    expect(base64Size(b64)).toBe(8);
    expect(base64Size("")).toBe(0);
    expect(isText(bytes)).toBe(false);
    expect(isText(new TextEncoder().encode("#!/bin/sh\necho é\n"))).toBe(true);
    expect(isText(new Uint8Array([0xc3, 0x28]))).toBe(false);
  });

  it("reads the grants of a manifest as lines and back", () => {
    expect(splitList(" a.example.com\n*.b.org:8443, c ")).toEqual([
      "a.example.com",
      "*.b.org:8443",
      "c",
    ]);
    expect(splitList("")).toEqual([]);
    expect(joinList(["a", "b"])).toBe("a\nb");
    expect(joinList(undefined)).toBe("");
    const d = draftOf(undefined, "x");
    expect(d).toMatchObject({ runtime: "sh", content: "x", hosts: "", api: false });
  });
});

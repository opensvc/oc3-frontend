import { describe, expect, test } from "vitest";
import {
  BMC_STATES,
  BMC_STATE_CLASS,
  bmcWebUrl,
  eachOf,
  endpointInput,
  parseBmcSearch,
  rulesToSave,
  type BmcEndpoint,
} from "./bmc-api";

const ENDPOINT: BmcEndpoint = {
  id: 3,
  address: "ilo-n1.example.com",
  node_id: "a1b2",
  nodename: "n1",
  credential_id: 4,
  credential_name: "ilo",
  poller_id: 2,
  poller_name: "paris",
  insecure: false,
  state: "ok",
  last_error: "",
  approved: true,
  health: "",
  created_by: "admin@example.com",
  created: "2026-11-19T10:00:00Z",
  updated: "2026-11-19T10:00:00Z",
};

describe("the web interface of a BMC", () => {
  test("is reached in https unless the address names its scheme", () => {
    expect(bmcWebUrl("ilo-n1.example.com")).toBe("https://ilo-n1.example.com");
    expect(bmcWebUrl(" 10.0.0.5:8443 ")).toBe("https://10.0.0.5:8443");
    expect(bmcWebUrl("http://idrac-n2")).toBe("http://idrac-n2");
    expect(bmcWebUrl("HTTPS://idrac-n2:443")).toBe("HTTPS://idrac-n2:443");
  });

  test("brackets a bare IPv6 address, not one bracketed already", () => {
    expect(bmcWebUrl("fd00::12")).toBe("https://[fd00::12]");
    expect(bmcWebUrl("[fd00::12]:8443")).toBe("https://[fd00::12]:8443");
  });
});

describe("the state badge", () => {
  test("has a tint for every state, by what it asks of the operator", () => {
    for (const state of BMC_STATES) expect(BMC_STATE_CLASS[state]).toMatch(/text-/);
    expect(BMC_STATE_CLASS.ok).toContain("state-up");
    expect(BMC_STATE_CLASS.pending).toContain("state-warn");
    expect(BMC_STATE_CLASS.mismatch).toContain("state-warn");
    expect(BMC_STATE_CLASS.auth_failed).toContain("state-down");
    expect(BMC_STATE_CLASS.new).toContain("ink-muted");
  });
});

describe("the body changing a BMC", () => {
  test("keeps the settings not changed, the API replacing them all", () => {
    expect(endpointInput(ENDPOINT, { poller_id: 7 })).toEqual({
      address: "ilo-n1.example.com",
      node_id: "a1b2",
      credential_id: 4,
      poller_id: 7,
      insecure: false,
    });
  });

  test("clears a profile with null, and leaves out a node it has not", () => {
    const unmatched = { ...ENDPOINT, node_id: "", credential_id: null, poller_id: undefined };
    expect(endpointInput(unmatched, { credential_id: null })).toEqual({
      address: "ilo-n1.example.com",
      credential_id: null,
      poller_id: null,
      insecure: false,
    });
  });
});

describe("the rules to save", () => {
  const rules = [
    { field: "serial", rule: "fill", default: "fill" },
    { field: "assetname", rule: "off", default: "owned" },
  ] as const;

  test("are none while the draft changes nothing", () => {
    expect(rulesToSave([...rules], {})).toBeUndefined();
    expect(rulesToSave([...rules], { serial: "fill" })).toBeUndefined();
  });

  test("name every property, the changed ones as drafted", () => {
    expect(rulesToSave([...rules], { assetname: "owned" })).toEqual({
      serial: "fill",
      assetname: "owned",
    });
  });
});

describe("an action on several BMC", () => {
  test("goes on past a refusal, and lists the refusals", async () => {
    const seen: number[] = [];
    const failures = await eachOf([1, 2, 3], async (n) => {
      seen.push(n);
      if (n === 2) throw new Error("you are not responsible for the node");
    });
    expect(seen).toEqual([1, 2, 3]);
    expect(failures).toEqual([{ item: 2, message: "you are not responsible for the node" }]);
  });
});

describe("the search of the BMC page", () => {
  test("keeps the record opened over it and drops an unknown tab", () => {
    const search = parseBmcSearch({ section: "rules", sel: 12, peek: "node:a1b2" });
    expect(search.section).toBe("rules");
    expect(search.sel).toBe("12");
    expect(search.peek).toBe("node:a1b2");
    expect(parseBmcSearch({ section: "other" }).section).toBeUndefined();
  });
});

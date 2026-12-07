import { describe, expect, it } from "vitest";
import type { ActionRow } from "@/features/actions/action-row";
import { TRY_POLL_MS, TRY_TIMEOUT_MS, tryPhase, tryRefetchInterval, tryVerdict } from "./try-rule";

function row(status: string, ret = ""): ActionRow {
  return {
    id: "12",
    status,
    command: "compliance try --class sysctl --rule e30= --action check",
    action_type: "feed",
    connect_to: "",
    date_queued: "",
    date_dequeued: "",
    ret,
    stdout: "",
    stderr: "",
    node_id: "",
    svc_id: "",
    "nodes.nodename": "",
    "services.svcname": "",
  };
}

describe("tryPhase", () => {
  it("reads the statuses of the action queue", () => {
    expect(tryPhase("W")).toBe("queued");
    expect(tryPhase("N")).toBe("queued");
    expect(tryPhase("S")).toBe("queued");
    expect(tryPhase("R")).toBe("running");
    expect(tryPhase("T")).toBe("done");
    expect(tryPhase("C")).toBe("cancelled");
  });
});

describe("tryVerdict", () => {
  it("reads the exit code of the object", () => {
    expect(tryVerdict("0")).toBe("ok");
    expect(tryVerdict("1")).toBe("nok");
    expect(tryVerdict("2")).toBe("na");
    expect(tryVerdict("127")).toBe("nok");
  });
});

describe("tryRefetchInterval", () => {
  const queuedAt = 1_000_000;
  it("polls until the node answers", () => {
    expect(tryRefetchInterval(undefined, queuedAt, queuedAt)).toBe(TRY_POLL_MS);
    expect(tryRefetchInterval(null, queuedAt, queuedAt + 1000)).toBe(TRY_POLL_MS);
    expect(tryRefetchInterval(row("W"), queuedAt, queuedAt + 1000)).toBe(TRY_POLL_MS);
    expect(tryRefetchInterval(row("R"), queuedAt, queuedAt + 1000)).toBe(TRY_POLL_MS);
  });
  it("stops once done or cancelled", () => {
    expect(tryRefetchInterval(row("T", "1"), queuedAt, queuedAt + 1000)).toBe(false);
    expect(tryRefetchInterval(row("C"), queuedAt, queuedAt + 1000)).toBe(false);
  });
  it("gives up past the timeout", () => {
    expect(tryRefetchInterval(row("W"), queuedAt, queuedAt + TRY_TIMEOUT_MS)).toBe(false);
  });
});

describe("isOM3", () => {
  it("tells an om3 agent by its major version", async () => {
    const { isOM3 } = await import("./try-rule");
    expect(isOM3("3.0.0-rc71")).toBe(true);
    expect(isOM3("v3.1.2")).toBe(true);
    expect(isOM3("2.1-1919")).toBe(false);
    expect(isOM3("")).toBe(false);
    expect(isOM3(null)).toBe(false);
  });
});

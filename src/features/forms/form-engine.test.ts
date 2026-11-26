import { describe, expect, it } from "vitest";
import {
  CANDIDATES_LIMIT,
  candidatesQuery,
  groupData,
  legacyFilter,
  parseDefinition,
  visibleInputs,
  type FormDefinition,
  type GroupState,
} from "./form-engine";

describe("legacyFilter", () => {
  it("translates the expressions of the historical filters", () => {
    expect(legacyFilter("mon_vmname !empty")).toEqual(["mon_vmname:!empty"]);
    expect(legacyFilter("mon_encap_frozen_at empty")).toEqual(["mon_encap_frozen_at:empty"]);
    expect(legacyFilter("mon_containerstatus up")).toEqual(["mon_containerstatus:eq:up"]);
    expect(legacyFilter("app my_app")).toEqual(["app:eq:my_app"]);
    expect(legacyFilter("os_name (Linux,SunOS)")).toEqual(["os_name:in:Linux,SunOS"]);
    expect(legacyFilter("cpu_threads >4")).toEqual(["cpu_threads:gt:4"]);
    expect(legacyFilter("updated <-1d")).toEqual(["updated:lt:-1d"]);
    expect(legacyFilter("nodename =n1")).toEqual(["nodename:eq:n1"]);
    expect(legacyFilter("nodename !n1")).toEqual(["nodename:!eq:n1"]);
    expect(legacyFilter("nodes.nodename n1")).toEqual(["nodes.nodename:eq:n1"]);
  });

  it("makes anchored regular expressions of the LIKE patterns", () => {
    expect(legacyFilter("svcname %web%")).toEqual(["svcname:~^.*web.*$"]);
    expect(legacyFilter("svcname a_b.%")).toEqual(["svcname:~^a.b\\..*$"]);
  });

  it("combines the chunks", () => {
    expect(legacyFilter("svcname !%test%&!empty")).toEqual([
      "svcname:!~^.*test.*$",
      "svcname:!empty",
    ]);
    expect(legacyFilter("os_name Linux|SunOS%")).toEqual(["os_name:~^(Linux|SunOS.*)$"]);
    expect(legacyFilter("os_name |Linux")).toEqual(["os_name:eq:Linux"]);
  });

  it("filters nothing where the historical collector filtered nothing", () => {
    expect(legacyFilter("svcname %")).toEqual([]);
    expect(legacyFilter("svcname ")).toEqual([]);
    expect(legacyFilter("svcname a&b|c")).toEqual([]);
  });

  it("refuses what it cannot translate", () => {
    expect(() => legacyFilter("os_name Linux|!SunOS")).toThrow(/unsupported/);
    expect(() => legacyFilter(" up")).toThrow(/no property/);
  });
});

describe("candidatesQuery", () => {
  it("sends the filters as oc3 filters, with a limit", () => {
    expect(
      candidatesQuery({
        props: "svc_id,node_id",
        filters: ["mon_vmname !empty", "mon_containerstatus up"],
      }),
    ).toEqual({
      props: "svc_id,node_id",
      filter: ["mon_vmname:!empty", "mon_containerstatus:eq:up"],
      limit: String(CANDIDATES_LIMIT),
    });
  });

  it("keeps the limit of the Args", () => {
    expect(candidatesQuery({ props: "nodename", limit: "0" })).toEqual({
      props: "nodename",
      limit: "0",
    });
  });
});

describe("groupData of an optional number left empty", () => {
  function fileForm(dest: string): FormDefinition {
    const def = parseDefinition({
      Inputs: [
        { Id: "path", Type: "string", Mandatory: true },
        { Id: "mode", Type: "integer" },
        { Id: "uid", Type: "string or integer" },
        { Id: "size", Type: "size" },
        { Id: "index", Type: "integer", Mandatory: true },
        { Id: "fmt", Type: "text" },
      ],
      Outputs: [{ Dest: dest, Format: "dict" }],
    });
    if (def === null) throw new Error("no definition");
    return def;
  }
  function data(def: FormDefinition, values: Record<string, unknown>) {
    const group: GroupState = { values, optionData: {} };
    return groupData(def, group, visibleInputs(def, group));
  }
  const empty = { path: "/etc/motd", mode: "", uid: "", size: "", index: "", fmt: "" };

  it("leaves it out of the rule of a compliance variable, a class leaving that property alone", () => {
    expect(data(fileForm("compliance variable"), empty)).toEqual({
      path: "/etc/motd",
      index: 0,
      fmt: "",
    });
  });

  it("keeps a 0 typed, and a number given", () => {
    expect(
      data(fileForm("compliance variable"), { ...empty, mode: "0", uid: "root", size: "1k" }),
    ).toEqual({ path: "/etc/motd", mode: 0, uid: "root", size: 1024, index: 0, fmt: "" });
    expect(data(fileForm("compliance variable"), { ...empty, mode: 640, uid: 0 })).toMatchObject({
      mode: 640,
      uid: 0,
    });
  });

  it("is 0 for the other destinations, as convert_size() made it", () => {
    expect(data(fileForm("script"), empty)).toEqual({
      path: "/etc/motd",
      mode: 0,
      uid: 0,
      size: 0,
      index: 0,
      fmt: "",
    });
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import "@/i18n";
import { DetailContent, type DetailGroup } from "./DetailPanel";

interface Row {
  assetname: string;
  loc_rack: string;
}

const GROUPS: DetailGroup<Row>[] = [
  {
    key: "hardware",
    family: "node",
    fields: [
      { prop: "assetname", format: (row) => row.assetname, editable: true },
      { prop: "loc_rack", format: (row) => row.loc_rack, editable: true },
    ],
  },
];

describe("the attributes locked on a row", () => {
  test("carry a lock with its reason in place of the pencil", () => {
    render(
      <DetailContent
        groups={GROUPS}
        row={{ assetname: "SRV-0042", loc_rack: "R12" }}
        labelPrefix="nodes.fields"
        groupPrefix="nodes.detail.groups"
        isPending={false}
        errorMessage={null}
        onSave={async () => {}}
        lockedFields={{ assetname: "Set by the BMC ilo-n1" }}
      />,
    );
    expect(screen.getByRole("img", { name: "Set by the BMC ilo-n1" })).toBeInTheDocument();
    const pencils = screen.getAllByRole("button");
    expect(pencils).toHaveLength(1);
    expect(pencils[0]?.getAttribute("title")).toMatch(/rack/i);
  });

  test("are not locked for a reader", () => {
    render(
      <DetailContent
        groups={GROUPS}
        row={{ assetname: "SRV-0042", loc_rack: "R12" }}
        labelPrefix="nodes.fields"
        groupPrefix="nodes.detail.groups"
        isPending={false}
        errorMessage={null}
        lockedFields={{ assetname: "Set by the BMC ilo-n1" }}
      />,
    );
    expect(screen.queryByRole("img", { name: "Set by the BMC ilo-n1" })).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

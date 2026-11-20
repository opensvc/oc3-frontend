import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import i18n from "@/i18n";
import { NodeBmcSection } from "./NodeBmcSection";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const PENDING = {
  endpoint: {
    id: 3,
    address: "ilo-n1.example.com",
    node_id: "a1b2",
    nodename: "n1",
    credential_id: 4,
    credential_name: "ilo",
    poller_id: 2,
    poller_name: "paris",
    insecure: true,
    state: "pending",
    last_error: "",
    last_collect: "2026-11-19T10:00:00Z",
    approved: false,
    created_by: "admin@example.com",
    created: "2026-11-19T09:00:00Z",
    updated: "2026-11-19T10:00:00Z",
  },
  changes: [{ field: "assetname", from: "", to: "SRV-0042" }],
};

describe("the BMC section of a node", () => {
  let posted: { path: string; body: unknown }[];

  function stubApi({
    enabled,
    bmcs,
    privileges,
  }: {
    enabled: boolean;
    bmcs: unknown[];
    privileges: string[];
  }) {
    posted = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) => {
        const request = input instanceof Request ? input : new Request(String(input));
        const path = decodeURIComponent(new URL(request.url).pathname.replace(/^\/api/, ""));
        if (request.method === "POST") {
          const text = await request.text();
          posted.push({ path, body: text === "" ? undefined : JSON.parse(text) });
          if (path.endsWith("/apply")) return json({ ...PENDING, changes: [] });
          return json(PENDING.endpoint, 201);
        }
        switch (path) {
          case "/bmc/status":
            return json({ enabled, interval_s: 3600, pollers: 1 });
          case "/nodes/a1b2/bmc":
            return enabled ? json({ data: bmcs }) : json({ text: "disabled" }, 404);
          case "/users/self/groups":
            return json({ data: privileges.map((role) => ({ role, privilege: "T" })) });
        }
        return json({ text: "not found" }, 404);
      }),
    );
  }

  beforeEach(() => {
    void i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderSection(editable: boolean) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={queryClient}>
        <NodeBmcSection nodeId="a1b2" editable={editable} />
      </QueryClientProvider>,
    );
  }

  test("shows nothing while the integration is off", async () => {
    stubApi({ enabled: false, bmcs: [], privileges: ["Manager"] });
    const { container } = renderSection(true);
    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    // Give the status the time to come back: the section stays empty.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container).toBeEmptyDOMElement();
  });

  test("links the web interface and applies the pending changes", async () => {
    stubApi({ enabled: true, bmcs: [PENDING], privileges: ["NodeManager"] });
    renderSection(true);
    const link = await screen.findByRole("link", { name: "ilo-n1.example.com" });
    expect(link).toHaveAttribute("href", "https://ilo-n1.example.com");
    expect(screen.getByText("pending")).toBeInTheDocument();
    expect(screen.getByText("SRV-0042")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(posted).toEqual([{ path: "/bmc/endpoints/3/apply", body: undefined }]);
    });
  });

  test("offers no action to a user who may not change the node", async () => {
    stubApi({ enabled: true, bmcs: [PENDING], privileges: [] });
    renderSection(false);
    await screen.findByRole("link", { name: "ilo-n1.example.com" });
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  test("associates a BMC by its address, without the Manager's lists", async () => {
    stubApi({ enabled: true, bmcs: [], privileges: ["NodeManager"] });
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: "Associate a BMC" }));
    // The credentials and pollers are listed to a Manager only.
    expect(screen.queryByRole("combobox", { name: /Credentials/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Address"), {
      target: { value: " ilo-n1.example.com " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Declare" }));
    await waitFor(() => {
      expect(posted).toEqual([
        { path: "/bmc/endpoints", body: { address: "ilo-n1.example.com", node_id: "a1b2" } },
      ]);
    });
  });
});

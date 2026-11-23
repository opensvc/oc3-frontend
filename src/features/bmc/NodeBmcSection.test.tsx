import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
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
    health: "",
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
          case "/bmc/events":
            return json({
              data: [
                {
                  id: 9,
                  created: "2026-11-14T05:58:31Z",
                  severity: "Critical",
                  log: "sel",
                  sensor: "Power Supply",
                  message: "The power input for power supply 2 is lost.",
                  repaired: false,
                },
              ],
            });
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
    // the section links the list of the events: a router around it
    const rootRoute = createRootRoute({
      component: () => <NodeBmcSection nodeId="a1b2" editable={editable} />,
    });
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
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

  test("shows the degraded components first, all of them on demand", async () => {
    const degraded = {
      ...PENDING,
      endpoint: {
        ...PENDING.endpoint,
        state: "ok",
        health: "Critical",
        last_health: "2026-11-20T14:00:00Z",
      },
      changes: [],
      health: {
        rollup: "Critical",
        components: [
          {
            kind: "power_supply",
            name: "PSU 1",
            path: "/p#0",
            health: "Critical",
            state: "Enabled",
          },
          { kind: "fan", name: "Fan 1", path: "/t#0", health: "OK", state: "Enabled" },
        ],
      },
    };
    stubApi({ enabled: true, bmcs: [degraded], privileges: [] });
    renderSection(false);
    // in the degraded table, visible, and in the folded full list
    const psu = await screen.findAllByText("PSU 1");
    expect(psu).toHaveLength(2);
    expect(psu[0]).toBeVisible();
    expect(screen.getAllByText("power supply")[0]).toBeVisible();
    // the OK fan is in the full list only, folded
    expect(screen.getByText("All the components (2)")).toBeInTheDocument();
    expect(screen.getByText("Fan 1")).not.toBeVisible();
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

  test("lists the latest events of the node, and links all of them", async () => {
    stubApi({ enabled: true, bmcs: [PENDING], privileges: ["NodeManager"] });
    renderSection(true);
    expect(
      await screen.findByText("The power input for power supply 2 is lost."),
    ).toBeInTheDocument();
    expect(screen.getByText("Critical")).toBeInTheDocument();
    const all = screen.getByRole("link", { name: "All the events" });
    expect(all.getAttribute("href")).toContain("section=events");
    expect(decodeURIComponent(all.getAttribute("href") ?? "")).toContain("f.node_id=eq:a1b2");
    const query = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)))
      .find((url) => url.includes("/bmc/events"));
    expect(decodeURIComponent(query ?? "")).toContain("filter=node_id:eq:a1b2");
  });
});

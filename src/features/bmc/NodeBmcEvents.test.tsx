import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import i18n from "@/i18n";
import { NodeBmcEvents } from "./NodeBmcEvents";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const EVENTS = [
  {
    id: 9,
    created: "2026-11-14T05:58:31Z",
    severity: "Critical",
    address: "idrac-n1",
    endpoint_id: 3,
    log: "sel",
    entry_id: "2",
    sensor: "Power Supply",
    message_id: "PSU0003",
    message: "The power input for power supply 2 is lost.",
    repaired: false,
  },
  {
    id: 8,
    created: "2026-11-03T22:41:17Z",
    severity: "Warning",
    address: "idrac-n1",
    endpoint_id: 3,
    log: "sel",
    entry_id: "1",
    sensor: "Memory",
    message_id: "MEM0702",
    message: "Correctable memory error rate exceeded for DIMM_B3.",
    repaired: true,
  },
];

function renderTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute({
    component: () => <NodeBmcEvents nodeId="a1b2" locale="en" />,
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe("the BMC tab of the logs of a node", () => {
  beforeEach(() => {
    void i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stub(enabled: boolean) {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const request = input instanceof Request ? input : new Request(String(input));
        const path = new URL(request.url).pathname.replace(/^\/api/, "");
        if (path === "/bmc/status") return Promise.resolve(json({ enabled, interval_s: 3600 }));
        if (path === "/bmc/events") return Promise.resolve(json({ data: EVENTS }));
        return Promise.resolve(json({ text: "not found" }, 404));
      }),
    );
  }

  test("lists the events of the node, searched, and links all of them", async () => {
    stub(true);
    renderTab();
    expect(
      await screen.findByText("The power input for power supply 2 is lost."),
    ).toBeInTheDocument();
    expect(screen.getByText("(repaired)")).toBeInTheDocument();
    expect(screen.getByText("2 events")).toBeInTheDocument();
    const query = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)))
      .find((url) => url.includes("/bmc/events"));
    expect(decodeURIComponent(query ?? "")).toContain("filter=node_id:eq:a1b2");
    const all = screen.getByRole("link", { name: "All the events" });
    expect(decodeURIComponent(all.getAttribute("href") ?? "")).toContain("section=events");
    expect(decodeURIComponent(all.getAttribute("href") ?? "")).toContain("f.node_id=eq:a1b2");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "dimm" } });
    expect(screen.getByText("1 of 2 event")).toBeInTheDocument();
    expect(screen.queryByText("The power input for power supply 2 is lost.")).toBeNull();
  });

  test("tells the integration is off", async () => {
    stub(false);
    renderTab();
    expect(await screen.findByText(i18n.t("bmc.disabled"))).toBeInTheDocument();
  });
});

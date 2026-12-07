import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@/i18n";
import { PanelExpandUrl } from "@/app/layout/PanelExpandUrl";
import { parseListSearch } from "@/lib/list-search";
import { SlideOver } from "./SlideOver";
import { setPanelsExpanded } from "./slide-over-expand";

function Panel({ open = true, reopenable = false }: { open?: boolean; reopenable?: boolean }) {
  return (
    <SlideOver
      open={open}
      title="Record"
      onClose={() => {}}
      closeLabel="Close"
      resizeLabel="Resize"
      reopenable={reopenable}
    >
      content
    </SlideOver>
  );
}

const expandButton = () => document.querySelector<HTMLButtonElement>("[data-panel-expand]");
const handle = () => screen.queryByRole("separator");

describe("a panel spread over the window", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      setPanelsExpanded(false);
    });
    vi.useRealTimers();
  });

  test("its button spreads it, its handle gone, and gives it its side back", () => {
    render(<Panel />);
    const button = expandButton();
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(handle()).not.toBeNull();
    const body = screen.getByRole("dialog").firstElementChild;
    expect(body?.className).toContain("max-w-xl");

    fireEvent.click(button as HTMLButtonElement);
    expect(expandButton()).toHaveAttribute("aria-pressed", "true");
    expect(handle()).toBeNull();
    expect(body?.className).toContain("max-w-none");
    expect(body?.className).not.toContain("max-w-xl");

    fireEvent.click(expandButton() as HTMLButtonElement);
    expect(expandButton()).toHaveAttribute("aria-pressed", "false");
    expect(handle()).not.toBeNull();
  });

  test("the f key does the same, but not while typing in a field", () => {
    render(
      <>
        <Panel />
        <input aria-label="field" />
      </>,
    );
    fireEvent.keyDown(document.body, { key: "f" });
    expect(expandButton()).toHaveAttribute("aria-pressed", "true");
    expect(expandButton()).toHaveAttribute("aria-keyshortcuts", "f");
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "f" });
    expect(expandButton()).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
    expect(expandButton()).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document.body, { key: "f" });
    expect(expandButton()).toHaveAttribute("aria-pressed", "false");
  });

  test("with no panel open, the f key does nothing", () => {
    render(<Panel open={false} />);
    fireEvent.keyDown(document.body, { key: "f" });
    expect(expandButton()).toHaveAttribute("aria-pressed", "false");
  });

  test("two panels open are spread together, once, by one key press", () => {
    render(
      <>
        <Panel />
        <Panel />
      </>,
    );
    fireEvent.keyDown(document.body, { key: "f" });
    for (const button of document.querySelectorAll("[data-panel-expand]"))
      expect(button).toHaveAttribute("aria-pressed", "true");
  });

  test("a record panel alone offers itself in a new tab, spread", () => {
    const { rerender } = render(<Panel />);
    expect(document.querySelector("[data-panel-new-tab]")).toBeNull();
    rerender(<Panel reopenable />);
    const link = document.querySelector<HTMLAnchorElement>("[data-panel-new-tab]");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link?.getAttribute("href")).toContain("full=1");
  });

  test("the next panel is spread too; the last one closed, none is any more", () => {
    const { rerender } = render(<Panel />);
    fireEvent.click(expandButton() as HTMLButtonElement);
    // Another record takes its place: closed, then opened right after.
    rerender(<Panel open={false} />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender(<Panel />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(expandButton()).toHaveAttribute("aria-pressed", "true");

    // Closed for good.
    rerender(<Panel open={false} />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    rerender(<Panel />);
    expect(expandButton()).toHaveAttribute("aria-pressed", "false");
  });
});

describe("the address of a panel spread", () => {
  afterEach(() => {
    act(() => {
      setPanelsExpanded(false);
    });
  });

  function renderAt(path: string) {
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <PanelExpandUrl />
          <Outlet />
        </>
      ),
    });
    const list = createRoute({
      getParentRoute: () => rootRoute,
      path: "/nodes",
      validateSearch: parseListSearch,
      component: () => <Panel reopenable />,
    });
    // A view whose address keeps no `full`.
    const plain = createRoute({
      getParentRoute: () => rootRoute,
      path: "/plain",
      validateSearch: (): Record<string, never> => ({}),
      component: () => <Panel />,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([list, plain]),
      history: createMemoryHistory({ initialEntries: [path] }),
    });
    render(<RouterProvider router={router} />);
    return router;
  }

  test("says it, with the rest of the address kept, and no longer once given up", async () => {
    const router = renderAt("/nodes?sel=n1&tab=disks");
    await waitFor(() => {
      expect(expandButton()).not.toBeNull();
    });
    fireEvent.click(expandButton() as HTMLButtonElement);
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ sel: "n1", tab: "disks", full: 1 });
    });
    fireEvent.click(expandButton() as HTMLButtonElement);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ sel: "n1", tab: "disks" });
    });
  });

  test("a link that drops it while the panel is spread gets it back", async () => {
    const router = renderAt("/nodes?sel=n1");
    await waitFor(() => {
      expect(expandButton()).not.toBeNull();
    });
    fireEvent.click(expandButton() as HTMLButtonElement);
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ full: 1 });
    });
    await act(async () => {
      await router.navigate({ to: "/nodes", search: { sel: "n2" } });
    });
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ sel: "n2", full: 1 });
    });
  });

  test("a view keeping no such key still spreads its panel, without navigating on and on", async () => {
    const router = renderAt("/plain");
    await waitFor(() => {
      expect(expandButton()).not.toBeNull();
    });
    const navigations = vi.fn();
    router.subscribe("onResolved", navigations);
    fireEvent.click(expandButton() as HTMLButtonElement);
    await waitFor(() => {
      expect(expandButton()).toHaveAttribute("aria-pressed", "true");
    });
    // The address settles, saying it, though the view reads no such key.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const settled = navigations.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(navigations.mock.calls.length).toBe(settled);
    expect(settled).toBeLessThanOrEqual(2);
    expect(router.state.location.href).toBe("/plain?full=1");
  });
});

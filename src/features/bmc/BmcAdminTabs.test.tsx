import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import i18n from "@/i18n";
import { CredentialsTab } from "./BmcAdminTabs";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const CREDENTIAL = {
  id: 4,
  name: "ilo-prod",
  username: "readonly",
  has_password: true,
  updated_by: "admin@example.com",
  updated: "2026-11-20T10:00:00Z",
};

describe("the credentials profiles", () => {
  let posted: { path: string; body: unknown }[];

  beforeEach(() => {
    void i18n.changeLanguage("en");
    posted = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) => {
        const request = input instanceof Request ? input : new Request(String(input));
        const path = decodeURIComponent(new URL(request.url).pathname.replace(/^\/api/, ""));
        if (request.method === "POST") {
          posted.push({ path, body: JSON.parse(await request.text()) });
          return json(CREDENTIAL);
        }
        if (path === "/bmc/credentials") return json({ data: [CREDENTIAL] });
        return json({ text: "not found" }, 404);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("open in a panel from their row, edited and deleted there", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <CredentialsTab />
      </QueryClientProvider>,
    );
    const cell = await screen.findByText("readonly");
    // the table holds no action
    expect(within(screen.getByRole("table")).queryAllByRole("button")).toHaveLength(0);
    fireEvent.click(cell);
    const panel = await screen.findByRole("dialog", { name: "Credentials ilo-prod" });
    expect(within(panel).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(within(panel).queryByLabelText("User name")).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Edit" }));
    const user = within(panel).getByLabelText("User name");
    expect(user).toHaveValue("readonly");
    fireEvent.change(user, { target: { value: "monitor" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(posted).toEqual([
        { path: "/bmc/credentials/4", body: { name: "ilo-prod", username: "monitor" } },
      ]);
    });
    // saved, the panel shows the profile again
    await waitFor(() => {
      expect(within(panel).queryByLabelText("User name")).toBeNull();
    });
    expect(within(panel).getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });
});

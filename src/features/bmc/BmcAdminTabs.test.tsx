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

  test("are edited in a panel, not in the table", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <CredentialsTab />
      </QueryClientProvider>,
    );
    await screen.findByText("readonly");
    // no form until edited
    expect(screen.queryByLabelText("User name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const panel = await screen.findByRole("dialog", { name: "Credentials ilo-prod" });
    // the table keeps its row as it was
    expect(screen.getByRole("table")).toHaveTextContent("ilo-prod");
    const user = within(panel).getByLabelText("User name");
    expect(user).toHaveValue("readonly");
    fireEvent.change(user, { target: { value: "monitor" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(posted).toEqual([
        { path: "/bmc/credentials/4", body: { name: "ilo-prod", username: "monitor" } },
      ]);
    });
    // the panel closes: its form goes
    await waitFor(() => {
      expect(screen.queryByLabelText("User name")).toBeNull();
    });
  });
});

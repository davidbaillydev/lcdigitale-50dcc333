import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Keep route loaders deterministic: this suite checks routing, not remote data.
vi.mock("@/lib/restaurants.functions", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/restaurants.functions")>(),
  listRestaurants: vi.fn(async () => []),
  getRestaurant: vi.fn(async () => null),
}));
vi.mock("@/lib/directory-country.functions", () => ({
  getDirectoryCountry: vi.fn(async () => "FR"),
}));

async function renderAt(path: string) {
  const queryClient = new QueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  // RootShell owns <html>/<head>/<body>, so mount at the document, not a div.
  render(<RouterProvider router={router} />, { container: document });
  return router;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Assert resolved route state rather than page copy or document markup.
describe("App routing", () => {
  it("renders the index route", async () => {
    const router = await renderAt("/");

    await waitFor(() => expect(router.state.status).toBe("idle"));
    expect(router.state.matches.at(-1)).toMatchObject({ routeId: "/", status: "success" });
  });

  it("renders the not-found route", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const router = await renderAt("/this-route-does-not-exist");

    await waitFor(() => expect(router.state.status).toBe("idle"));
    // A one-segment path matches /$slug; the missing restaurant must be a 404,
    // not an RPC/runtime error or a successful empty page.
    expect(router.state.matches.find((match) => match.routeId === "/$slug")).toMatchObject({ status: "notFound" });
  });
});

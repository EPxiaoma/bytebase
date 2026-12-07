import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/app/AuthGate", () => ({
  AuthGate: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/app/router/NavigationScrollRestoration", () => ({
  NavigationScrollRestoration: ({ children }: { children: ReactNode }) =>
    children,
}));
vi.mock("@/app/router", () => ({
  buildReactRoute: vi.fn(),
  runBeforeEachGuards: () => false,
}));
vi.mock("@/app/router/routes", () => ({ routes: [] }));
vi.mock("@/app/analytics/RouteBehaviorRecorder", () => ({
  RouteBehaviorRecorder: () => null,
}));
vi.mock("@/app/SessionExpiredSurfaceGate", () => ({
  SessionExpiredSurfaceGate: () => <div data-testid="critical-session-gate" />,
}));
vi.mock("@/components/ui/toaster", () => ({ Toaster: () => null }));
vi.mock("@/components/Watermark", () => ({ Watermark: () => null }));

import { RootLayout } from "./RootLayout";

describe("RootLayout", () => {
  let container: HTMLDivElement;
  let root: Root;
  let router: ReturnType<typeof createMemoryRouter>;

  afterEach(() => {
    act(() => root?.unmount());
    router?.dispose();
    container?.remove();
  });

  test("renders routed content and session gate without mounting AgentWindow", async () => {
    router = createMemoryRouter(
      [
        {
          element: <RootLayout />,
          children: [
            { path: "/projects/internal/instances", element: <div>Instances</div> },
            { path: "/projects/internal/databases", element: <div>Databases</div> },
          ],
        },
      ],
      { initialEntries: ["/projects/internal/instances"] }
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<RouterProvider router={router} />));

    expect(container.textContent).toContain("Instances");
    expect(
      container.querySelector("[data-testid='critical-session-gate']")
    ).not.toBeNull();

    await act(async () => {
      await router.navigate("/projects/internal/databases");
    });
    expect(container.textContent).toContain("Databases");
  });
});

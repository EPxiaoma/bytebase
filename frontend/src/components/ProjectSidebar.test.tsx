import type { ReactElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { PROJECT_V1_ROUTE_PLAN_DETAIL } from "@/app/router/handles";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  currentRoute: {
    name: "workspace.project.instances",
    fullPath: "/projects/internal/instances",
    params: {
      projectId: "internal",
    } as Record<string, string>,
    query: {},
  },
  defaultProject: "projects/default",
  getOrFetchProjectByName: vi.fn(),
  record: vi.fn(),
  push: vi.fn(),
  resolve: vi.fn(
    (target: string | { name?: string; params?: Record<string, string> }) => {
      const name = typeof target === "string" ? target : target.name;
      return {
        href: `/${name ?? ""}`,
        fullPath: `/${name ?? ""}`,
      };
    }
  ),
}));

const t = vi.hoisted(
  () => (key: string, options?: { count?: number }) =>
    ({
      "common.database": "Database",
      "common.databases": "Databases",
      "common.sync-approval": "Sync Approvals",
      "common.instances": "Instances",
      "common.members": options?.count === 2 ? "Members" : "Member",
      "database.sync-schema.title": "Sync Schema",
    })[key] ?? key
);

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({ t }),
}));

vi.mock("@/hooks/useRecentVisit", () => ({
  useRecentVisit: () => ({ record: mocks.record }),
}));

vi.mock("@/app/router", () => ({
  router: {
    push: mocks.push,
    resolve: mocks.resolve,
  },
  useCurrentRoute: () => mocks.currentRoute,
}));

vi.mock("@/stores/app", () => {
  const useAppStore = (
    selector: (state: {
      getOrFetchProjectByName: typeof mocks.getOrFetchProjectByName;
      serverInfo: { defaultProject: string };
    }) => unknown
  ) =>
    selector({
      getOrFetchProjectByName: mocks.getOrFetchProjectByName,
      serverInfo: {
        defaultProject: mocks.defaultProject,
      },
    });
  useAppStore.getState = () => ({
    getOrFetchProjectByName: mocks.getOrFetchProjectByName,
  });
  return { useAppStore };
});

import { ProjectSidebar } from "./ProjectSidebar";

const renderIntoContainer = (element: ReactElement) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  return {
    container,
    render: () => {
      act(() => {
        root.render(element);
      });
    },
    unmount: () =>
      act(() => {
        root.unmount();
        container.remove();
      }),
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.currentRoute.name = "workspace.project.instances";
  mocks.currentRoute.params = { projectId: "internal" };
  mocks.defaultProject = "projects/default";
});

describe("ProjectSidebar", () => {
  test("renders only the 5 streamlined internal navigation entries", () => {
    const view = renderIntoContainer(<ProjectSidebar />);
    view.render();

    const text = view.container.textContent ?? "";
    expect(text).toContain("Instances");
    expect(text).toContain("Databases");
    expect(text).toContain("Sync Schema");
    expect(text).toContain("Sync Approvals");
    expect(text).toContain("Members");

    expect(text).not.toContain("CI/CD");
    expect(text).not.toContain("Webhooks");
    expect(text).not.toContain("Settings");
    expect(text).not.toContain("Audit Logs");

    view.unmount();
  });

  test("highlights Issues entry when viewing a plan or issue detail", () => {
    mocks.currentRoute.name = PROJECT_V1_ROUTE_PLAN_DETAIL;
    const view = renderIntoContainer(<ProjectSidebar />);
    view.render();

    const issuesLink = Array.from(view.container.querySelectorAll("a")).find(
      (a) => a.textContent?.includes("Sync Approvals")
    );
    expect(issuesLink?.className).toContain("router-link-active");

    view.unmount();
  });
});

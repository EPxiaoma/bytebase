import { create } from "@bufbuild/protobuf";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PROJECT_V1_ROUTE_INSTANCES } from "@/app/router/handles";
import { ProjectSchema } from "@/types/proto-es/v1/project_service_pb";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  fetchProjectList: vi.fn(),
  createProject: vi.fn(),
  projectsByName: {} as Record<string, ReturnType<typeof create<typeof ProjectSchema>>>,
  defaultProject: "projects/default",
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/app/router", () => ({
  router: {
    replace: mocks.replace,
  },
}));

vi.mock("@/stores/app", () => ({
  useAppStore: {
    getState: () => ({
      serverInfo: { defaultProject: mocks.defaultProject },
      projectsByName: mocks.projectsByName,
      fetchProjectList: mocks.fetchProjectList,
      createProject: mocks.createProject,
    }),
  },
}));

import { LandingPage } from "./LandingPage";

describe("LandingPage", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.fetchProjectList.mockReset().mockResolvedValue(undefined);
    mocks.createProject.mockReset();
    mocks.projectsByName = {};
    mocks.defaultProject = "projects/default";
  });

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
  });

  test("redirects immediately to existing non-default project instances page", async () => {
    mocks.projectsByName = {
      "projects/default": create(ProjectSchema, {
        name: "projects/default",
        title: "Default",
      }),
      "projects/internal": create(ProjectSchema, {
        name: "projects/internal",
        title: "数据库同步平台",
      }),
    };

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage />);
      await Promise.resolve();
    });

    expect(mocks.replace).toHaveBeenCalledWith({
      name: PROJECT_V1_ROUTE_INSTANCES,
      params: { projectId: "internal" },
    });
    expect(mocks.createProject).not.toHaveBeenCalled();
  });

  test("creates internal project when none exists and redirects to it", async () => {
    mocks.createProject.mockResolvedValue(
      create(ProjectSchema, {
        name: "projects/internal",
        title: "数据库同步平台",
      })
    );

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage />);
      await Promise.resolve();
    });

    expect(mocks.createProject).toHaveBeenCalledWith("数据库同步平台", "internal");
    expect(mocks.replace).toHaveBeenCalledWith({
      name: PROJECT_V1_ROUTE_INSTANCES,
      params: { projectId: "internal" },
    });
  });
});

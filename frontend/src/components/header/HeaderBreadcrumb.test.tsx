import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/hooks/useAppState", () => ({
  useWorkspace: () => ({ name: "workspaces/default", title: "内部数据库平台" }),
  useWorkspaceList: () => [],
  useProject: () => undefined,
  useRecentVisit: () => ({ record: vi.fn() }),
  useSubscription: () => ({ subscription: undefined }),
  useSwitchWorkspace: () => vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { HeaderBreadcrumb, MobileSidebarSwitchers } from "./HeaderBreadcrumb";

describe("HeaderBreadcrumb", () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
  });

  test("renders workspace title without project or workspace switchers", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root.render(<HeaderBreadcrumb />);
    });

    expect(container.textContent).toContain("内部数据库平台");
    expect(container.querySelector("button")).toBeNull();
  });

  test("does not render mobile switchers in single-project mode", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root.render(<MobileSidebarSwitchers />);
    });

    expect(container.innerHTML).toBe("");
  });
});

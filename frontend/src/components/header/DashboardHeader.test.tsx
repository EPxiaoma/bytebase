import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/BytebaseLogo", () => ({
  BytebaseLogo: () => <div data-testid="bytebase-logo" />,
}));

vi.mock("./HeaderBreadcrumb", () => ({
  HeaderBreadcrumb: () => <div data-testid="header-breadcrumb" />,
}));

vi.mock("./ProfileMenuTrigger", () => ({
  ProfileMenuTrigger: () => <div data-testid="profile-menu-trigger" />,
}));

import { DashboardHeader } from "./DashboardHeader";

describe("DashboardHeader", () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
  });

  test("renders streamlined header with logo, breadcrumb, and profile trigger only", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root.render(<DashboardHeader showLogo />);
    });

    expect(container.querySelector("[data-testid='bytebase-logo']")).not.toBeNull();
    expect(container.querySelector("[data-testid='header-breadcrumb']")).not.toBeNull();
    expect(container.querySelector("[data-testid='profile-menu-trigger']")).not.toBeNull();
    expect(container.textContent).not.toContain("sql-editor.self");
    expect(container.textContent).not.toContain("agent.self");
  });

  test("renders mobile sidebar toggle when enabled", () => {
    const onOpenMobileSidebar = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root.render(
        <DashboardHeader
          showLogo={false}
          showMobileSidebarToggle
          onOpenMobileSidebar={onOpenMobileSidebar}
        />
      );
    });

    const toggle = container.querySelector<HTMLButtonElement>(
      "button[aria-label='common.open-mobile-sidebar']"
    );
    expect(toggle).not.toBeNull();
    act(() => {
      toggle?.click();
    });
    expect(onOpenMobileSidebar).toHaveBeenCalledTimes(1);
  });
});

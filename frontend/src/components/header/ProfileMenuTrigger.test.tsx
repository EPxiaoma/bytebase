import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ACCOUNT_ROUTE } from "@/app/router";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  logout: vi.fn(),
  currentUser: {
    name: "users/lin",
    title: "lin",
    email: "lin@example.com",
  },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: vi.fn(),
  },
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "common.profile": "Profile",
        "common.logout": "登出",
      })[key] ?? key,
  }),
}));

vi.mock("@/app/router", () => ({
  ACCOUNT_ROUTE: "account",
  useNavigate: () => ({
    push: mocks.push,
  }),
}));

vi.mock("@/hooks/useAppState", () => ({
  useOptionalCurrentUser: () => mocks.currentUser,
  useWorkspace: () => ({ title: "内部数据库平台", logo: "" }),
}));

vi.mock("@/stores/app", () => ({
  useAppStore: {
    getState: () => ({
      logout: mocks.logout,
    }),
  },
}));

vi.mock("@/components/UserAvatar", () => ({
  UserAvatar: () => <span data-testid="user-avatar" />,
}));

vi.mock("@/components/ui/tooltip", () => ({
  BlockTooltip: ({
    content,
    children,
  }: {
    content: ReactElement;
    children: React.ReactNode;
  }) => (
    <div>
      {content}
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="profile-menu-content">{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  DropdownMenuSeparator: () => <hr />,
}));

import { ProfileMenuTrigger } from "./ProfileMenuTrigger";

describe("ProfileMenuTrigger", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("renders only user info and logout without license, guide, SQL editor, or version info", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(<ProfileMenuTrigger size="medium" link />);
    });

    const text = container.textContent ?? "";
    expect(text).toContain("lin");
    expect(text).toContain("lin@example.com");
    expect(text).toContain("登出");
    expect(text).not.toContain("License");
    expect(text).not.toContain("SQL");
    expect(text).not.toContain("Git hash");

    const buttons = Array.from(container.querySelectorAll("button"));
    act(() => {
      buttons[0]?.click();
    });
    expect(mocks.push).toHaveBeenCalledWith({ name: ACCOUNT_ROUTE });

    const logoutButton = buttons.find((b) => b.textContent?.includes("登出"));
    act(() => {
      logoutButton?.click();
    });
    expect(mocks.logout).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
      container.remove();
    });
  });
});

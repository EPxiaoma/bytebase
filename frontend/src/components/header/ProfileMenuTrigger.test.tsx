import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ACCOUNT_ROUTE } from "@/app/router";
import i18n, { i18nReady } from "@/lib/i18n";
import { ProfileMenuTrigger } from "./ProfileMenuTrigger";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  logout: vi.fn(),
  currentUser: {
    name: "users/profile-test",
    title: "测试用户",
    email: "profile-test@example.com",
  },
}));

vi.mock("@/app/router", () => ({
  ACCOUNT_ROUTE: "account",
  useNavigate: () => ({
    push: mocks.push,
  }),
}));

vi.mock("@/hooks/useAppState", () => ({
  useOptionalCurrentUser: () => mocks.currentUser,
  useWorkspace: () => ({ title: "测试工作空间", logo: "" }),
}));

vi.mock("@/stores/app", () => ({
  useAppStore: {
    getState: () => ({
      logout: mocks.logout,
    }),
  },
}));

function renderMenu() {
  render(
    <I18nextProvider i18n={i18n}>
      <ProfileMenuTrigger />
    </I18nextProvider>
  );
}

describe("ProfileMenuTrigger", () => {
  beforeEach(async () => {
    await i18nReady;
    vi.clearAllMocks();
    mocks.currentUser.title = "测试用户";
  });

  test("opens the account settings and signs out from the profile menu", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "测试用户" });
    fireEvent.click(trigger);

    const account = await screen.findByRole("menuitem", {
      name: /测试用户.*profile-test@example\.com/,
    });
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
    fireEvent.click(account);
    expect(mocks.push).toHaveBeenCalledWith({ name: ACCOUNT_ROUTE });

    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("menuitem", { name: "登出" }));
    expect(mocks.logout).toHaveBeenCalledTimes(1);
  });

  test.each(["", "   "])(
    "gives the profile button a Chinese accessible name with display name %j",
    (title) => {
      mocks.currentUser.title = title;
      renderMenu();

      expect(screen.getByRole("button")).toHaveAccessibleName("个人资料");
    }
  );
});

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ACCOUNT_ROUTE, useNavigate } from "@/app/router";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BlockTooltip } from "@/components/ui/tooltip";
import { useOptionalCurrentUser, useWorkspace } from "@/hooks/useAppState";
import { useAppStore } from "@/stores/app";

export interface ProfileMenuProps {
  size?: "small" | "medium";
  link?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ProfileMenuTrigger({
  size = "medium",
  link = true,
  onOpenChange,
}: ProfileMenuProps) {
  const { t } = useTranslation();
  const currentUser = useOptionalCurrentUser();
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const customLogo = workspace?.logo ?? "";
  const [open, setMenuOpen] = useState(false);
  const setOpen = (next: boolean) => {
    setMenuOpen(next);
    onOpenChange?.(next);
  };

  const wrapperClass = useMemo(() => {
    if (!customLogo) {
      return "flex items-center justify-center rounded-full bg-control-bg";
    }
    return size === "small"
      ? "flex items-center justify-center rounded-full bg-control-bg md:px-1 md:py-0.5"
      : "flex items-center justify-center rounded-full bg-control-bg md:px-2 md:py-1.5";
  }, [customLogo, size]);

  const logoClass = size === "small" ? "mr-2" : "mr-4";

  const handleProfileNavigate = () => {
    if (!link) return;
    setOpen(false);
    void navigate.push({ name: ACCOUNT_ROUTE });
  };

  return (
    <div className={wrapperClass}>
      {customLogo ? (
        <img
          src={customLogo}
          alt={workspace?.title ?? ""}
          className={`hidden h-6 w-auto max-w-28 object-contain md:block ${logoClass}`}
        />
      ) : null}

      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              appearance="secondary"
              aria-label={currentUser?.title || t("common.profile")}
              className="h-auto rounded-full p-0"
            />
          }
        >
          <UserAvatar
            size="sm"
            className="cursor-pointer"
            title={currentUser?.title || currentUser?.email || ""}
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-56">
          <BlockTooltip
            placement="left"
            title={
              currentUser
                ? `${currentUser.title} (${currentUser.email})`
                : undefined
            }
            content={
              <DropdownMenuItem
                className="w-full px-4 py-3"
                onClick={handleProfileNavigate}
              />
            }
          >
            <div className="min-w-0 flex-1 text-left">
              <p className="truncate text-sm font-medium text-main">
                {currentUser?.title}
              </p>
              <p className="truncate text-sm text-control">
                {currentUser?.email}
              </p>
            </div>
          </BlockTooltip>

          <DropdownMenuSeparator className="mx-0" />

          <DropdownMenuItem
            onClick={() => {
              setOpen(false);
              // logout() computes the signin redirect itself and
              // hard-redirects to clear state.
              void useAppStore.getState().logout();
            }}
          >
            {t("common.logout")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

import { LogOut } from "lucide-react";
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
              aria-label={currentUser?.title.trim() || t("common.profile")}
              className="h-auto rounded-full p-0"
            />
          }
        >
          <UserAvatar
            size={size === "small" ? "xs" : "sm"}
            className="cursor-pointer"
            title={currentUser?.title || currentUser?.email || ""}
            colorSeed={currentUser?.email}
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" sideOffset={6} className="w-56 p-1">
          <DropdownMenuItem
            className="flex flex-col items-start gap-y-1 rounded-xs px-3 py-2"
            title={
              currentUser
                ? `${currentUser.title} (${currentUser.email})`
                : undefined
            }
            onClick={handleProfileNavigate}
          >
            <p className="w-full truncate text-sm font-medium text-main">
              {currentUser?.title}
            </p>
            <p className="w-full truncate text-xs text-control-light">
              {currentUser?.email}
            </p>
          </DropdownMenuItem>

          <DropdownMenuSeparator className="my-1" />

          <DropdownMenuItem
            className="flex items-center gap-x-2 rounded-xs px-3 py-2 text-sm text-control"
            onClick={() => {
              setOpen(false);
              // logout() computes the signin redirect itself and
              // hard-redirects to clear state.
              void useAppStore.getState().logout();
            }}
          >
            <LogOut className="size-4 text-control-light" />
            <span>{t("common.logout")}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

import { Menu } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { WORKSPACE_ROUTE_LANDING } from "@/app/router";
import { BytebaseLogo } from "@/components/BytebaseLogo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HeaderBreadcrumb } from "./HeaderBreadcrumb";
import { ProfileMenuTrigger } from "./ProfileMenuTrigger";

export interface DashboardHeaderProps {
  showLogo: boolean;
  showMobileSidebarToggle?: boolean;
  mobileSidebarOpen?: boolean;
  onOpenMobileSidebar?: (trigger: HTMLButtonElement) => void;
}

function subscribeToViewport(onStoreChange: () => void) {
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
}

function getWindowWidth() {
  return window.innerWidth;
}

export function DashboardHeader({
  showLogo,
  showMobileSidebarToggle = false,
  mobileSidebarOpen = false,
  onOpenMobileSidebar,
}: DashboardHeaderProps) {
  const { t } = useTranslation();
  const windowWidth = useSyncExternalStore(
    subscribeToViewport,
    getWindowWidth,
    () => 1024
  );
  const isNarrowPhone = windowWidth < 384;

  return (
    <div className="my-1 flex h-10 items-center justify-between gap-x-1 px-3 sm:gap-x-3 sm:px-4">
      {showLogo ? (
        <BytebaseLogo
          className={cn(
            "h-10 sm:max-w-44",
            isNarrowPhone && !showMobileSidebarToggle ? "max-w-20" : "max-w-28"
          )}
          redirect={WORKSPACE_ROUTE_LANDING}
        />
      ) : null}

      {showMobileSidebarToggle ? (
        <Button
          type="button"
          appearance="secondary"
          size="xs"
          aria-label={t("common.open-mobile-sidebar")}
          aria-expanded={mobileSidebarOpen}
          aria-haspopup="dialog"
          title={t("common.open-mobile-sidebar")}
          className="text-control-light hover:text-main md:hidden"
          onClick={(event) => onOpenMobileSidebar?.(event.currentTarget)}
        >
          <Menu className="h-4 w-4" />
        </Button>
      ) : null}

      <div
        data-label="bb-header-breadcrumb-slot"
        className={cn(
          "min-w-0 flex-1",
          showMobileSidebarToggle ? "hidden md:flex" : "flex"
        )}
      >
        <HeaderBreadcrumb />
      </div>

      <div className="flex shrink-0 items-center justify-end gap-x-2">
        <ProfileMenuTrigger size="medium" link />
      </div>
    </div>
  );
}

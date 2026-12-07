import { useState } from "react";
import { createPortal } from "react-dom";
import { Outlet, useLocation, useMatches } from "react-router";
import {
  type DashboardShellTargets,
  SidebarVisibilityContext,
} from "@/app/dashboard-shell";
import {
  PROJECT_V1_ROUTE_DASHBOARD,
  WORKSPACE_ROOT_MODULE,
  WORKSPACE_ROUTE_MY_ISSUES,
} from "@/app/router/handles";
import { DashboardBodyShell } from "@/components/DashboardBodyShell";
import { ProjectSidebar } from "@/components/ProjectSidebar";
import { RoutePermissionGuardShell } from "@/components/RoutePermissionGuardShell";
import { GuideContextProvider } from "@/modules/workspace-setup-guide/GuideContextProvider";

// Mounts the workspace `DashboardBodyShell` (header + sidebar slot + body slot)
// and portals the sidebar, routed body (`<Outlet/>`, gated by
// `RoutePermissionGuardShell` on non-project routes), and quickstart into the
// shell's reported targets. The shell owns the responsive sidebar / mobile
// drawer.
export function BodyLayout() {
  const matches = useMatches();
  const location = useLocation();
  const currentRouteName = (
    matches.at(-1)?.handle as { name?: string } | undefined
  )?.name;
  const isRootPath = currentRouteName === WORKSPACE_ROOT_MODULE;
  // Workspace "My Issues" is a standalone full-width page: header (with logo)
  // but no sidebar (the shell's `issues` variant).
  const isMyIssues = currentRouteName === WORKSPACE_ROUTE_MY_ISSUES;
  // Project-scoped routes (`workspace.project.*`) get the project sidebar; the
  // bare projects list (`workspace.project`) keeps the workspace sidebar.
  const isProjectRoute = Boolean(
    currentRouteName?.startsWith(`${PROJECT_V1_ROUTE_DASHBOARD}.`)
  );
  const variant = isMyIssues ? "issues" : "workspace";
  const routeKey = `${location.pathname}${location.search}`;

  const [targets, setTargets] = useState<DashboardShellTargets>({
    desktopSidebar: null,
    mobileSidebar: null,
    content: null,
    quickstart: null,
    mainContainer: null,
  });

  const [permissionTarget, setPermissionTarget] =
    useState<HTMLDivElement | null>(null);

  // Single-project internal edition: only render the streamlined ProjectSidebar
  // on project routes (never flash the legacy workspace sidebar on /landing).
  const showSidebar = !isRootPath && isProjectRoute;
  const sidebarTargets = [targets.desktopSidebar, targets.mobileSidebar];

  return (
    <GuideContextProvider>
      <DashboardBodyShell
        variant={variant}
        isRootPath={isRootPath || !isProjectRoute}
        routeKey={routeKey}
        onReady={setTargets}
      />

      {showSidebar
        ? sidebarTargets.map((target, i) =>
            target
              ? createPortal(
                  <SidebarVisibilityContext.Provider
                    value={i === 0 || targets.mobileSidebarOpen === true}
                  >
                    <ProjectSidebar />
                  </SidebarVisibilityContext.Provider>,
                  target,
                  `sidebar-${i}`
                )
              : null
          )
        : null}

      {isProjectRoute
        ? targets.content
          ? createPortal(<Outlet />, targets.content)
          : null
        : targets.content
          ? createPortal(
              <RoutePermissionGuardShell
                routeKey={routeKey}
                className="m-4"
                targetClassName="h-full min-h-0"
                onReady={setPermissionTarget}
              />,
              targets.content
            )
          : null}

      {!isProjectRoute && permissionTarget
        ? createPortal(<Outlet />, permissionTarget)
        : null}
    </GuideContextProvider>
  );
}

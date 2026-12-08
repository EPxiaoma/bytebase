import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Location } from "react-router";
import { matchRoutes, Outlet, useBlocker } from "react-router";
import { AuthGate } from "@/app/AuthGate";
import { RouteBehaviorRecorder } from "@/app/analytics/RouteBehaviorRecorder";
import type { ReactRoute } from "@/app/router";
import { buildReactRoute, runBeforeEachGuards } from "@/app/router";
import { NavigationScrollRestoration } from "@/app/router/NavigationScrollRestoration";
import { routes } from "@/app/router/routes";
import { SessionExpiredSurfaceGate } from "@/app/SessionExpiredSurfaceGate";
import { ConfirmDialogHost } from "@/components/ConfirmDialogHost";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { Watermark } from "@/components/Watermark";
import { hasUnsavedChanges } from "@/hooks/useUnsavedChangesGuard";

// Translate a react-router Location into the `ReactRoute` snapshot the
// registered `beforeEach` leave guards expect (they read `to.name` /
// `to.fullPath`). Route name comes from matching the path against the table.
function snapshotLocation(location: Location): ReactRoute {
  const matched = matchRoutes(routes, location.pathname) ?? [];
  const leaf = matched.at(-1);
  return buildReactRoute(
    {
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
    },
    matched.map((m) => ({ handle: m.route.handle })),
    (leaf?.params ?? {}) as Record<string, string | string[] | undefined>
  );
}

// Single blocker that checks both unsaved-changes state (shown via the unified
// AlertDialog) and any registered `beforeEach` leave guards.
function LeaveGuardBlocker() {
  const { t } = useTranslation();
  const blockerRef = useRef<ReturnType<typeof useBlocker> | null>(null);
  const unsavedBlockedRef = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, historyAction, nextLocation }) => {
      if (
        currentLocation.pathname === nextLocation.pathname &&
        currentLocation.search === nextLocation.search
      ) {
        return false;
      }
      const destination = `${nextLocation.pathname}${nextLocation.search}${nextLocation.hash}`;
      if (hasUnsavedChanges(destination)) {
        unsavedBlockedRef.current = true;
        return true;
      }
      unsavedBlockedRef.current = false;
      return runBeforeEachGuards(
        snapshotLocation(nextLocation),
        snapshotLocation(currentLocation),
        {
          historyAction,
          reset: () => blockerRef.current?.reset?.(),
          retry: () => blockerRef.current?.proceed?.(),
        }
      );
    }
  );
  blockerRef.current = blocker;

  if (blocker.state !== "blocked" || !unsavedBlockedRef.current) {
    return null;
  }

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          unsavedBlockedRef.current = false;
          blocker.reset();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>{t("common.leave-without-saving")}</AlertDialogTitle>
        <AlertDialogFooter>
          <Button
            type="button"
            appearance="outline"
            onClick={() => {
              unsavedBlockedRef.current = false;
              blocker.reset();
            }}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              unsavedBlockedRef.current = false;
              blocker.proceed();
            }}
          >
            {t("common.discard-changes")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Root route element for the react-router app shell. Hosts the global overlays
// (Watermark / Toaster / ConfirmDialogHost / SessionExpiredSurfaceGate) and
// wraps the routed tree in `<AuthGate>`.
export function RootLayout() {
  return (
    <>
      <Watermark />
      <Toaster />
      <ConfirmDialogHost />
      <SessionExpiredSurfaceGate />
      <LeaveGuardBlocker />
      <RouteBehaviorRecorder />
      <NavigationScrollRestoration>
        <AuthGate>
          <Outlet />
        </AuthGate>
      </NavigationScrollRestoration>
    </>
  );
}

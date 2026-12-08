import { type RefObject, useEffect, useRef } from "react";

const dirtyChecks = new Set<(destination: string) => boolean>();

export function hasUnsavedChanges(destination: string): boolean {
  for (const check of dirtyChecks) {
    if (check(destination)) return true;
  }
  return false;
}

/**
 * Warn the user before they lose unsaved edits.
 *
 * - Browser refresh / tab close: fires the native `beforeunload` prompt.
 * - In-app React Router navigation (sidebar links, back button, etc.):
 *   handled by `LeaveGuardBlocker` in `RootLayout` using the unified in-app
 *   AlertDialog rather than `window.confirm`.
 * - A saved destination may carry the edits into a specific in-app route.
 */
export function useUnsavedChangesGuard(
  isDirty: boolean,
  savedDestination?: RefObject<string | null>
): void {
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    const check = (destination: string) =>
      dirtyRef.current && destination !== savedDestination?.current;
    dirtyChecks.add(check);

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      dirtyChecks.delete(check);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [savedDestination]);
}

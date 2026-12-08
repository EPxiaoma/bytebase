import { useEffect, useRef } from "react";

const dirtyChecks = new Set<() => boolean>();

export function hasUnsavedChanges(): boolean {
  for (const check of dirtyChecks) {
    if (check()) return true;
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
 */
export function useUnsavedChangesGuard(isDirty: boolean): void {
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    const check = () => dirtyRef.current;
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
  }, []);
}

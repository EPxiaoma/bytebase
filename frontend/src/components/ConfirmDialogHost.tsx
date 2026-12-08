import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export interface ConfirmDialogOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface PendingConfirm {
  options: ConfirmDialogOptions;
  resolve: (confirmed: boolean) => void;
}

type Listener = (pending: PendingConfirm | null) => void;

const listeners = new Set<Listener>();
let activeConfirm: PendingConfirm | null = null;

function notify() {
  for (const listener of listeners) {
    listener(activeConfirm);
  }
}

// Show the unified in-app AlertDialog (matching the standard confirmation UI)
// instead of the browser's native window.confirm popup.
export function confirmDialog(
  input: string | ConfirmDialogOptions
): Promise<boolean> {
  const options: ConfirmDialogOptions =
    typeof input === "string" ? { title: input, destructive: true } : input;
  if (activeConfirm) {
    activeConfirm.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    activeConfirm = { options, resolve };
    notify();
  });
}

function settle(confirmed: boolean) {
  const current = activeConfirm;
  activeConfirm = null;
  notify();
  current?.resolve(confirmed);
}

export function ConfirmDialogHost() {
  const { t } = useTranslation();
  const [pending, setPending] = useState<PendingConfirm | null>(activeConfirm);

  useEffect(() => {
    listeners.add(setPending);
    setPending(activeConfirm);
    return () => {
      listeners.delete(setPending);
    };
  }, []);

  if (!pending) return null;

  const {
    title,
    description,
    confirmLabel = t("common.confirm"),
    cancelLabel = t("common.cancel"),
    destructive = true,
  } = pending.options;

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        {description ? (
          <AlertDialogDescription>{description}</AlertDialogDescription>
        ) : null}
        <AlertDialogFooter>
          <Button
            type="button"
            appearance="outline"
            onClick={() => settle(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            onClick={() => settle(true)}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

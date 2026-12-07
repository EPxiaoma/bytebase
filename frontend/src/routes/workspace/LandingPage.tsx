import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { router } from "@/app/router";
import { PROJECT_V1_ROUTE_INSTANCES } from "@/app/router/handles";
import { Alert } from "@/components/ui/alert";
import {
  INTERNAL_DEFAULT_PROJECT_ID,
  INTERNAL_DEFAULT_PROJECT_TITLE,
  resolveSingleProjectId,
} from "@/lib/internalEdition";
import { useAppStore } from "@/stores/app";
import type { Project } from "@/types/proto-es/v1/project_service_pb";
import { extractProjectResourceName } from "@/utils";

// Single-project internal edition entry point: resolves (or initializes) the
// single business project and redirects directly to its Instances page.
export function LandingPage() {
  const { t } = useTranslation();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const enterSingleProject = async () => {
      const store = useAppStore.getState();
      const defaultProject = store.serverInfo?.defaultProject ?? "";

      const fetched = await store
        .fetchProjectList({ pageSize: 100 })
        .catch(() => ({ projects: [] as Project[], nextPageToken: "" }));
      if (cancelled) return;

      const latest = useAppStore.getState();
      const mergedProjects: Record<string, Project> = {
        ...latest.projectsByName,
      };
      for (const project of fetched?.projects ?? []) {
        if (project.name) {
          mergedProjects[project.name] = project;
        }
      }

      const existingId = resolveSingleProjectId(mergedProjects, defaultProject);
      if (existingId) {
        void router.replace({
          name: PROJECT_V1_ROUTE_INSTANCES,
          params: { projectId: existingId },
        });
        return;
      }

      try {
        const created = await latest.createProject(
          INTERNAL_DEFAULT_PROJECT_TITLE,
          INTERNAL_DEFAULT_PROJECT_ID
        );
        if (cancelled) return;
        const createdId = extractProjectResourceName(created.name);
        void router.replace({
          name: PROJECT_V1_ROUTE_INSTANCES,
          params: { projectId: createdId },
        });
      } catch {
        if (!cancelled) {
          setErrorMessage(t("common.no-data"));
        }
      }
    };

    void enterSingleProject();
    return () => {
      cancelled = true;
    };
  }, [t]);

  if (errorMessage) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Alert variant="error" className="max-w-md">
          {errorMessage}
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <Loader2 className="size-6 animate-spin text-control-light" />
    </div>
  );
}

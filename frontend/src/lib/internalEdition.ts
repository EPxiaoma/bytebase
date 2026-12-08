import {
  ACCOUNT_ROUTE,
  ACCOUNT_ROUTE_TWO_FACTOR,
  PROJECT_V1_ROUTE_DATABASE_CHANGELOG_DETAIL,
  PROJECT_V1_ROUTE_DATABASE_DETAIL,
  PROJECT_V1_ROUTE_DATABASE_REVISION_DETAIL,
  PROJECT_V1_ROUTE_DATABASES,
  PROJECT_V1_ROUTE_DETAIL,
  PROJECT_V1_ROUTE_INSTANCE_CREATE,
  PROJECT_V1_ROUTE_INSTANCE_DETAIL,
  PROJECT_V1_ROUTE_INSTANCES,
  PROJECT_V1_ROUTE_ISSUE_DETAIL,
  PROJECT_V1_ROUTE_ISSUES,
  PROJECT_V1_ROUTE_MEMBERS,
  PROJECT_V1_ROUTE_PLAN_DETAIL,
  PROJECT_V1_ROUTE_PLAN_DETAIL_SPEC_DETAIL,
  PROJECT_V1_ROUTE_PLAN_DETAIL_SPECS,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT_STAGE,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT_TASK,
  PROJECT_V1_ROUTE_PLANS,
  PROJECT_V1_ROUTE_SYNC_SCHEMA,
  WORKSPACE_ROOT_MODULE,
  WORKSPACE_ROUTE_403,
  WORKSPACE_ROUTE_404,
  WORKSPACE_ROUTE_LANDING,
} from "@/app/router/handles";
import { Engine } from "@/types/proto-es/v1/common_pb";
import type { Project } from "@/types/proto-es/v1/project_service_pb";
import { extractProjectResourceName } from "@/utils";

export const INTERNAL_ALLOWED_ENGINES: readonly Engine[] = [
  Engine.MYSQL,
  Engine.POSTGRES,
  Engine.ORACLE,
  Engine.REDIS,
];

export const INTERNAL_DEFAULT_PROJECT_ID = "internal";
export const INTERNAL_DEFAULT_PROJECT_TITLE = "数据库同步平台";

// Routes permitted in the streamlined single-project internal edition.
// Auth routes are handled separately by `isAuthRelatedRoute` in the guard.
export const INTERNAL_ALLOWED_ROUTE_NAMES = new Set<string>([
  WORKSPACE_ROOT_MODULE,
  WORKSPACE_ROUTE_LANDING,
  WORKSPACE_ROUTE_403,
  WORKSPACE_ROUTE_404,
  ACCOUNT_ROUTE,
  ACCOUNT_ROUTE_TWO_FACTOR,
  PROJECT_V1_ROUTE_DETAIL,
  PROJECT_V1_ROUTE_INSTANCES,
  PROJECT_V1_ROUTE_INSTANCE_CREATE,
  PROJECT_V1_ROUTE_INSTANCE_DETAIL,
  PROJECT_V1_ROUTE_DATABASES,
  PROJECT_V1_ROUTE_DATABASE_DETAIL,
  PROJECT_V1_ROUTE_DATABASE_CHANGELOG_DETAIL,
  PROJECT_V1_ROUTE_DATABASE_REVISION_DETAIL,
  PROJECT_V1_ROUTE_SYNC_SCHEMA,
  PROJECT_V1_ROUTE_ISSUES,
  PROJECT_V1_ROUTE_ISSUE_DETAIL,
  PROJECT_V1_ROUTE_PLANS,
  PROJECT_V1_ROUTE_PLAN_DETAIL,
  PROJECT_V1_ROUTE_PLAN_DETAIL_SPECS,
  PROJECT_V1_ROUTE_PLAN_DETAIL_SPEC_DETAIL,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT_STAGE,
  PROJECT_V1_ROUTE_PLAN_ROLLOUT_TASK,
  PROJECT_V1_ROUTE_MEMBERS,
]);

export function isInternalAllowedRoute(routeName: string): boolean {
  return INTERNAL_ALLOWED_ROUTE_NAMES.has(routeName);
}

// Pick the single active business project (never the restricted built-in
// `projects/default`). Prefers `projects/internal` if present, otherwise the
// first non-default project.
export function resolveSingleProjectId(
  projectsByName: Record<string, Project> | undefined,
  defaultProjectName: string
): string | undefined {
  if (!projectsByName) return undefined;
  const internalName = `projects/${INTERNAL_DEFAULT_PROJECT_ID}`;
  if (projectsByName[internalName] && internalName !== defaultProjectName) {
    return INTERNAL_DEFAULT_PROJECT_ID;
  }
  const candidate = Object.values(projectsByName).find(
    (project) => project.name && project.name !== defaultProjectName
  );
  if (!candidate) return undefined;
  return extractProjectResourceName(candidate.name);
}

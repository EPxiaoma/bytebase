import { PresetRoleType } from "@/types/iam/role";
import {
  type Issue,
  Issue_Approver_Status,
  Issue_Type,
} from "@/types/proto-es/v1/issue_service_pb";
import type { Project } from "@/types/proto-es/v1/project_service_pb";

export type ApprovalIneligibility = "last-plan-editor" | "self-approval";

export interface ApprovalEligibility {
  canApprove: boolean;
  canReview: boolean;
  ineligibilities: ApprovalIneligibility[];
}

export function requiresProjectOwnerApproval(
  issueType: Issue_Type | undefined,
  requireIssueApproval: boolean | undefined
) {
  return (
    requireIssueApproval === true && issueType === Issue_Type.DATABASE_CHANGE
  );
}

export function needsProjectOwnerApprovalFlow(
  issue: Issue,
  requireIssueApproval: boolean
) {
  if (!requiresProjectOwnerApproval(issue.type, requireIssueApproval)) {
    return false;
  }
  const roles = issue.approvalTemplate?.flow?.roles ?? [];
  return (
    !issue.submitter ||
    roles.length !== 1 ||
    roles[0] !== PresetRoleType.PROJECT_OWNER ||
    issue.approvers.length > 1 ||
    issue.approvers.some(
      ({ principal, status }) =>
        !principal ||
        (status !== Issue_Approver_Status.APPROVED &&
          status !== Issue_Approver_Status.REJECTED) ||
        principal.toLowerCase() === issue.creator.toLowerCase() ||
        principal.toLowerCase() === issue.submitter.toLowerCase()
    )
  );
}

export function getApprovalEligibility({
  actor,
  issueCreator,
  issueSubmitter,
  issueType,
  lastPlanEditor,
  project,
}: {
  actor: string;
  issueCreator: string;
  issueSubmitter?: string;
  issueType?: Issue_Type;
  lastPlanEditor: string;
  project: Pick<Project, "allowLastPlanEditorApproval" | "allowSelfApproval"> &
    Partial<Pick<Project, "requireIssueApproval">>;
}): ApprovalEligibility {
  const ineligibilities: ApprovalIneligibility[] = [];

  const projectOwnerApproval = requiresProjectOwnerApproval(
    issueType,
    project.requireIssueApproval
  );
  if (
    ((!project.allowSelfApproval || projectOwnerApproval) &&
      actor.toLowerCase() === issueCreator.toLowerCase()) ||
    (projectOwnerApproval &&
      actor.toLowerCase() === issueSubmitter?.toLowerCase())
  ) {
    ineligibilities.push("self-approval");
  }
  if (!project.allowLastPlanEditorApproval && actor === lastPlanEditor) {
    ineligibilities.push("last-plan-editor");
  }

  return {
    // Self-approval is a review-wide restriction: the backend rejects both an
    // approval and a rejection. Last-plan-editor is deliberately narrower,
    // so that editor can still request changes.
    canApprove: ineligibilities.length === 0,
    canReview: !ineligibilities.includes("self-approval"),
    ineligibilities,
  };
}

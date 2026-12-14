// Gathers the async / IAM-derived inputs the pure resolver needs (whose turn it
// is to review, whether the user may run the frontier stage) and feeds them into
// resolvePlanLifecycleHeaderState. Mirrors how ReviewReadinessFooter computes its
// inputs before calling computeReadinessFooterState.
import { create } from "@bufbuild/protobuf";
import { useMemo } from "react";
import { ApprovalStatus } from "@/types/proto-es/v1/common_pb";
import type { Issue } from "@/types/proto-es/v1/issue_service_pb";
import { IssueSchema } from "@/types/proto-es/v1/issue_service_pb";
import {
  needsProjectOwnerApprovalFlow,
  requiresProjectOwnerApproval,
} from "../../../approvalEligibility";
import { useApprovalCandidates } from "../../../useApprovalCandidates";
import { useReviewHold, withReviewRun } from "../../hooks/useSqlReviewV2";
import type { PlanDetailPageState } from "../../shell/hooks/types";
import { getPlanCheckSummary } from "../../utils/phaseSummary";
import { isReleaseBackedPlan } from "../../utils/spec";
import { deriveSteps } from "../review/ReviewApprovalFlow";
import { getFrontierStage } from "./frontierStage";
import {
  type PlanLifecycleHeaderState,
  resolvePlanLifecycleHeaderState,
} from "./planLifecycleHeaderState";

// Stable placeholder so the candidate hook can run unconditionally (rules of
// hooks) when no issue exists yet; an empty role resolves to no candidates.
const EMPTY_ISSUE: Issue = create(IssueSchema, {});

export function usePlanLifecycleHeader(
  page: PlanDetailPageState
): PlanLifecycleHeaderState {
  const issue = page.issue;
  const needsApprovalFlow =
    issue &&
    (!page.plan.hasRollout || getFrontierStage(page.rollout)) &&
    needsProjectOwnerApprovalFlow(issue, page.projectRequireIssueApproval);
  const currentRole = useMemo(
    () =>
      issue && !needsApprovalFlow
        ? (deriveSteps(issue).find((step) => step.status === "current")?.role ??
          "")
        : "",
    [issue, needsApprovalFlow]
  );
  const { canCurrentUserApprove, isCurrentUserReviewCandidate } =
    useApprovalCandidates(
      issue ?? EMPTY_ISSUE,
      page.projectId,
      currentRole,
      page.plan.lastPlanEditor
    );

  const isGitOpsPlan = useMemo(
    () => isReleaseBackedPlan(page.plan.specs),
    [page.plan.specs]
  );
  const sqlReview = useReviewHold();
  const reviewRun = sqlReview?.review?.run;
  const checks = useMemo(
    () => withReviewRun(getPlanCheckSummary(page.plan), reviewRun),
    [page.plan, reviewRun]
  );
  const unresolvedThreads = sqlReview?.unresolvedThreads ?? 0;

  // Depend on the primitives the resolver actually reads, not the whole
  // `issue` object — polling replaces `page.issue` with a fresh reference every
  // tick, which would re-run the resolver and re-render the header even when the
  // status/approval it consumes is unchanged.
  const hasIssue = !!page.issue;
  const issueStatus = page.issue?.status;
  const issueDraft = page.issue?.draft ?? false;
  const approvalStatus =
    needsApprovalFlow && issue.approvalStatus !== ApprovalStatus.CHECKING
      ? ApprovalStatus.PENDING
      : (issue?.approvalStatus ?? ApprovalStatus.APPROVAL_STATUS_UNSPECIFIED);
  const reviewBeforeDeploy =
    requiresProjectOwnerApproval(
      issue?.type,
      page.projectRequireIssueApproval
    ) &&
    approvalStatus !== ApprovalStatus.APPROVED &&
    Boolean(getFrontierStage(page.rollout));

  return useMemo(
    () =>
      resolvePlanLifecycleHeaderState({
        isCreating: page.isCreating,
        isGitOpsPlan,
        readonly: page.readonly,
        planState: page.plan.state,
        hasIssue,
        issueStatus,
        issueDraft,
        approvalStatus,
        hasCurrentStep: currentRole !== "",
        canCurrentUserApprove,
        isCurrentUserReviewCandidate,
        checks,
        unresolvedThreads,
        hasRollout: !!page.rollout && !reviewBeforeDeploy,
        rollout: page.rollout,
      }),
    [
      approvalStatus,
      checks,
      currentRole,
      hasIssue,
      canCurrentUserApprove,
      isCurrentUserReviewCandidate,
      isGitOpsPlan,
      issueDraft,
      issueStatus,
      page.isCreating,
      page.plan.state,
      page.readonly,
      page.rollout,
      reviewBeforeDeploy,
      unresolvedThreads,
    ]
  );
}

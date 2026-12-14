package review

import (
	"context"
	"strings"

	"github.com/bytebase/bytebase/backend/common"
	storepb "github.com/bytebase/bytebase/backend/generated-go/store"
	"github.com/bytebase/bytebase/backend/store"
	"github.com/bytebase/bytebase/backend/utils"
)

const projectOwnerApprovalRole = "roles/" + store.ProjectOwnerRole

func requiresProjectOwnerApproval(project *store.ProjectMessage, issue *store.IssueMessage) bool {
	return project.Setting.GetRequireIssueApproval() && issue.Type == storepb.Issue_DATABASE_CHANGE
}

func hasProjectOwnerApprovalFlow(issue *store.IssueMessage) bool {
	approval := issue.Payload.GetApproval()
	roles := approval.GetApprovalTemplate().GetFlow().GetRoles()
	if issue.Payload.GetSubmitter() == "" || len(roles) != 1 || roles[0] != projectOwnerApprovalRole {
		return false
	}
	approvers := approval.GetApprovers()
	if len(approvers) == 0 {
		return true
	}
	if len(approvers) != 1 {
		return false
	}
	approver := approvers[0]
	if approver.GetStatus() != storepb.IssuePayloadApproval_Approver_APPROVED &&
		approver.GetStatus() != storepb.IssuePayloadApproval_Approver_REJECTED {
		return false
	}
	return approver.GetPrincipal() != "" &&
		!strings.EqualFold(approver.GetPrincipal(), common.FormatUserEmail(issue.CreatorEmail)) &&
		!strings.EqualFold(approver.GetPrincipal(), common.FormatUserEmail(issue.Payload.GetSubmitter()))
}

func isApprovalFindingCurrent(project *store.ProjectMessage, issue *store.IssueMessage, version int64) bool {
	approval := issue.Payload.GetApproval()
	return approval.GetApprovalFindingDone() && approval.GetApprovalInputVersion() == version &&
		(!requiresProjectOwnerApproval(project, issue) || hasProjectOwnerApprovalFlow(issue))
}

// CheckIssueApprovedForDeployment checks the current Plan version and enforces
// project-owner approval for required database change issues, including older issues.
func CheckIssueApprovedForDeployment(project *store.ProjectMessage, issue *store.IssueMessage, plan *store.PlanMessage) (bool, error) {
	if requiresProjectOwnerApproval(project, issue) {
		if plan == nil || !isApprovalFindingCurrent(project, issue, plan.Config.GetApprovalInputVersion()) {
			return false, nil
		}
		approvers := issue.Payload.GetApproval().GetApprovers()
		return len(approvers) == 1 && approvers[0].GetStatus() == storepb.IssuePayloadApproval_Approver_APPROVED, nil
	}
	return utils.CheckIssueApprovedForPlan(issue, plan)
}

func findLegacyIssueSubmitter(ctx context.Context, stores *store.Store, issue *store.IssueMessage) (string, error) {
	// Submissions made before the submitter was stored on the issue recorded
	// the actor in the submission activity. Directly created issues may lack it.
	comments, err := stores.ListIssueComment(ctx, &store.FindIssueCommentMessage{
		ProjectID:    issue.ProjectID,
		IssueUID:     &issue.UID,
		TopLevelOnly: true,
	})
	if err != nil {
		return "", err
	}
	for _, comment := range comments {
		if comment.Payload.GetReviewSubmission() != nil && comment.CreatorEmail != "" {
			return comment.CreatorEmail, nil
		}
	}
	return issue.CreatorEmail, nil
}

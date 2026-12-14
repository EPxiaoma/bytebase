package review

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"

	"github.com/bytebase/bytebase/backend/common"
	"github.com/bytebase/bytebase/backend/enterprise"
	storepb "github.com/bytebase/bytebase/backend/generated-go/store"
	"github.com/bytebase/bytebase/backend/store"
)

func TestRequiredProjectApprovalLifecycle(t *testing.T) {
	ctx := context.Background()
	stores := setupWorkflowStore(ctx, t)
	require.NoError(t, stores.UpdateProjects(ctx, &store.UpdateProjectMessage{
		Workspace:  "default",
		ResourceID: "project-a",
		Setting: &storepb.Project{
			RequireIssueApproval: true,
			AllowSelfApproval:    true,
		},
	}))
	const creator = "creator@example.com"
	const owner = "reviewer@example.com"
	const submitter = "reviewer2@example.com"
	for _, member := range []string{creator, owner, submitter} {
		_, err := stores.PatchWorkspaceIamPolicy(ctx, &store.PatchIamPolicyMessage{
			Workspace: "default",
			Member:    common.FormatUserEmail(member),
			Roles:     []string{"roles/projectOwner"},
		})
		require.NoError(t, err)
	}
	plan, draft := createReadyDraft(ctx, t, stores, false)
	workflow := NewWorkflow(stores)
	submitted, err := workflow.SubmitIssue(ctx, SubmitIssueInput{
		Workspace: "default",
		ProjectID: "project-a",
		IssueUID:  draft.UID,
		Submitter: submitter,
	})
	require.NoError(t, err)

	license, err := enterprise.NewLicenseService(common.ReleaseModeDev, stores, false, "")
	require.NoError(t, err)
	apply := func(issue *store.IssueMessage) *storepb.IssuePayloadApproval {
		t.Helper()
		result, err := FindAndApplyApprovalTemplate(ctx, stores, license, issue)
		require.NoError(t, err)
		require.True(t, result.Applied)
		approval := result.Issue.Payload.GetApproval()
		require.Equal(t, []string{"roles/projectOwner"}, approval.GetApprovalTemplate().GetFlow().GetRoles())
		require.Empty(t, approval.GetApprovers())
		return approval
	}
	require.True(t, submitted.Submitted)
	require.Equal(t, submitter, submitted.Issue.Payload.GetSubmitter())
	require.Equal(t, plan.Config.GetApprovalInputVersion(), apply(submitted.Issue).GetApprovalInputVersion())

	tryRollout := func() error {
		_, err := workflow.CreateRollout(ctx, CreateRolloutInput{
			Workspace: "default",
			ProjectID: "project-a",
			PlanUID:   plan.UID,
			BuildTasks: func(context.Context, *store.PlanMessage, *store.ProjectMessage) ([]*store.TaskMessage, error) {
				return []*store.TaskMessage{newRolloutReviewTask("database-a", "sheet-a")}, nil
			},
		})
		return err
	}
	require.ErrorContains(t, tryRollout(), "issue is not approved")
	approve := func(email string) (*IssueResult, error) {
		return workflow.ReviewIssue(ctx, IssueInput{
			Workspace: "default",
			ProjectID: "project-a",
			IssueUID:  draft.UID,
			Actor:     &store.UserMessage{Email: email},
			Action:    ActionApprove,
		})
	}
	_, err = approve(creator)
	require.ErrorContains(t, err, "self-approval is not allowed")
	_, err = approve(submitter)
	require.ErrorContains(t, err, "self-approval is not allowed")
	_, err = approve("developer@example.com")
	require.ErrorContains(t, err, "does not have the required permission")
	approved, err := approve(owner)
	require.NoError(t, err)
	require.True(t, approved.Approved)

	newSpec := proto.CloneOf(plan.Config.GetSpecs()[0])
	newSpec.GetChangeDatabaseConfig().SheetSha256 = "sheet-b"
	specs := []*storepb.PlanConfig_Spec{newSpec}
	updated, err := workflow.UpdatePlan(ctx, UpdatePlanInput{
		Workspace: "default",
		ProjectID: "project-a",
		PlanUID:   plan.UID,
		Specs:     &specs,
	})
	require.NoError(t, err)
	require.True(t, updated.ApprovalReset)
	require.ErrorContains(t, tryRollout(), "issue is not approved")
	require.Equal(t, plan.Config.GetApprovalInputVersion()+1, apply(updated.Issue).GetApprovalInputVersion())
	require.ErrorContains(t, tryRollout(), "issue is not approved")
	approved, err = approve(owner)
	require.NoError(t, err)
	require.True(t, approved.Approved)
	require.NoError(t, tryRollout())
}

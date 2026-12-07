package apiv1

import (
	"testing"

	"github.com/stretchr/testify/require"

	v1pb "github.com/bytebase/bytebase/backend/generated-go/v1"
)

func TestValidateInternalAllowedEngine(t *testing.T) {
	allowed := []v1pb.Engine{
		v1pb.Engine_MYSQL,
		v1pb.Engine_POSTGRES,
		v1pb.Engine_ORACLE,
		v1pb.Engine_REDIS,
	}
	for _, engine := range allowed {
		t.Run("allowed_"+engine.String(), func(t *testing.T) {
			require.NoError(t, validateInternalAllowedEngine(engine))
		})
	}

	disallowed := []v1pb.Engine{
		v1pb.Engine_ENGINE_UNSPECIFIED,
		v1pb.Engine_MSSQL,
		v1pb.Engine_CLICKHOUSE,
		v1pb.Engine_MONGODB,
		v1pb.Engine_SNOWFLAKE,
		v1pb.Engine_TIDB,
		v1pb.Engine_OCEANBASE,
		v1pb.Engine_MARIADB,
	}
	for _, engine := range disallowed {
		t.Run("disallowed_"+engine.String(), func(t *testing.T) {
			err := validateInternalAllowedEngine(engine)
			require.Error(t, err)
			require.Contains(t, err.Error(), "not enabled in this internal edition")
		})
	}
}

func TestInternalEditionRequiresManualApproval(t *testing.T) {
	require.True(t, internalEditionRequiresManualApproval())
}

func TestSanitizePostgresSDLTargetSchema(t *testing.T) {
	input := "SET statement_timeout = 0;\nSELECT pg_catalog.set_config('search_path', '', false);\nCREATE TABLE public.users (id bigint);"
	got := sanitizePostgresSDLTargetSchema(input)
	require.NotContains(t, got, "SELECT pg_catalog.set_config")
	require.Contains(t, got, "CREATE TABLE public.users (id bigint);")
}

package apiv1

import (
	"fmt"
	"regexp"
	"strings"

	v1pb "github.com/bytebase/bytebase/backend/generated-go/v1"
)

var pgSetConfigStmtRe = regexp.MustCompile(`(?im)^\s*SELECT\s+pg_catalog\.set_config\([^;]*\);\s*$`)

// sanitizePostgresSDLTargetSchema strips pg_dump's session-config SELECT
// preamble (`SELECT pg_catalog.set_config(...)`) so PostgreSQL SDL diff can
// parse schemas exported from existing databases or pg_dump output.
func sanitizePostgresSDLTargetSchema(schema string) string {
	return strings.TrimSpace(pgSetConfigStmtRe.ReplaceAllString(schema, ""))
}

// validateInternalAllowedEngine restricts instance creation to the four engines
// enabled for the internal edition: MySQL, PostgreSQL, Oracle, and Redis.
func validateInternalAllowedEngine(engine v1pb.Engine) error {
	switch engine {
	case v1pb.Engine_MYSQL,
		v1pb.Engine_POSTGRES,
		v1pb.Engine_ORACLE,
		v1pb.Engine_REDIS:
		return nil
	default:
		return fmt.Errorf("engine %s is not enabled in this internal edition; allowed engines: MYSQL, POSTGRES, ORACLE, REDIS", engine.String())
	}
}

// internalEditionRequiresManualApproval prevents rollouts from auto-executing
// so every schema sync change goes through explicit approval before execution.
func internalEditionRequiresManualApproval() bool {
	return true
}

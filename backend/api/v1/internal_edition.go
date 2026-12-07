package apiv1

import (
	"fmt"

	v1pb "github.com/bytebase/bytebase/backend/generated-go/v1"
)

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

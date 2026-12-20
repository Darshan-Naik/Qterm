// Package orchestrators holds multi-agent orchestration types and the role library.
package orchestrators

// Orchestrator status values.
const (
	StatusActive           = "active"
	StatusPaused           = "paused"
	StatusAwaitingApproval = "awaiting-approval"
	StatusDone             = "done"
	StatusArchived         = "archived"
	StatusCancelled        = "cancelled"
)

// Approval modes for human checkpoints.
const (
	ApprovalAutonomous = "autonomous"
	ApprovalGated      = "gated"
)

// Gate decisions.
const (
	GateApproved = "approved"
	GateRejected = "rejected"
)

// LeadRoleName is the team role that talks to the user (not managed).
const LeadRoleName = "lead"

// LeadRoleID is the stable library id for the lead / orchestrator seat.
const LeadRoleID = "builtin-lead"

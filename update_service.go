package main

import (
	"context"

	"ledger/internal/updatecheck"
)

// CheckForUpdate compares the running version with the latest stable GitHub release.
func (s *LedgerService) CheckForUpdate() updatecheck.Info {
	return (&updatecheck.Client{}).Latest(context.Background(), version)
}

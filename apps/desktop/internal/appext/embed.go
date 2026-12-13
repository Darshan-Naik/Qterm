package appext

import "embed"

// BuiltinsFS holds the shipped extension folders.
//
//go:embed all:builtins
var BuiltinsFS embed.FS

package appext

import _ "embed"

// Guide is what agents read before building an extension (app_extension_guide).
//
//go:embed guide.md
var Guide string

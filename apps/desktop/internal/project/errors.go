package project

import "errors"

var (
	errGroupNotEmpty = errors.New("group still has projects")
	errInvalidColor  = errors.New("invalid color")
)

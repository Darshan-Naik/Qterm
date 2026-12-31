package project

import "errors"

var (
	errGroupNotEmpty   = errors.New("group still has projects")
	errInvalidColor    = errors.New("invalid color")
	errNoProject       = errors.New("project not found")
	errEmptyScript     = errors.New("a script needs a name and a command")
	errScriptNameTaken = errors.New("a custom script with this name already exists")
)

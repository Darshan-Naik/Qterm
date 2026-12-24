package codenav

// Definer asks a language server where the symbol at a position is defined.
// text is the file's unsaved content, nil when it is what is on disk.
type Definer func(at Target, text *string) (Target, bool)

// lazyHops: a lazy wrapper may load a file that itself exports one.
const lazyHops = 2

// FollowLazy is where a lazy-loaded component is really defined, given the
// place its wrapper is: a definition of <Panel /> stops at
//
//	const Panel = lazy(() => import("./Panel"))
//
// which is never what was wanted. Nil when at isn't such a wrapper.
func FollowLazy(projectPath string, at Target, text *string, define Definer) *Target {
	return followLazy(newPathConfigs(projectPath), at, text, define, lazyHops)
}

func followLazy(configs *pathConfigs, at Target, text *string, define Definer, hops int) *Target {
	if hops <= 0 {
		return nil
	}
	var src *source
	if text != nil {
		src = newSource(*text)
	} else if read, ok := readSource(at.Path); ok {
		src = read
	} else {
		return nil
	}
	off := src.offset(at.Line, at.Column)
	if off < 0 {
		return nil
	}
	lazy, ok := lazyTargetAt(src, off)
	if !ok {
		return nil
	}

	ask := func(off int) *Target {
		if t, ok := define(*src.target(at.Path, off), text); ok && t.Path != at.Path {
			return &t
		}
		return nil
	}
	var found *Target
	// The name of the export goes straight to its declaration; the path only
	// to the module.
	if lazy.export != "" {
		found = ask(lazy.exportAt)
	}
	if found == nil {
		if found = ask(lazy.specAt); found != nil && found.Line == 1 && found.Column == 1 {
			found = configs.exportTarget(found.Path, lazy.export)
		}
	}
	if found == nil {
		if path := configs.resolve(at.Path, lazy.specifier); path != "" {
			found = configs.exportTarget(path, lazy.export)
		}
	}
	if found == nil {
		return nil
	}
	if next := followLazy(configs, *found, nil, define, hops-1); next != nil {
		return next
	}
	return found
}

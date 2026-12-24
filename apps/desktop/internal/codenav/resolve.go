package codenav

import (
	"path/filepath"
	"strings"
)

// contextLines is how far above a line an import( split over lines is looked for.
const contextLines = 3

func (s *source) before(line0 int) string {
	from := max(0, line0-contextLines)
	parts := make([]string, 0, contextLines)
	for n := from; n < line0; n++ {
		parts = append(parts, s.line(n))
	}
	return strings.Join(parts, "\n")
}

// ResolveImport is where the import or name at a position leads, read off the
// disk: for when no language server is running, or it doesn't know. path is
// the file's own, text what the editor has of it. Nil when nothing is found.
func ResolveImport(projectPath, path, text string, line, column int) *Target {
	src := newSource(text)
	if line < 1 || line > len(src.lines) {
		return nil
	}
	configs := newPathConfigs(projectPath)
	lineText := src.line(line - 1)
	at := byteColumn(lineText, column)
	for _, spec := range importSpecs(lineText, src.before(line-1)) {
		// The quotes around it count as the path too.
		if at < spec.start-1 || at > spec.end+1 {
			continue
		}
		if found := configs.resolve(path, spec.path); found != "" {
			return configs.exportTarget(found, "")
		}
		return nil
	}

	name := wordAt(lineText, at)
	if name == "" {
		return nil
	}
	if b, ok := findBinding(text, name); ok {
		if found := configs.resolve(path, b.specifier); found != "" {
			return configs.exportTarget(found, b.export)
		}
		return nil
	}
	off := declared(src, name, false)
	if off < 0 {
		return nil
	}
	if on, _ := src.place(off); on == line-1 {
		return nil
	}
	return src.target(filepath.Clean(path), off)
}

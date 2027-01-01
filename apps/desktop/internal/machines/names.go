package machines

import (
	"bytes"
	"encoding/json"
	"strings"

	"qterm/internal/project"
)

// What is on a machine goes by names of its own here, so that nothing in the
// app can take it for something on this computer. Ids are unique everywhere
// and stay as they are, but for Home, which every machine has: "home@devbox".
// A path becomes "/@devbox/home/me/api". Both are undone on the way back.

const pathMark = "/@"

// fileURI starts a path as language servers write it, where "@" is escaped.
const fileURI = "file://"

func aboutCode(method string) bool {
	return strings.HasPrefix(method, "Lsp") || strings.HasPrefix(method, "lsp:")
}

// names translates for one machine.
type names struct{ id string }

func (n names) root() string { return pathMark + n.id }
func (n names) home() string { return project.HomeID + "@" + n.id }

// GroupID is the sidebar group a machine's projects are listed under.
func GroupID(machine string) string { return "machine:" + machine }

// path gives a path on the machine its name here.
func (n names) path(p string) string {
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, pathMark) {
		return p
	}
	return n.root() + p
}

// own reports whether s is named as something on the machine, other than by id.
func (n names) own(s string) bool {
	if rest, ok := strings.CutPrefix(s, n.root()); ok {
		return rest == "" || rest[0] == '/'
	}
	if rest, ok := strings.CutPrefix(s, n.home()); ok {
		return rest == "" || rest[0] == ':'
	}
	return false
}

// back is what the machine itself calls s.
func (n names) back(s string) string {
	if rest, ok := strings.CutPrefix(s, fileURI); ok {
		for _, root := range []string{"/%40" + n.id + "/", n.root() + "/"} {
			if inner, ok := strings.CutPrefix(rest, root); ok {
				return fileURI + "/" + inner
			}
		}
		return s
	}
	switch {
	case n.own(s) && s[0] == '/':
		if s = s[len(n.root()):]; s == "" {
			return "/"
		}
		return s
	case n.own(s):
		rest := s[len(n.home()):]
		if strings.HasPrefix(rest, ":") {
			return project.HomeID + ":" + n.back(rest[1:])
		}
		return project.HomeID + rest
	}
	// A checkout: "<project>:<folder>".
	if id, folder, ok := strings.Cut(s, ":"); ok && n.own(folder) && folder[0] == '/' && !strings.ContainsAny(id, " \n/") {
		return id + ":" + n.back(folder)
	}
	return s
}

// backInText undoes names inside what the user wrote, where files they tagged
// are written out. Part of a longer path, as in node_modules/@devbox, is theirs.
func (n names) backInText(s string) string {
	mark := n.root() + "/"
	if !strings.Contains(s, mark) {
		return s
	}
	var out strings.Builder
	for {
		i := strings.Index(s, mark)
		if i < 0 {
			out.WriteString(s)
			return out.String()
		}
		out.WriteString(s[:i])
		if i > 0 && (isWordByte(s[i-1]) || strings.IndexByte("._-~@", s[i-1]) >= 0) {
			out.WriteString(mark[:len(mark)-1])
		}
		s = s[i+len(mark)-1:]
	}
}

func isWordByte(b byte) bool {
	return b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || b >= 0x80
}

// proseCalls take what the user wrote, with what they tagged written into it.
var proseCalls = map[string]bool{
	"ChatSend": true, "ChatSteer": true, "ChatSideSend": true, "SendFirstPrompt": true,
	"SendPromptToSession": true, "ChatProposeSideChange": true, "ChatSetHandoffBrief": true,
	"CreateOrchestrator": true, "SendOrchestratorMessage": true, "PromoteToOrchestrator": true,
	"CreateSchedule": true, "UpdateSchedule": true, "ChatRespondApproval": true,
	"SubmitQuickEntry": true, "SubmitQuickEntryWith": true,
}

// argsBack names a call's arguments as the machine knows them.
func (n names) argsBack(method string, args []json.RawMessage) []json.RawMessage {
	undo := n.back
	if proseCalls[method] {
		undo = func(s string) string { return n.backInText(n.back(s)) }
	}
	out := make([]json.RawMessage, len(args))
	for i, raw := range args {
		out[i] = raw
		if !bytes.Contains(raw, []byte(n.id)) {
			continue
		}
		if v, ok := decode(raw); ok {
			if changed, err := json.Marshal(eachString(v, func(_, s string) string { return undo(s) })); err == nil {
				out[i] = changed
			}
		}
	}
	return out
}

// pathFields hold a path in what the app's calls answer. One inside a project
// is relative there, and is left as it is.
var pathFields = map[string]bool{
	"path": true, "cwd": true, "worktree": true, "dir": true, "filePath": true, "root": true, "worktreePath": true,
	"parent": true, "project": true,
}

// pathCalls answer with paths and nothing around them.
var pathCalls = map[string]bool{"FsResolveExisting": true, "ResolveMentionedFiles": true, "CheckoutAt": true}

// answer gives what is in a machine's answer its name here.
func (n names) answer(method string, raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return raw
	}
	bare, code := pathCalls[method], aboutCode(method)
	if !bare && !code && !mayName(raw) {
		return raw
	}
	v, ok := decode(raw)
	if !ok {
		return raw
	}
	out, err := json.Marshal(eachString(v, func(field, s string) string {
		switch {
		case code && strings.HasPrefix(s, fileURI+"/"):
			return fileURI + "/%40" + n.id + s[len(fileURI):]
		case field == "projectId" && (s == project.HomeID || s == ""):
			return n.home()
		case pathFields[field]:
			return n.path(s)
		case bare && field == "":
			if id, folder, ok := strings.Cut(s, ":"); ok && !strings.HasPrefix(s, "/") {
				return id + ":" + n.path(folder)
			}
			return n.path(s)
		}
		return s
	}))
	if err != nil {
		return raw
	}
	return out
}

// mayName is a quick look for anything answer would change: most of what
// streams from a chat has nothing.
func mayName(raw []byte) bool {
	if bytes.Contains(raw, []byte(`"projectId":"`)) {
		return true
	}
	for field := range pathFields {
		if bytes.Contains(raw, []byte(`"`+field+`":"/`)) {
			return true
		}
	}
	return false
}

func decode(raw []byte) (any, bool) {
	d := json.NewDecoder(bytes.NewReader(raw))
	// Large numbers have to come out as they went in.
	d.UseNumber()
	var v any
	if err := d.Decode(&v); err != nil {
		return nil, false
	}
	return v, true
}

// eachString replaces every string in v, given the field it is under.
func eachString(v any, f func(field, s string) string) any { return walk(v, "", f) }

func walk(v any, field string, f func(field, s string) string) any {
	switch v := v.(type) {
	case string:
		return f(field, v)
	case []any:
		for i := range v {
			v[i] = walk(v[i], field, f)
		}
	case map[string]any:
		for k := range v {
			v[k] = walk(v[k], k, f)
		}
	}
	return v
}

// slug makes a machine's id from its name, none of taken.
func slug(name string, taken func(string) bool) string {
	var b strings.Builder
	for _, r := range strings.ToLower(name) {
		switch {
		case r >= 'a' && r <= 'z' || r >= '0' && r <= '9':
			b.WriteRune(r)
		case b.Len() > 0 && !strings.HasSuffix(b.String(), "-"):
			b.WriteByte('-')
		}
		if b.Len() >= 24 {
			break
		}
	}
	base := strings.Trim(b.String(), "-")
	if base == "" {
		base = "machine"
	}
	id := base
	for i := 2; taken(id); i++ {
		id = base + "-" + itoa(i)
	}
	return id
}

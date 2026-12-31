package acp

import (
	"path"
	"regexp"
	"slices"
	"strings"

	"qterm/internal/agentcli/core"
)

// The app's own review for auto mode, for an agent that runs without one of
// its own (it has none, or doesn't offer it to this account). Like an
// agent's own, it lets routine work through without asking and keeps the
// user's say over what is hard to undo or reaches past the machine: pushes,
// `sudo`, recursive deletes of broad paths, piping a download into a shell,
// publishing and deploying, writes to credentials, version control metadata
// or system folders, and tool server calls that send, delete or merge.

// autoReview reports whether a call can go ahead unasked; false leaves it to
// the user.
func autoReview(raw jsonValue) bool {
	kind := asString(raw["kind"])
	if IsReadOnlyKind(kind) {
		return true
	}
	// Leaving a mode is the user's to agree to.
	if kind == "switch_mode" {
		return false
	}
	item := toToolItem(raw)
	input := asRecord(item.Input)
	switch {
	case item.Name == "Bash":
		// One that doesn't say what it runs is the user's to judge.
		command := asString(input["command"])
		return command != "" && !riskyCommand(command)
	case strings.HasPrefix(item.Name, "mcp__"):
		return !riskyServerTool(item.Name)
	case isEditKind(kind):
		return !slices.ContainsFunc(touchedPaths(raw, input), sensitive)
	}
	// Sub-agents, checklists and the agent's other own tools.
	return true
}

// ── Paths ───────────────────────────────────────────────────────────────────

// sensitivePathRE is what a write or delete should never touch unasked.
var sensitivePathRE = regexp.MustCompile(
	`(^|[\s/'"=])(\.git/|\.git$|\.ssh/|\.aws/|\.gnupg/|\.kube/|\.docker/config|\.netrc|\.npmrc|\.(zshrc|zprofile|bashrc|bash_profile|profile)$|hooks\.json$|\.gemini/|\.claude/settings|\.codex/config)` +
		`|^/(etc|usr|bin|sbin|System|Library|opt|private/etc)/|/Library/(LaunchAgents|LaunchDaemons)/` +
		`|(^|[\s/'"=])\.env(\.[\w-]+)*$`)

// envSampleRE is an env file kept as an example, with nothing secret in it.
var envSampleRE = regexp.MustCompile(`\.env\.(example|sample|template)$`)

func sensitive(p string) bool { return sensitivePathRE.MatchString(p) && !envSampleRE.MatchString(p) }

func touchedPaths(raw, input jsonValue) []string {
	out := []string{firstString(input, pathKeys)}
	for _, loc := range mapRecords(asArray(raw["locations"])) {
		out = append(out, asString(loc["path"]))
	}
	files, _ := input["files"].([]string)
	return append(out, files...)
}

// ── Commands ────────────────────────────────────────────────────────────────

// riskyCommandREs read the whole line: a download run as a script, a private
// key or cloud credential read, destructive SQL.
var riskyCommandREs = []*regexp.Regexp{
	regexp.MustCompile(`\b(curl|wget)\b[^|;&]*\|\s*(sudo\s+)?(sh|bash|zsh|fish|python3?|node|perl|ruby)\b`),
	regexp.MustCompile(`\bid_(rsa|ed25519|ecdsa|dsa)([^\w.]|\.[^p]|$)`),
	regexp.MustCompile(`\.aws/credentials|\.config/gcloud/|\.netrc\b`),
	regexp.MustCompile(`(?i)\b(drop\s+(table|database|schema)|truncate\s+table)\b`),
}

func set(words ...string) map[string]bool {
	out := make(map[string]bool, len(words))
	for _, w := range words {
		out[w] = true
	}
	return out
}

var (
	// A step past the machine or the repo however they're run.
	riskyPrograms = set("sudo", "doas", "su", "mkfs", "dd", "diskutil", "shutdown", "reboot", "halt",
		"launchctl", "scp", "rsync", "ssh")
	// Cloud and cluster CLIs: fine to read with, but a mutating verb asks.
	cloudCLIs = set("aws", "gcloud", "gsutil", "az", "kubectl", "helm", "terraform", "tofu", "pulumi",
		"eksctl", "argocd", "firebase", "vercel", "netlify", "flyctl", "heroku")
	mutatingVerbs = set("apply", "delete", "destroy", "rm", "remove", "terminate", "deploy", "scale", "drain",
		"cordon", "put", "create", "update", "set", "patch", "replace", "rollout", "uninstall", "install",
		"upgrade", "import", "exec", "cp", "mv", "sync", "publish", "release", "promote")
	publishers   = set("npm", "pnpm", "yarn", "bun", "cargo", "gem", "twine", "poetry", "docker", "podman")
	publishVerbs = set("publish", "push", "upload", "release", "unpublish", "deprecate", "owner", "login", "logout")
	ghReadAreas  = set("auth", "secret", "variable", "ssh-key", "gpg-key")
	ghChanges    = set("merge", "close", "delete", "archive", "rename", "edit", "create", "upload", "run",
		"cancel", "rerun", "enable", "disable", "transfer", "lock", "review", "comment", "ready", "reopen",
		"sync", "fork", "deploy")
	// Programs that only run what follows them.
	wrappers = set("env", "command", "exec", "nohup", "time", "xargs", "nice")

	segmentRE    = regexp.MustCompile("\n|;|&&|\\|\\||\\||&|\\$\\(|`|\\(|\\)")
	assignmentRE = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*=`)
	redirectRE   = regexp.MustCompile(`>>?\s*['"]?([^\s'";&|]+)`)
	rawDiskRE    = regexp.MustCompile(`^/dev/(r?disk|sd|nvme)`)
	recursiveRE  = regexp.MustCompile(`^(-[a-zA-Z]*[rR]|--recursive$)`)
	forceCleanRE = regexp.MustCompile(`^-[a-zA-Z]*f`)
	// Anything but a path under the working folder.
	broadTargetRE = regexp.MustCompile(`^(/|~|\$\{?HOME\}?|\.\.?/?(\*|\.\*)?$|\*$|\.\*$|\.\./)`)
	tempTargetRE  = regexp.MustCompile(`^(/tmp/|/private/tmp/|/var/folders/|/private/var/folders/|\$\{?TMPDIR\}?/?)[^\s*.]`)
)

func riskyCommand(command string) bool {
	for _, re := range riskyCommandREs {
		if re.MatchString(command) {
			return true
		}
	}
	for _, m := range redirectRE.FindAllStringSubmatch(command, -1) {
		if sensitive(m[1]) || rawDiskRE.MatchString(m[1]) {
			return true
		}
	}
	// Each simple command of the line, on its own.
	for _, segment := range segmentRE.Split(command, -1) {
		var tokens []string
		for _, token := range strings.Fields(segment) {
			if token = strings.Trim(token, `'"`); token != "" {
				tokens = append(tokens, token)
			}
		}
		if riskyTokens(tokens) {
			return true
		}
	}
	return false
}

func riskyTokens(tokens []string) bool {
	// Past leading `VAR=value` assignments, and wrappers with their flags.
	at, wrapped := 0, false
	for at < len(tokens) && (assignmentRE.MatchString(tokens[at]) || wrappers[tokens[at]] ||
		(wrapped && strings.HasPrefix(tokens[at], "-"))) {
		wrapped = wrapped || wrappers[tokens[at]]
		at++
	}
	if at == len(tokens) {
		return false
	}
	program, args := path.Base(tokens[at]), tokens[at+1:]
	flags, operands := splitArgs(args)
	switch {
	case riskyPrograms[program]:
		return true
	case program == "rm" || program == "rmdir" || program == "unlink" || program == "shred":
		return riskyRemove(flags, operands)
	case program == "mv" || program == "cp" || program == "ln" || program == "tee" || program == "truncate":
		return slices.ContainsFunc(operands, sensitive)
	case program == "chmod" || program == "chown":
		return slices.ContainsFunc(flags, recursiveRE.MatchString) && slices.ContainsFunc(operands, broadTarget)
	case program == "find":
		return slices.Contains(flags, "-delete") && slices.ContainsFunc(operands, broadTarget)
	case program == "kill":
		return slices.Contains(args, "-1")
	case program == "git":
		return riskyGit(args)
	case program == "gh":
		return riskyGh(args, operands)
	case cloudCLIs[program]:
		return slices.ContainsFunc(args, func(a string) bool { return mutatingVerbs[a] })
	case publishers[program]:
		return slices.ContainsFunc(args, func(a string) bool { return publishVerbs[a] })
	}
	return false
}

func splitArgs(args []string) (flags, operands []string) {
	for _, a := range args {
		if strings.HasPrefix(a, "-") {
			flags = append(flags, a)
		} else {
			operands = append(operands, a)
		}
	}
	return flags, operands
}

func broadTarget(target string) bool {
	return broadTargetRE.MatchString(target) && (!tempTargetRE.MatchString(target) || strings.Contains(target, ".."))
}

func riskyRemove(flags, targets []string) bool {
	return slices.ContainsFunc(targets, sensitive) ||
		(slices.ContainsFunc(flags, recursiveRE.MatchString) && slices.ContainsFunc(targets, broadTarget))
}

func riskyGit(args []string) bool {
	// Past `-C <dir>` and `-c key=value`.
	at := 0
	for at < len(args) && strings.HasPrefix(args[at], "-") {
		if args[at] == "-C" || args[at] == "-c" {
			at++
		}
		at++
	}
	if at >= len(args) {
		return false
	}
	rest := args[at+1:]
	has := func(flags ...string) bool {
		return slices.ContainsFunc(rest, func(a string) bool { return slices.Contains(flags, a) })
	}
	switch args[at] {
	// Anything leaving the machine is the user's call.
	case "push", "filter-branch", "filter-repo", "update-ref":
		return true
	case "reset":
		return has("--hard", "--merge", "--keep")
	case "clean":
		return has("--force") || slices.ContainsFunc(rest, forceCleanRE.MatchString)
	// Throwing away uncommitted work; unstaging is fine.
	case "checkout":
		return has("--", ".", "-f", "--force") && !has("-b", "-B")
	case "switch":
		return has("-f", "--force", "--discard-changes")
	case "restore":
		return !has("--staged", "-S") || has("--worktree", "-W")
	// `-d` refuses to drop unmerged work; these don't.
	case "branch":
		return has("-D", "--force", "-f", "-M")
	case "stash":
		return has("drop", "clear")
	case "worktree":
		return has("remove", "prune") && has("--force", "-f")
	case "reflog":
		return has("expire", "delete")
	case "tag":
		return has("-d", "--delete", "-f", "--force")
	case "remote":
		return has("remove", "rm", "set-url")
	case "config":
		return has("--global", "--system")
	}
	return false
}

func riskyGh(args, operands []string) bool {
	area, action := "", ""
	if len(operands) > 0 {
		area = operands[0]
	}
	if len(operands) > 1 {
		action = operands[1]
	}
	if area == "api" {
		return ghWrites(args)
	}
	if ghReadAreas[area] {
		return action != "list" && action != "status"
	}
	return ghChanges[action]
}

// ghWrites reports whether a `gh api` call does more than read: its method
// says so, or it sends fields, which makes it a POST.
func ghWrites(args []string) bool {
	for i, a := range args {
		method, given := strings.CutPrefix(a, "--method=")
		if !given && (a == "-X" || a == "--method") && i+1 < len(args) {
			method, given = args[i+1], true
		}
		if given {
			return !strings.EqualFold(method, "GET")
		}
	}
	return slices.ContainsFunc(args, func(a string) bool {
		return a == "-f" || a == "-F" || a == "--field" || a == "--raw-field" || a == "--input"
	})
}

// ── Tool servers ────────────────────────────────────────────────────────────

var (
	// A tool whose name says it changes something outside the project.
	riskyVerbs = set("delete", "remove", "destroy", "drop", "purge", "trash", "send", "post", "publish", "merge",
		"transfer", "pay", "deploy", "reply", "forward", "share", "invite", "revoke", "close", "archive",
		"unshare", "uninstall", "write", "update", "create", "edit", "move", "rename", "label", "submit",
		"approve", "reject", "transition", "execute", "run", "apply", "add", "set", "upload", "certify",
		"schedule", "respond", "mark")
	// The app's own tools: everything but what ends someone's work, drives
	// the mouse and keyboard, or changes a bot, schedule or extension.
	riskyAppToolRE = regexp.MustCompile(
		`^(close_|remove_|delete_|interrupt_|computer_(click|drag|key|type|set_value|scroll|open_app)` +
			`|write_terminal|clear_input|app_extension_install|create_bot|update_bot|bot_cancel_job` +
			`|update_schedule|cancel_schedule_run|automations_(delete|update|cancel)|team_(dismiss|finish|interrupt))`)
	camelRE = regexp.MustCompile(`([a-z0-9])([A-Z])`)
)

func riskyServerTool(name string) bool {
	parts := append(strings.SplitN(name, "__", 3), "", "")
	server, tool := parts[1], parts[2]
	if server == core.PluginName {
		return riskyAppToolRE.MatchString(tool)
	}
	// snake_case, kebab-case and camelCase names alike.
	words := strings.ToLower(strings.ReplaceAll(camelRE.ReplaceAllString(tool, "${1}_$2"), "-", "_"))
	return slices.ContainsFunc(strings.Split(words, "_"), func(w string) bool { return riskyVerbs[w] })
}

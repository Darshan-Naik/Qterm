package acp

import (
	"regexp"
	"strings"

	"qterm/internal/agentcli/core"
)

// The app's own review for `auto` mode, for an agent that runs without its
// own auto mode (it has none, or doesn't offer it to this account). Like an
// agent's own auto mode, it lets routine work through without asking and
// keeps the user's say over what is hard to undo or reaches past the
// machine: pushes, `sudo`, recursive deletes of broad or absolute paths,
// piping a download into a shell, publishing and deploying, writes to
// credentials, VCS metadata or system folders, and tool-server calls that
// send, delete or merge.
//
// autoReview is true when the call can go ahead unasked; false leaves it to
// the user.

// Paths a write or delete should never touch unasked. `.env` files are
// checked apart (sensitiveEnvRE), since templates beside them are fine.
var sensitivePathRE = regexp.MustCompile(
	`(^|[\s/'"=])(\.git/|\.git$|\.ssh/|\.aws/|\.gnupg/|\.kube/|\.docker/config|\.netrc|\.npmrc|\.(zshrc|zprofile|bashrc|bash_profile|profile)$|hooks\.json$|\.gemini/|\.claude/settings|\.codex/config)` +
		`|^/(etc|usr|bin|sbin|System|Library|opt|private/etc)/` +
		`|/Library/(LaunchAgents|LaunchDaemons)/`)
var sensitiveEnvRE = regexp.MustCompile(`(?:^|[\s/'"=])\.env((?:\.[\w-]+)?)$`)
var envTemplateRE = regexp.MustCompile(`^\.(example|sample|template)`)

func sensitivePath(path string) bool {
	if sensitivePathRE.MatchString(path) {
		return true
	}
	m := sensitiveEnvRE.FindStringSubmatch(path)
	return m != nil && !envTemplateRE.MatchString(m[1])
}

// Whole-command patterns: a download run as a script, a cloud credential
// read, destructive SQL. Private keys are checked apart (readsPrivateKey).
var riskyCommandREs = []*regexp.Regexp{
	regexp.MustCompile(`\b(curl|wget)\b[^|;&]*\|\s*(sudo\s+)?(sh|bash|zsh|fish|python3?|node|perl|ruby)\b`),
	regexp.MustCompile(`\.aws/credentials|\.config/gcloud/|\.netrc\b`),
	regexp.MustCompile(`(?i)\b(drop\s+(table|database|schema)|truncate\s+table)\b`),
}

var privateKeyRE = regexp.MustCompile(`\bid_(rsa|ed25519|ecdsa|dsa)\b`)

// A private key named anywhere in the line; its `.pub` half is fine.
func readsPrivateKey(command string) bool {
	for _, loc := range privateKeyRE.FindAllStringIndex(command, -1) {
		if !strings.HasPrefix(command[loc[1]:], ".pub") {
			return true
		}
	}
	return false
}

// Programs that are a step past the machine or the repo however they're run.
var riskyPrograms = setOf(
	"sudo", "doas", "su", "mkfs", "dd", "diskutil", "shutdown", "reboot", "halt",
	"launchctl", "scp", "rsync", "ssh",
)

// Cloud and cluster CLIs: fine to read with, but a mutating verb asks.
var cloudCLIs = setOf(
	"aws", "gcloud", "gsutil", "az", "kubectl", "helm", "terraform", "tofu", "pulumi",
	"eksctl", "argocd", "firebase", "vercel", "netlify", "flyctl", "heroku",
)
var mutatingVerbRE = regexp.MustCompile(`^(apply|delete|destroy|rm|remove|terminate|deploy|scale|drain|cordon|put|create|update|set|patch|replace|rollout|uninstall|install|upgrade|import|exec|cp|mv|sync|publish|release|promote)$`)

var publishers = setOf("npm", "pnpm", "yarn", "bun", "cargo", "gem", "twine", "poetry", "docker", "podman")
var publishVerbRE = regexp.MustCompile(`^(publish|push|upload|release|unpublish|deprecate|owner|login|logout)$`)

// A tool server's tool whose name says it changes something outside the
// project: sends, deletes, merges, creates or edits a record.
var riskyMCPVerbRE = regexp.MustCompile(`(^|_)(delete|remove|destroy|drop|purge|trash|send|post|publish|merge|transfer|pay|deploy|reply|forward|share|invite|revoke|close|archive|unshare|uninstall|write|update|create|edit|move|rename|label|submit|approve|reject|transition|execute|run|apply|add|set|upload|certify|schedule|respond|mark)(_|$)`)

// The app's own control tools: everything but what ends someone's work,
// drives the mouse and keyboard, or changes a bot or extension.
var riskyControlToolRE = regexp.MustCompile(`^(close_|remove_|delete_|interrupt_|computer_(click|drag|key|type|set_value|scroll|open_app)|write_terminal|app_extension_install|create_bot|update_bot|update_automation)`)

var camelRE = regexp.MustCompile(`([a-z0-9])([A-Z])`)

// snake_case, kebab-case and camelCase names alike.
func toolWords(name string) string {
	return strings.ToLower(strings.ReplaceAll(camelRE.ReplaceAllString(name, "${1}_${2}"), "-", "_"))
}

var segmentSplitRE = regexp.MustCompile("\n|;|&&|\\|\\||\\||&|\\$\\(|`|\\(|\\)")

// Split a shell line into its simple commands.
func segmentsOf(command string) [][]string {
	var segments [][]string
	for _, segment := range segmentSplitRE.Split(command, -1) {
		var tokens []string
		for _, token := range strings.Fields(segment) {
			if strings.HasPrefix(token, `"`) || strings.HasPrefix(token, `'`) {
				token = token[1:]
			}
			if strings.HasSuffix(token, `"`) || strings.HasSuffix(token, `'`) {
				token = token[:len(token)-1]
			}
			if token != "" {
				tokens = append(tokens, token)
			}
		}
		if len(tokens) > 0 {
			segments = append(segments, tokens)
		}
	}
	return segments
}

var assignmentRE = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*=`)
var wrappers = setOf("env", "command", "exec", "nohup", "time", "xargs", "nice")

// Past leading `VAR=value` assignments and wrappers that only run what follows.
func programIndex(tokens []string) int {
	at := 0
	for at < len(tokens) {
		token := tokens[at]
		_, wrapper := wrappers[token]
		xargsFlag := at > 0 && tokens[at-1] == "xargs" && strings.HasPrefix(token, "-")
		if !assignmentRE.MatchString(token) && !wrapper && !xargsFlag {
			break
		}
		at++
	}
	return at
}

func flagsOf(args []string) []string {
	var out []string
	for _, arg := range args {
		if strings.HasPrefix(arg, "-") {
			out = append(out, arg)
		}
	}
	return out
}

func operandsOf(args []string) []string {
	var out []string
	for _, arg := range args {
		if !strings.HasPrefix(arg, "-") {
			out = append(out, arg)
		}
	}
	return out
}

func hasAny(args []string, wanted ...string) bool {
	for _, arg := range args {
		for _, w := range wanted {
			if arg == w {
				return true
			}
		}
	}
	return false
}

func anyMatch(values []string, test func(string) bool) bool {
	for _, v := range values {
		if test(v) {
			return true
		}
	}
	return false
}

// `rm -rf` of anything but a path under the working folder.
var broadTargetRE = regexp.MustCompile(`^(/|~|\$\{?HOME\}?|\.\.?/?(\*|\.\*)?$|\*$|\.\*$|\.\./)`)
var tempTargetRE = regexp.MustCompile(`^(/tmp/|/private/tmp/|/var/folders/|/private/var/folders/|\$\{?TMPDIR\}?/?)\S`)
var recursiveFlagRE = regexp.MustCompile(`^-[a-zA-Z]*[rR]`)
var forceFlagRE = regexp.MustCompile(`^-[a-zA-Z]*f`)

func riskyRemove(args []string) bool {
	recursive := anyMatch(flagsOf(args), func(flag string) bool {
		return recursiveFlagRE.MatchString(flag) || flag == "--recursive"
	})
	targets := operandsOf(args)
	return anyMatch(targets, sensitivePath) ||
		(recursive && anyMatch(targets, func(target string) bool {
			return broadTargetRE.MatchString(target) && !tempTargetRE.MatchString(target)
		}))
}

func riskyGit(args []string) bool {
	// Past `-C <dir>` / `-c key=value`.
	at := 0
	for at < len(args) && strings.HasPrefix(args[at], "-") {
		if args[at] == "-C" || args[at] == "-c" {
			at += 2
		} else {
			at++
		}
	}
	sub := ""
	var rest []string
	if at < len(args) {
		sub = args[at]
		rest = args[at+1:]
	}
	has := func(flags ...string) bool { return hasAny(rest, flags...) }
	switch sub {
	// Anything leaving the machine is the user's call.
	case "push":
		return true
	case "reset":
		return has("--hard", "--merge", "--keep")
	case "clean":
		return anyMatch(flagsOf(rest), func(flag string) bool {
			return forceFlagRE.MatchString(flag) || flag == "--force"
		})
	// Throwing away uncommitted work; unstaging is fine.
	case "checkout":
		return has("--", ".", "-f", "--force") && !has("-b", "-B")
	case "restore":
		return !has("--staged", "-S") || has("--worktree", "-W")
	// `-d` refuses to drop unmerged work; these don't.
	case "branch":
		return has("-D", "--force", "-f", "-M")
	case "stash":
		return has("drop", "clear")
	case "worktree":
		return has("remove", "prune") && has("--force", "-f")
	case "filter-branch", "filter-repo", "update-ref":
		return true
	case "reflog":
		return has("expire", "delete")
	case "tag":
		return has("-d", "--delete", "-f", "--force")
	case "remote":
		return has("remove", "rm", "set-url")
	case "config":
		return has("--global", "--system")
	default:
		return false
	}
}

var ghRiskyActionRE = regexp.MustCompile(`^(merge|close|delete|archive|rename|edit|create|upload|run|cancel|rerun|enable|disable|transfer|lock|review|comment|ready|reopen|sync|fork|deploy)$`)

func riskyGh(args []string) bool {
	operands := operandsOf(args)
	area, action := "", ""
	if len(operands) > 0 {
		area = operands[0]
	}
	if len(operands) > 1 {
		action = operands[1]
	}
	switch area {
	case "api":
		for i, arg := range args {
			if arg == "-X" || arg == "--method" {
				method := ""
				if i+1 < len(args) {
					method = args[i+1]
				}
				return strings.ToUpper(method) != "GET"
			}
		}
		return false
	case "auth", "secret", "variable", "ssh-key", "gpg-key":
		return action != "list" && action != "status"
	}
	return ghRiskyActionRE.MatchString(action)
}

func riskySegment(tokens []string) bool {
	at := programIndex(tokens)
	if at >= len(tokens) {
		return false
	}
	program := tokens[at]
	if i := strings.LastIndexByte(program, '/'); i >= 0 {
		program = program[i+1:]
	}
	if program == "" {
		return false
	}
	args := tokens[at+1:]
	if _, ok := riskyPrograms[program]; ok {
		return true
	}
	switch program {
	case "rm", "rmdir", "unlink", "shred":
		return riskyRemove(args)
	case "mv", "cp", "ln", "tee", "truncate":
		return anyMatch(operandsOf(args), sensitivePath)
	case "chmod", "chown":
		if anyMatch(flagsOf(args), func(flag string) bool { return strings.Contains(flag, "R") }) {
			return anyMatch(operandsOf(args), broadTargetRE.MatchString)
		}
		return false
	case "kill":
		return hasAny(args, "-1")
	case "git":
		return riskyGit(args)
	case "gh":
		return riskyGh(args)
	}
	if _, ok := cloudCLIs[program]; ok {
		return anyMatch(args, mutatingVerbRE.MatchString)
	}
	if _, ok := publishers[program]; ok {
		return anyMatch(args, publishVerbRE.MatchString)
	}
	return false
}

var redirectRE = regexp.MustCompile(`>>?\s*['"]?([^\s'";&|]+)`)
var rawDiskRE = regexp.MustCompile(`^/dev/(r?disk|sd|nvme)`)

// A redirect into a path that must not be written unasked.
func riskyRedirect(command string) bool {
	for _, m := range redirectRE.FindAllStringSubmatch(command, -1) {
		if sensitivePath(m[1]) || rawDiskRE.MatchString(m[1]) {
			return true
		}
	}
	return false
}

// riskyCommand reports whether a shell line needs the user's say in auto mode.
func riskyCommand(command string) bool {
	for _, re := range riskyCommandREs {
		if re.MatchString(command) {
			return true
		}
	}
	if readsPrivateKey(command) || riskyRedirect(command) {
		return true
	}
	for _, segment := range segmentsOf(command) {
		if riskySegment(segment) {
			return true
		}
	}
	return false
}

// The files a call names: where it says it works, and its input's path fields.
func pathsOf(raw, input jsonValue) []string {
	var paths []string
	for _, loc := range asArray(raw["locations"]) {
		if p := asString(asRecord(loc)["path"]); p != "" {
			paths = append(paths, p)
		}
	}
	for _, key := range pathKeys {
		if p := asString(input[key]); p != "" {
			paths = append(paths, p)
		}
	}
	for _, f := range asArray(input["files"]) {
		if p := asString(f); p != "" {
			paths = append(paths, p)
		}
	}
	return paths
}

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
	input := asRecord(raw["rawInput"])
	if item.Name == "Bash" {
		return !riskyCommand(item.Summary)
	}
	if strings.HasPrefix(item.Name, "mcp__") {
		parts := strings.SplitN(item.Name, "__", 3)
		server, tool := "", ""
		if len(parts) > 1 {
			server = parts[1]
		}
		if len(parts) > 2 {
			tool = parts[2]
		}
		if server == core.PluginName {
			return !riskyControlToolRE.MatchString(tool)
		}
		return !riskyMCPVerbRE.MatchString(toolWords(tool))
	}
	if kind == "edit" || kind == "delete" || kind == "move" {
		return !anyMatch(pathsOf(raw, input), sensitivePath)
	}
	// Sub-agents, checklists and the agent's other own tools.
	return true
}

func setOf(values ...string) map[string]struct{} {
	out := make(map[string]struct{}, len(values))
	for _, v := range values {
		out[v] = struct{}{}
	}
	return out
}

// Package shellint starts the user's shell with prompt and command marks
// (OSC 133) added, on top of their own startup files.
package shellint

import (
	"os"
	"path/filepath"
	"strings"
)

const osc133Sh = `# Qterm OSC 133 marks (prompt / command / done). Sourced from the wrapper rc.
__qterm_precmd() {
  local __qterm_status=${1:-$?}
  printf '\033]133;D;%s\007' "$__qterm_status"
  printf '\033]133;A\007'
  return $__qterm_status
}
__qterm_preexec() {
  printf '\033]133;C\007'
}
`

// bash takes --rcfile only without --login, so a login shell's files are
// read here, in the order bash would.
const bashRc = `if [ -f /etc/profile ]; then
  . /etc/profile
fi
if [ -f "$HOME/.bash_profile" ]; then
  . "$HOME/.bash_profile"
elif [ -f "$HOME/.bash_login" ]; then
  . "$HOME/.bash_login"
elif [ -f "$HOME/.profile" ]; then
  . "$HOME/.profile"
elif [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi
` + osc133Sh + `
# Set only while the shell waits at a prompt, so the DEBUG trap doesn't take
# the prompt's own commands for the user's.
__qterm_at_prompt=
__qterm_status=0
__qterm_bash_preexec() {
  [ -n "$COMP_LINE" ] && return
  [ -z "$__qterm_at_prompt" ] && return
  case "$BASH_COMMAND" in __qterm_*) return ;; esac
  __qterm_at_prompt=
  __qterm_preexec
}
__qterm_bash_begin() {
  __qterm_status=$?
  __qterm_at_prompt=
  return $__qterm_status
}
__qterm_bash_end() {
  __qterm_precmd "$__qterm_status"
  __qterm_at_prompt=1
}
case ";${PROMPT_COMMAND-};" in
  *__qterm_bash_begin*) ;;
  *)
    __qterm_user_prompt="${PROMPT_COMMAND-}"
    while case "$__qterm_user_prompt" in *';'|*' ') true ;; *) false ;; esac; do
      __qterm_user_prompt="${__qterm_user_prompt%?}"
    done
    PROMPT_COMMAND="__qterm_bash_begin${__qterm_user_prompt:+;$__qterm_user_prompt};__qterm_bash_end"
    unset __qterm_user_prompt
    ;;
esac
trap '__qterm_bash_preexec' DEBUG
`

const zshInt = osc133Sh + `
autoload -Uz add-zsh-hook 2>/dev/null || true
add-zsh-hook precmd __qterm_precmd 2>/dev/null || true
add-zsh-hook preexec __qterm_preexec 2>/dev/null || true
`

// Each wrapper runs the user's file as if zsh had found it itself: with their
// ZDOTDIR, which a file (usually .zshenv) may also move. Ours is put back
// after it so zsh comes here for the next one too.
func zshWrapper(name string) string {
	return `if [[ -z "$QTERM_USER_ZDOTDIR" ]]; then QTERM_USER_ZDOTDIR="$HOME"; fi
ZDOTDIR="$QTERM_USER_ZDOTDIR"
if [[ -f "$ZDOTDIR/` + name + `" ]]; then
  . "$ZDOTDIR/` + name + `"
fi
QTERM_USER_ZDOTDIR="${ZDOTDIR:-$HOME}"
`
}

const (
	zshRestore = `ZDOTDIR="$QTERM_SHELLINT/zdot"
`
	// The system's zshrc runs before ours and names the history file after
	// ZDOTDIR, which would leave the user's history behind.
	zshHistory = `if [[ "$HISTFILE" == "$QTERM_SHELLINT/zdot/"* ]]; then
  HISTFILE="${QTERM_USER_ZDOTDIR:-$HOME}/.zsh_history"
fi
`
	// The last file read hands the user's ZDOTDIR to everything the shell starts.
	zshFinish = `. "$QTERM_SHELLINT/zsh.zsh"
if [[ "$QTERM_USER_ZDOTDIR" == "$HOME" ]]; then unset ZDOTDIR; else export ZDOTDIR; fi
unset QTERM_SHELLINT QTERM_USER_ZDOTDIR
`
)

func shellFiles() map[string]string {
	return map[string]string{
		"bash.rc": bashRc,
		"zsh.zsh": zshInt,
		// A shell that isn't interactive (a script run through a copy of our
		// environment) reads nothing after .zshenv.
		"zdot/.zshenv":   zshWrapper(".zshenv") + "if [[ -o interactive ]]; then\n  " + zshRestore + "else\n  unset QTERM_SHELLINT QTERM_USER_ZDOTDIR\nfi\n",
		"zdot/.zprofile": zshWrapper(".zprofile") + zshRestore,
		"zdot/.zshrc":    zshHistory + zshWrapper(".zshrc") + "if [[ -o login ]]; then\n  " + zshRestore + "else\n  " + strings.ReplaceAll(strings.TrimSuffix(zshFinish, "\n"), "\n", "\n  ") + "\nfi\n",
		"zdot/.zlogin":   zshWrapper(".zlogin") + zshFinish,
	}
}

// Install writes wrapper rc files under dir (typically <datadir>/shellint).
func Install(dir string) error {
	if err := os.MkdirAll(filepath.Join(dir, "zdot"), 0o755); err != nil {
		return err
	}
	for name, body := range shellFiles() {
		if err := os.WriteFile(filepath.Join(dir, filepath.FromSlash(name)), []byte(body), 0o644); err != nil {
			return err
		}
	}
	return nil
}

// Wrap returns the argv and env that start shell as a login shell (what a
// terminal starts on macOS) with the OSC 133 hooks added where we have them.
func Wrap(shell, integDir, home string) (args, extraEnv []string) {
	if shell == "" {
		return nil, nil
	}
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	base := strings.TrimSuffix(strings.ToLower(filepath.Base(shell)), ".exe")
	switch base {
	case "zsh":
		if integDir == "" {
			return []string{"-l"}, nil
		}
		userZdot := os.Getenv("ZDOTDIR")
		if userZdot == "" {
			userZdot = home
		}
		return []string{"-l"}, []string{
			"QTERM_SHELLINT=" + integDir,
			"QTERM_USER_ZDOTDIR=" + userZdot,
			"ZDOTDIR=" + filepath.Join(integDir, "zdot"),
		}
	case "bash":
		if integDir == "" {
			return []string{"-l"}, nil
		}
		return []string{"--rcfile", filepath.Join(integDir, "bash.rc")}, nil
	case "sh", "dash", "ksh", "fish":
		return []string{"-l"}, nil
	default:
		return nil, nil
	}
}

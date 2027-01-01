package machines

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"qterm/internal/hostlink"
)

// kindOf reads `uname -sm` as the host binaries are named.
func kindOf(uname string) (string, error) {
	words := strings.Fields(uname)
	if len(words) != 2 {
		return "", errors.New("Couldn't tell what kind of machine this is.")
	}
	system := strings.ToLower(words[0])
	arch, ok := map[string]string{"x86_64": "amd64", "amd64": "amd64", "aarch64": "arm64", "arm64": "arm64"}[words[1]]
	if (system != "linux" && system != "darwin") || !ok {
		return "", &Refused{Message: fmt.Sprintf("Qterm can't run on this kind of machine yet (%s %s). It needs Linux or macOS on a 64-bit Intel or ARM processor.", words[0], words[1])}
	}
	return system + "-" + arch, nil
}

const unameMark = "qterm-uname "

// install puts this app's host on the machine, beside one that may be running:
// that one goes on as it is until it is stopped.
func (s shell) install(ctx context.Context, address string, hosts *Hosts) error {
	said, err := s.run(ctx, address, `echo "`+unameMark+`$(uname -sm)"`, nil)
	if err != nil {
		return err
	}
	// A login script may have printed around it.
	_, after, _ := strings.Cut(said, unameMark)
	uname, _, _ := strings.Cut(after, "\n")
	kind, err := kindOf(uname)
	if err != nil {
		return err
	}
	raw, err := hosts.open(ctx, kind)
	if err != nil {
		return err
	}
	build := hostlink.BuildOf(bytes.NewReader(raw))
	// Checked by running it: that it came over whole, and that the machine
	// lets programs run from there.
	script := fmt.Sprintf(`set -e
d="$HOME/%s"; mkdir -p "$d"; chmod 700 "$d"
t="$d/qterm-host.$$"; trap 'rm -f "$t"' EXIT
cat > "$t"; chmod 700 "$t"
case "$("$t" version)" in *%s) ;; *) echo "The copy on the machine doesn't run." >&2; exit 1;; esac
mv -f "$t" "$d/qterm-host"`, remoteDir, build)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	_, err = s.run(ctx, address, script, bytes.NewReader(raw), "-C")
	return err
}

// stop ends the machine's host and every session in it.
func (s shell) stop(ctx context.Context, address string) error {
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	_, err := s.run(ctx, address, fmt.Sprintf(`h="$HOME/%s/qterm-host"; [ ! -x "$h" ] || "$h" stop`, remoteDir), nil)
	return err
}

// uninstall stops the host and takes its program off the machine. What its
// sessions left (their chats, the projects' files) stays.
func (s shell) uninstall(ctx context.Context, address string) error {
	if err := s.stop(ctx, address); err != nil {
		return err
	}
	_, err := s.run(ctx, address, fmt.Sprintf(`rm -f "$HOME/%s/qterm-host"; rmdir "$HOME/%s" 2>/dev/null || true`, remoteDir, remoteDir), nil)
	return err
}

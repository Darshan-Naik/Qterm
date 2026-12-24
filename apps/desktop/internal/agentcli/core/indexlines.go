package core

import (
	"bytes"
	"fmt"
	"os"
)

// DropIndexLines rewrites an append-only index without a conversation's lines,
// only if nothing was appended meanwhile.
func DropIndexLines(path, sessionID string) bool {
	needle := []byte(sessionID)
	for attempt := 0; attempt < 3; attempt++ {
		before, err := os.Stat(path)
		if err != nil {
			return false
		}
		data, err := os.ReadFile(path)
		if err != nil || !bytes.Contains(data, needle) {
			return false
		}
		lines := bytes.Split(data, []byte("\n"))
		kept := make([][]byte, 0, len(lines))
		for _, line := range lines {
			if !bytes.Contains(line, needle) {
				kept = append(kept, line)
			}
		}
		tmp := fmt.Sprintf("%s.%d.tmp", path, os.Getpid())
		if err := os.WriteFile(tmp, bytes.Join(kept, []byte("\n")), before.Mode().Perm()); err != nil {
			_ = os.Remove(tmp)
			return false
		}
		if st, err := os.Stat(path); err != nil || st.Size() != int64(len(data)) {
			_ = os.Remove(tmp)
			continue
		}
		if err := os.Rename(tmp, path); err != nil {
			_ = os.Remove(tmp)
			return false
		}
		return true
	}
	return false
}

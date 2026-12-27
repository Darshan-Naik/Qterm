package core

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"strings"
)

const transcriptTitleTailBytes = 256 * 1024

// LastTranscriptTitleFromJSONL returns the freshest title Claude wrote to the
// tail of a session transcript: `custom-title` (explicit user rename) outranks
// `ai-title` (agent-generated summary).
func LastTranscriptTitleFromJSONL(path string) (title string, isUser bool) {
	return LastTranscriptTitle(path, transcriptTitleTailBytes)
}

// LastTranscriptTitle is LastTranscriptTitleFromJSONL over the last tail bytes.
func LastTranscriptTitle(path string, tail int64) (title string, isUser bool) {
	path = strings.TrimSpace(path)
	if path == "" {
		return "", false
	}
	f, err := os.Open(path)
	if err != nil {
		return "", false
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.Size() == 0 {
		return "", false
	}
	size := info.Size()
	start := int64(0)
	if size > tail {
		start = size - tail
	}
	if start > 0 {
		if _, err := f.Seek(start, io.SeekStart); err != nil {
			return "", false
		}
	}
	buf, err := io.ReadAll(f)
	if err != nil || len(buf) == 0 {
		return "", false
	}
	lines := bytes.Split(buf, []byte{'\n'})
	if start > 0 && len(lines) > 0 {
		// Drop partial leading line when seeking mid-file.
		lines = lines[1:]
	}

	var aiTitle string
	for i := len(lines) - 1; i >= 0; i-- {
		line := lines[i]
		if len(line) == 0 {
			continue
		}
		if !bytes.Contains(line, []byte(`"customTitle"`)) && !bytes.Contains(line, []byte(`"aiTitle"`)) {
			continue
		}
		var row struct {
			Type        string `json:"type"`
			CustomTitle string `json:"customTitle"`
			AITitle     string `json:"aiTitle"`
		}
		if json.Unmarshal(line, &row) != nil {
			continue
		}
		if row.Type == "custom-title" {
			if t := strings.TrimSpace(row.CustomTitle); t != "" {
				return t, true
			}
		}
		if aiTitle == "" && row.Type == "ai-title" {
			if t := strings.TrimSpace(row.AITitle); t != "" {
				aiTitle = t
			}
		}
	}
	if aiTitle != "" {
		return aiTitle, false
	}
	return "", false
}

// LastCustomTitleFromJSONL returns the last Claude `custom-title` record in a
// session transcript. Bare `/rename` writes this after generating a name from
// conversation context — it is not in the UserPromptSubmit payload.
func LastCustomTitleFromJSONL(path string) string {
	path = strings.TrimSpace(path)
	if path == "" {
		return ""
	}
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()

	var title string
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := sc.Bytes()
		if len(line) == 0 {
			continue
		}
		var row struct {
			Type        string `json:"type"`
			CustomTitle string `json:"customTitle"`
		}
		if json.Unmarshal(line, &row) != nil {
			continue
		}
		if row.Type != "custom-title" {
			continue
		}
		if t := strings.TrimSpace(row.CustomTitle); t != "" {
			title = t
		}
	}
	return title
}

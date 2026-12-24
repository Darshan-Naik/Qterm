package fsx

import (
	"encoding/base64"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// maxMediaBytes caps what the viewer pulls over the bridge in one read. Past
// it the viewer offers to open the file outside the app instead.
const maxMediaBytes = 48 * 1024 * 1024

// MediaRead is a binary file for the in-app viewer: its type and base64 bytes.
type MediaRead struct {
	Path  string `json:"path"`
	Mime  string `json:"mime"`
	Size  int64  `json:"size"`
	Data  string `json:"data,omitempty"`
	Error string `json:"error,omitempty"`
	// TooLarge is set instead of Data when the file is over the cap.
	TooLarge bool `json:"tooLarge,omitempty"`
}

func ReadMedia(projectPath, relPath string) MediaRead {
	abs, ok := AbsInProject(projectPath, relPath)
	if !ok {
		return MediaRead{Path: relPath, Error: "Path is outside the project root"}
	}
	return readMedia(relPath, abs)
}

func ReadMediaAbsolute(rawPath string) MediaRead {
	abs := ExpandHome(rawPath)
	return readMedia(abs, abs)
}

func readMedia(display, abs string) MediaRead {
	st, err := os.Stat(abs)
	if err != nil {
		return MediaRead{Path: display, Error: err.Error()}
	}
	if st.IsDir() {
		return MediaRead{Path: display, Error: "Path is a directory"}
	}
	out := MediaRead{Path: display, Size: st.Size()}
	if st.Size() > maxMediaBytes {
		out.Mime = mimeFor(abs, nil)
		out.TooLarge = true
		return out
	}
	buf, err := os.ReadFile(abs)
	if err != nil {
		return MediaRead{Path: display, Error: err.Error()}
	}
	out.Mime = mimeFor(abs, buf)
	out.Data = base64.StdEncoding.EncodeToString(buf)
	return out
}

// mediaTypes are the ones the system's own table gets wrong or may not have.
var mediaTypes = map[string]string{
	".svg":  "image/svg+xml",
	".avif": "image/avif",
	".webp": "image/webp",
	".mov":  "video/quicktime",
	".m4v":  "video/mp4",
	".ogv":  "video/ogg",
	".m4a":  "audio/mp4",
	".aac":  "audio/aac",
	".flac": "audio/flac",
	".oga":  "audio/ogg",
	".ogg":  "audio/ogg",
	".opus": "audio/ogg",
	".pdf":  "application/pdf",
}

// mimeFor prefers the extension (sniffing can't tell an SVG or a .mov apart)
// and falls back to the content.
func mimeFor(abs string, buf []byte) string {
	ext := strings.ToLower(filepath.Ext(abs))
	if t := mediaTypes[ext]; t != "" {
		return t
	}
	if t := mime.TypeByExtension(ext); t != "" {
		if i := strings.IndexByte(t, ';'); i >= 0 {
			t = t[:i]
		}
		return t
	}
	if len(buf) > 0 {
		return http.DetectContentType(buf)
	}
	return "application/octet-stream"
}

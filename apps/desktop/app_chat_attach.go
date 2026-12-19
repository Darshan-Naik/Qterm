package main

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"qterm/internal/chat"
	"qterm/internal/chatimage"
	"qterm/internal/fsx"
)

// Past these the agents refuse an attachment outright.
const (
	maxImageAttachmentBytes = 5 << 20
	maxPDFAttachmentBytes   = 20 << 20
)

var attachmentTypes = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".webp": "image/webp",
	".pdf":  chat.MediaTypePDF,
}

// ChatPickFiles asks for files to go with a chat message. Empty when the
// user cancels.
func (a *App) ChatPickFiles() ([]string, error) {
	if a == nil || a.app == nil {
		return []string{}, nil
	}
	dialog := a.app.Dialog.OpenFile()
	dialog.SetTitle("Attach files")
	dialog.CanChooseDirectories(false).CanChooseFiles(true)
	paths, err := dialog.PromptForMultipleSelection()
	if err != nil || paths == nil {
		return []string{}, err
	}
	return paths, nil
}

// ChatReadAttachment reads an image or PDF from disk to go with a message.
func (a *App) ChatReadAttachment(path string) (chat.Image, error) {
	return readAttachment(path)
}

func readAttachment(path string) (chat.Image, error) {
	mediaType := attachmentTypes[strings.ToLower(filepath.Ext(path))]
	if mediaType == "" {
		return chat.Image{}, fmt.Errorf("Only images and PDFs can be attached.")
	}
	info, err := os.Stat(path)
	if err != nil {
		return chat.Image{}, fmt.Errorf("Couldn't read %s.", filepath.Base(path))
	}
	limit := int64(maxImageAttachmentBytes)
	if mediaType == chat.MediaTypePDF {
		limit = maxPDFAttachmentBytes
	}
	if info.Size() > limit {
		return chat.Image{}, fmt.Errorf("%s is too large. Images up to 5 MB, PDFs up to 20 MB.", filepath.Base(path))
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return chat.Image{}, fmt.Errorf("Couldn't read %s.", filepath.Base(path))
	}
	return chat.Image{MediaType: mediaType, Data: base64.StdEncoding.EncodeToString(raw)}, nil
}

// ChatImage reads the full-size copy of an image sent in a chat, for opening
// its thumbnail larger. Only the app's own kept copies are served.
func (a *App) ChatImage(path string) fsx.MediaRead {
	if !chatimage.IsKept(path) {
		return fsx.MediaRead{Path: path, Error: "Not a chat image"}
	}
	return fsx.ReadMediaAbsolute(path)
}

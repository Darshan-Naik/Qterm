package pi

import (
	"bufio"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"strconv"

	"qterm/internal/chat"
	"qterm/internal/chatimage"
)

const maxHistoryLine = 64 * 1024 * 1024

// LoadChatHistory reads a saved conversation. Pi's resume id is the path of
// the session's file.
func (provider) LoadChatHistory(_, resumeID string) ([]chat.Item, error) {
	if resumeID == "" {
		return nil, nil
	}
	f, err := os.Open(resumeID)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()

	h := history{tools: map[string]int{}}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 256*1024), maxHistoryLine)
	for sc.Scan() {
		var entry struct {
			Type    string         `json:"type"`
			Message map[string]any `json:"message"`
		}
		if json.Unmarshal(sc.Bytes(), &entry) == nil && entry.Type == "message" {
			h.add(entry.Message)
		}
	}
	return h.items, sc.Err()
}

// ReadChatRecord is the same: the file is all there is to read.
func (p provider) ReadChatRecord(cwd, resumeID string) ([]chat.Item, error) {
	return p.LoadChatHistory(cwd, resumeID)
}

type history struct {
	items []chat.Item
	tools map[string]int // tool call id → index in items
}

func (h *history) push(item chat.Item) {
	if item.ID == "" {
		item.ID = "pi-hist-" + strconv.Itoa(len(h.items))
	}
	h.items = append(h.items, item)
}

func (h *history) add(msg map[string]any) {
	switch str(msg["role"]) {
	case "user":
		if text := contentText(msg["content"]); text != "" {
			h.push(chat.Item{Kind: "user", Text: text})
		}
	case "assistant":
		for _, b := range arr(msg["content"]) {
			block := rec(b)
			switch str(block["type"]) {
			case "thinking":
				if text := str(block["thinking"]); text != "" {
					h.push(chat.Item{Kind: "thinking", Text: text})
				}
			case "text":
				if text := str(block["text"]); text != "" {
					h.push(chat.Item{Kind: "assistant", Text: text})
				}
			case "toolCall":
				id := str(block["id"])
				h.tools[id] = len(h.items)
				h.push(toolItem(id, str(block["name"]), rec(block["arguments"]), "done"))
			}
		}
	case "toolResult":
		at, ok := h.tools[str(msg["toolCallId"])]
		if !ok {
			return
		}
		h.items[at].Result = tail(contentText(msg["content"]))
		if imgs := chatimage.FromContent(contentBlocks(msg["content"])); len(imgs) > 0 {
			h.items[at].Images = imgs
		}
		if msg["isError"] == true {
			h.items[at].Status = "error"
		}
	}
}

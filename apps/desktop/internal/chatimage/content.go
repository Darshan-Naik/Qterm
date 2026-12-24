package chatimage

import "strings"

// The pictures in what a tool handed back (a screenshot, an image it read),
// as files the timeline can point at. Kept whole and never decoded here: a
// long conversation can hold hundreds, and all of them are gone through each
// time it is opened.

// maxPerResult: more than this from one call is a contact sheet, not
// something to look at.
const maxPerResult = 12

// FromContent keeps the images in a tool result's content blocks and returns
// their paths. Agents hand over the same blocks in a few shapes: the bytes
// under `source`, beside the type (tool servers), or as a data URL.
func FromContent(blocks []any) []string {
	var out []string
	for _, raw := range blocks {
		if len(out) == maxPerResult {
			break
		}
		if path := keepBlock(raw); path != "" {
			out = append(out, path)
		}
	}
	return out
}

func keepBlock(raw any) string {
	block, _ := raw.(map[string]any)
	text := func(m map[string]any, keys ...string) string {
		for _, k := range keys {
			if s, _ := m[k].(string); s != "" {
				return s
			}
		}
		return ""
	}
	switch text(block, "type") {
	case "inputImage", "input_image":
		return KeepDataURL(text(block, "imageUrl", "image_url"))
	case "image":
		source, _ := block["source"].(map[string]any)
		mediaType, data := text(source, "media_type"), text(source, "data")
		if mediaType == "" {
			mediaType = text(block, "mimeType")
		}
		if data == "" {
			data = text(block, "data")
		}
		return Keep(mediaType, data)
	}
	return ""
}

// KeepDataURL is Keep for an image given as a base64 data URL.
func KeepDataURL(url string) string {
	mediaType, data, ok := SplitDataURL(url)
	if !ok {
		return ""
	}
	return Keep(mediaType, data)
}

// SplitDataURL is the type and base64 bytes of a data URL.
func SplitDataURL(url string) (mediaType, data string, ok bool) {
	rest, isData := strings.CutPrefix(url, "data:")
	head, data, hasBody := strings.Cut(rest, ",")
	mediaType, isBase64 := strings.CutSuffix(head, ";base64")
	return mediaType, data, isData && hasBody && isBase64 && data != ""
}

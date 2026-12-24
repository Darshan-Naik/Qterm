// Package chatimage makes the previews a sent image shows with in the chat:
// a small thumbnail the timeline carries, and a full-size copy kept on disk
// for opening it larger. Copies not looked at for a while are cleared.
package chatimage

import (
	"bytes"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"image"
	_ "image/gif" // decoders for the formats a pasted image comes in
	_ "image/jpeg"
	"image/png"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"
)

// ThumbMax is a thumbnail's long side in pixels: shown about 80px tall, so
// sharp on a retina screen while each stays a few KB.
const ThumbMax = 240

// rawFallbackMax is the largest image (in bytes) shown as it is when it
// can't be decoded here (webp, say); a bigger one isn't worth carrying.
const rawFallbackMax = 96 * 1024

// KeepFor is how long a full-size copy stays after it was last written.
const KeepFor = 30 * 24 * time.Hour

var extensions = map[string]string{
	"image/png":  "png",
	"image/jpeg": "jpg",
	"image/gif":  "gif",
	"image/webp": "webp",
}

var (
	mu  sync.RWMutex
	dir string
)

// Init sets where full-size copies are kept and clears old ones.
func Init(dataDir string) {
	if dataDir == "" {
		return
	}
	d := filepath.Join(dataDir, "chat-images")
	mu.Lock()
	dir = d
	mu.Unlock()
	go Prune(d, KeepFor)
}

func keepDir() string {
	mu.RLock()
	defer mu.RUnlock()
	return dir
}

// Preview is what a sent image shows as: a data URL thumbnail and the path
// of its full-size copy ("" when none could be kept).
type Preview struct {
	Thumb string
	Full  string
}

// Of makes the preview of a base64 image. False for anything with nothing
// sensible to show (a PDF, an undecodable large image).
func Of(mediaType, b64 string) (Preview, bool) {
	thumb, ok := Thumbnail(mediaType, b64)
	if !ok {
		return Preview{}, false
	}
	return Preview{Thumb: thumb, Full: Keep(mediaType, b64)}, true
}

// maxFileBytes is the largest file OfFile reads.
const maxFileBytes = 20 << 20

// OfFile is Of for an image on disk.
func OfFile(path string) (Preview, bool) {
	st, err := os.Stat(path)
	if err != nil || !st.Mode().IsRegular() || st.Size() > maxFileBytes {
		return Preview{}, false
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return Preview{}, false
	}
	return Of(http.DetectContentType(raw), base64.StdEncoding.EncodeToString(raw))
}

// Thumbnail is a small PNG data URL of a base64 image. PNG rather than JPEG:
// screenshots often have transparency, which JPEG would fill in black.
func Thumbnail(mediaType, b64 string) (string, bool) {
	if b64 == "" || len(mediaType) < 6 || mediaType[:6] != "image/" {
		return "", false
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err == nil {
		if img, _, derr := image.Decode(bytes.NewReader(raw)); derr == nil {
			var buf bytes.Buffer
			enc := png.Encoder{CompressionLevel: png.BestSpeed}
			if enc.Encode(&buf, Shrink(img, ThumbMax)) == nil {
				return "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes()), true
			}
		}
	}
	if len(b64)*3/4 <= rawFallbackMax {
		return "data:" + mediaType + ";base64," + b64, true
	}
	return "", false
}

// Keep writes the full-size copy of a base64 image if it isn't there yet
// and returns its path; "" for anything that isn't a picture the app shows.
// Named by content, so the same image sent twice (or read back from the
// agent's record) is one file.
func Keep(mediaType, b64 string) string {
	ext, ok := extensions[mediaType]
	d := keepDir()
	if !ok || b64 == "" || d == "" {
		return ""
	}
	// The start, the end and the length tell two images apart without
	// hashing megabytes on every load of a conversation.
	h := sha1.New()
	head, tail := b64, b64
	if len(head) > 4096 {
		head = head[:4096]
		tail = tail[len(tail)-4096:]
	}
	h.Write([]byte(head))
	h.Write([]byte(tail))
	h.Write([]byte(strconv.Itoa(len(b64))))
	path := filepath.Join(d, hex.EncodeToString(h.Sum(nil))+"."+ext)
	if _, err := os.Stat(path); err == nil {
		now := time.Now()
		_ = os.Chtimes(path, now, now)
		return path
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return ""
	}
	if os.MkdirAll(d, 0o700) != nil {
		return ""
	}
	tmp := path + ".tmp"
	if os.WriteFile(tmp, raw, 0o600) != nil || os.Rename(tmp, path) != nil {
		_ = os.Remove(tmp)
		return ""
	}
	return path
}

// IsKept reports whether path is a kept copy, so only those are served.
func IsKept(path string) bool {
	d := keepDir()
	if d == "" || path == "" {
		return false
	}
	rel, err := filepath.Rel(d, filepath.Clean(path))
	return err == nil && rel != "." && filepath.Base(rel) == rel
}

// Prune deletes copies older than keep.
func Prune(d string, keep time.Duration) {
	entries, err := os.ReadDir(d)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-keep)
	for _, e := range entries {
		info, err := e.Info()
		if err != nil || e.IsDir() {
			continue
		}
		if info.ModTime().Before(cutoff) {
			_ = os.Remove(filepath.Join(d, e.Name()))
		}
	}
}

func max1(n int) int {
	if n < 1 {
		return 1
	}
	return n
}

// Shrink scales an image down so its long side is at most max, averaging
// samples of the source pixels each target pixel covers. Smaller images come back as
// they are.
func Shrink(src image.Image, max int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= 0 || h <= 0 || (w <= max && h <= max) {
		return src
	}
	tw, th := max, max
	if w >= h {
		th = h * max / w
	} else {
		tw = w * max / h
	}
	if tw < 1 {
		tw = 1
	}
	if th < 1 {
		th = 1
	}
	dst := image.NewNRGBA(image.Rect(0, 0, tw, th))
	for y := 0; y < th; y++ {
		y0 := b.Min.Y + y*h/th
		y1 := b.Min.Y + (y+1)*h/th
		if y1 <= y0 {
			y1 = y0 + 1
		}
		for x := 0; x < tw; x++ {
			x0 := b.Min.X + x*w/tw
			x1 := b.Min.X + (x+1)*w/tw
			if x1 <= x0 {
				x1 = x0 + 1
			}
			// At most a 4x4 grid of samples per target pixel: a big
			// screenshot shrinks in a few milliseconds, not a few hundred.
			sxStep := max1((x1 - x0) / 4)
			syStep := max1((y1 - y0) / 4)
			var r, g, bl, a, n uint64
			for sy := y0; sy < y1; sy += syStep {
				for sx := x0; sx < x1; sx += sxStep {
					cr, cg, cb, ca := src.At(sx, sy).RGBA()
					r += uint64(cr)
					g += uint64(cg)
					bl += uint64(cb)
					a += uint64(ca)
					n++
				}
			}
			// Premultiplied sums back to straight alpha for NRGBA.
			o := dst.PixOffset(x, y)
			if a == 0 {
				continue
			}
			dst.Pix[o+0] = uint8(r * 0xff / a)
			dst.Pix[o+1] = uint8(g * 0xff / a)
			dst.Pix[o+2] = uint8(bl * 0xff / a)
			dst.Pix[o+3] = uint8(a / n >> 8)
		}
	}
	return dst
}

//go:build !engine

package main

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"math"
	"strconv"
	"strings"
	"sync"
)

// trayDotPx is the dot image's size in pixels; it is tagged 144 dpi so the
// menu draws it at half that in points, sharp on a retina screen.
const trayDotPx = 24

var (
	trayDotMu    sync.Mutex
	trayDotCache = map[string][]byte{}
)

// parseHexColor reads #RRGGBB.
func parseHexColor(s string) (color.NRGBA, bool) {
	s = strings.TrimPrefix(strings.TrimSpace(s), "#")
	if len(s) != 6 {
		return color.NRGBA{}, false
	}
	v, err := strconv.ParseUint(s, 16, 32)
	if err != nil {
		return color.NRGBA{}, false
	}
	return color.NRGBA{R: uint8(v >> 16), G: uint8(v >> 8), B: uint8(v), A: 255}, true
}

// trayDot is a menu row's dot in a project's (or bot's) colour, as PNG, or
// nil when the colour isn't one.
func trayDot(hex string) []byte {
	c, ok := parseHexColor(hex)
	if !ok {
		return nil
	}
	key := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(hex), "#"))
	trayDotMu.Lock()
	defer trayDotMu.Unlock()
	if b, ok := trayDotCache[key]; ok {
		return b
	}
	img := image.NewNRGBA(image.Rect(0, 0, trayDotPx, trayDotPx))
	const radius = 7.0
	center := float64(trayDotPx) / 2
	for y := 0; y < trayDotPx; y++ {
		for x := 0; x < trayDotPx; x++ {
			d := math.Hypot(float64(x)+0.5-center, float64(y)+0.5-center)
			// One pixel of soft edge.
			cover := math.Max(0, math.Min(1, radius+0.5-d))
			if cover > 0 {
				img.SetNRGBA(x, y, color.NRGBA{R: c.R, G: c.G, B: c.B, A: uint8(cover * 255)})
			}
		}
	}
	var buf bytes.Buffer
	if png.Encode(&buf, img) != nil {
		return nil
	}
	out := withPNGDensity(buf.Bytes(), 144)
	trayDotCache[key] = out
	return out
}

// withPNGDensity adds a pHYs chunk after IHDR so the image declares its dpi.
func withPNGDensity(data []byte, dpi int) []byte {
	// 8-byte signature, then IHDR: 4 length + 4 type + 13 data + 4 crc.
	const ihdrEnd = 8 + 4 + 4 + 13 + 4
	if len(data) < ihdrEnd {
		return data
	}
	ppm := uint32(math.Round(float64(dpi) / 0.0254))
	body := make([]byte, 9)
	binary.BigEndian.PutUint32(body[0:4], ppm)
	binary.BigEndian.PutUint32(body[4:8], ppm)
	body[8] = 1 // unit: metre
	chunk := make([]byte, 0, 4+4+len(body)+4)
	chunk = binary.BigEndian.AppendUint32(chunk, uint32(len(body)))
	typed := append([]byte("pHYs"), body...)
	chunk = append(chunk, typed...)
	chunk = binary.BigEndian.AppendUint32(chunk, crc32.ChecksumIEEE(typed))
	out := make([]byte, 0, len(data)+len(chunk))
	out = append(out, data[:ihdrEnd]...)
	out = append(out, chunk...)
	return append(out, data[ihdrEnd:]...)
}

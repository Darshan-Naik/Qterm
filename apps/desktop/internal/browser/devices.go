package browser

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Device is a screen a tab can be sized to (CSS px, portrait).
type Device struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	UserAgent string `json:"userAgent,omitempty"`
}

const (
	iphoneUA  = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
	androidUA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
	ipadUA    = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

	minDeviceSide = 240
	maxDeviceSide = 4000
)

// Devices are the sizes layouts actually break at, not a catalogue of phones.
var Devices = []Device{
	{ID: "phone-small", Label: "Small phone", Width: 360, Height: 740, UserAgent: androidUA},
	{ID: "iphone", Label: "iPhone", Width: 393, Height: 852, UserAgent: iphoneUA},
	{ID: "phone-large", Label: "Large phone", Width: 430, Height: 932, UserAgent: iphoneUA},
	{ID: "tablet", Label: "Tablet", Width: 820, Height: 1180, UserAgent: ipadUA},
	{ID: "laptop", Label: "Small laptop", Width: 1280, Height: 720},
}

var customSize = regexp.MustCompile(`(?i)^\s*(\d{2,4})\s*[x×*,\s]\s*(\d{2,4})\s*$`)

// ResolveDevice finds a preset by id, or parses a custom "WIDTHxHEIGHT".
// "desktop" (or empty) means no device: ok is true and the device is nil.
func ResolveDevice(spec string) (*Device, error) {
	spec = strings.ToLower(strings.TrimSpace(spec))
	if spec == "" || spec == "desktop" {
		return nil, nil
	}
	for _, d := range Devices {
		if d.ID == spec {
			out := d
			return &out, nil
		}
	}
	if m := customSize.FindStringSubmatch(spec); m != nil {
		w, _ := strconv.Atoi(m[1])
		h, _ := strconv.Atoi(m[2])
		if w >= minDeviceSide && h >= minDeviceSide && w <= maxDeviceSide && h <= maxDeviceSide {
			return &Device{ID: fmt.Sprintf("%dx%d", w, h), Label: fmt.Sprintf("%d × %d", w, h), Width: w, Height: h}, nil
		}
	}
	ids := make([]string, 0, len(Devices))
	for _, d := range Devices {
		ids = append(ids, d.ID)
	}
	return nil, fmt.Errorf("Unknown device %q. Use one of: %s, a size like \"390x844\", or \"desktop\".", spec, strings.Join(ids, ", "))
}

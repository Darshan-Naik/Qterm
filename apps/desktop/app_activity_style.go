package main

import (
	"net/url"
	"reflect"
	"strconv"
	"strings"

	"qterm/internal/appext"
	"qterm/internal/config"
)

// How what agents are doing is drawn: the orbs, simple loaders, or an
// extension's art. Worked out here rather than in the page, so a window that
// loads only its own page (the notch) draws the same.

const activityLookEvent = "activity:look"

// ActivityLook is the picked style, ready to draw.
type ActivityLook struct {
	// Style is orbs, loaders or extension:<id>: the pick, whether or not that
	// extension is on.
	Style string `json:"style"`
	// Images is the extension's art by state. A state without one is an orb.
	Images map[string]string `json:"images,omitempty"`
	// Tint draws the images' shape in the colour an orb would have.
	Tint bool `json:"tint,omitempty"`
}

// GetActivityLook is how activity is drawn now.
func (a *App) GetActivityLook() ActivityLook {
	if a.store == nil {
		return ActivityLook{Style: config.DefaultActivityStyle}
	}
	style := config.NormalizeActivityStyle(a.store.Get().ActivityStyle)
	if a.appext == nil {
		return ActivityLook{Style: style}
	}
	return activityLook(style, a.appext.Registry().ListInfo(), a.appext.AssetBase())
}

func activityLook(style string, extensions []appext.Info, assets appext.AssetInfo) ActivityLook {
	look := ActivityLook{Style: style}
	id, ok := strings.CutPrefix(style, config.ActivityExtension)
	if !ok || assets.BaseURL == "" {
		return look
	}
	for _, ext := range extensions {
		if ext.ID != id || !ext.Enabled || ext.Paused || ext.Contributes.Orbs == nil {
			continue
		}
		look.Tint = ext.Contributes.Orbs.Tint
		look.Images = make(map[string]string, len(ext.Contributes.Orbs.States))
		for state, file := range ext.Contributes.Orbs.States {
			look.Images[state] = extensionFileURL(assets, ext, file)
		}
	}
	return look
}

// extensionFileURL is where a page reads an extension's file. The revision is
// in it so a reload of the extension is read again.
func extensionFileURL(assets appext.AssetInfo, ext appext.Info, file string) string {
	at := url.URL{Path: "/t/" + assets.Token + "/ext/" + ext.ID + "/" + file, RawQuery: "v=" + strconv.Itoa(ext.Rev)}
	return strings.TrimSuffix(assets.BaseURL, "/") + at.String()
}

// SaveActivityStyle stores how activity is drawn and tells every window.
func (a *App) SaveActivityStyle(style string) error {
	if a.store == nil {
		return nil
	}
	style = config.NormalizeActivityStyle(strings.TrimSpace(style))
	err := a.store.Update(func(cfg *config.AppConfig) {
		if style == config.DefaultActivityStyle {
			style = ""
		}
		cfg.ActivityStyle = style
	})
	if err != nil {
		return err
	}
	a.emitActivityLook()
	return nil
}

// emitActivityLook tells the windows when what is drawn changed. Extensions
// report every change of theirs, most of which have nothing to do with it.
func (a *App) emitActivityLook() {
	look := a.GetActivityLook()
	if last := a.activityLook.Swap(&look); last != nil && reflect.DeepEqual(*last, look) {
		return
	}
	a.emit(activityLookEvent, look)
}

//go:build !engine

package main

import (
	"bytes"
	"image/png"
	"testing"
)

func TestTrayDotIsAValidPNG(t *testing.T) {
	b := trayDot("#3B82F6")
	if b == nil {
		t.Fatal("no image")
	}
	img, err := png.Decode(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	if img.Bounds().Dx() != trayDotPx {
		t.Fatalf("size %v", img.Bounds())
	}
	if !bytes.Contains(b, []byte("pHYs")) {
		t.Fatal("no density chunk")
	}
	if _, _, _, a := img.At(0, 0).RGBA(); a != 0 {
		t.Fatal("corner should be clear")
	}
	if r, g, bl, _ := img.At(trayDotPx/2, trayDotPx/2).RGBA(); r>>8 != 0x3b || g>>8 != 0x82 || bl>>8 != 0xf6 {
		t.Fatal("centre should be the colour")
	}
	if trayDot("nope") != nil || trayDot("") != nil {
		t.Fatal("bad colours should give nil")
	}
}

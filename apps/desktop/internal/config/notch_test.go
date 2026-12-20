package config

import "testing"

func TestNormalizeNotchMode(t *testing.T) {
	if NormalizeNotchMode("") != DefaultNotchMode || NormalizeNotchMode("bogus") != DefaultNotchMode {
		t.Fatal("empty and unknown mean default")
	}
	for _, m := range []string{NotchAlways, NotchNotifications, NotchOff} {
		if NormalizeNotchMode(m) != m {
			t.Fatalf("%s kept", m)
		}
	}
}

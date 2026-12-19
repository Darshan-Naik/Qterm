package agy

import "testing"

func TestAgyManifest(t *testing.T) {
	if got := agyManifestTarget("darwin", "arm64"); got != "darwin_arm64" {
		t.Fatalf("target %q", got)
	}
	if got := agyManifestTarget("windows", "amd64"); got != "" {
		t.Fatalf("windows target %q", got)
	}
	if v := parseAgyManifest([]byte(`{"version":"1.6.0"}`)); v != "1.6.0" {
		t.Fatalf("version %q", v)
	}
	if v := parseAgyManifest([]byte(`{"version":"latest"}`)); v != "" {
		t.Fatalf("bad version read as %q", v)
	}
}

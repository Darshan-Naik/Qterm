package computeruse

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRunnableHelperCopiesOutOfBundle(t *testing.T) {
	root := t.TempDir()
	bundled := filepath.Join(root, "Qterm.app", "Contents", "MacOS", "helpers", helperBinary)
	if err := os.MkdirAll(filepath.Dir(bundled), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bundled, []byte("bin-v1"), 0o755); err != nil {
		t.Fatal(err)
	}
	data := filepath.Join(root, "data")
	old := filepath.Join(data, "computer-use", helperBinary+"-0.9.0")
	_ = os.MkdirAll(filepath.Dir(old), 0o755)
	_ = os.WriteFile(old, []byte("old"), 0o755)

	got := runnableHelper(bundled, data, "1.0.0")
	want := filepath.Join(data, "computer-use", helperBinary+"-1.0.0")
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	if b, _ := os.ReadFile(got); string(b) != "bin-v1" {
		t.Fatalf("copy content %q", b)
	}
	if st, _ := os.Stat(got); st.Mode()&0o100 == 0 {
		t.Fatal("copy is not executable")
	}
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Fatal("older version's copy should be removed")
	}
}

func TestRunnableHelperLeavesDevBuildInPlace(t *testing.T) {
	dev := filepath.Join(t.TempDir(), "build", "native", helperBinary)
	if got := runnableHelper(dev, t.TempDir(), "1.0.0"); got != dev {
		t.Fatalf("dev helper moved: %q", got)
	}
}

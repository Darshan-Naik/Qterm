package account

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCleanNameAndPhoto(t *testing.T) {
	if CleanName("  Ada   Lovelace \n") != "Ada Lovelace" {
		t.Fatalf("CleanName failed")
	}
	long := stringsRepeat("a", NameMax+10)
	if len(CleanName(long)) != NameMax {
		t.Fatalf("CleanName should clamp")
	}
	if CleanPhoto("data:image/png;base64,xx") != "" {
		t.Fatalf("non-jpeg should reject")
	}
	ok := photoPrefix + "qq=="
	if CleanPhoto(ok) != ok {
		t.Fatalf("valid jpeg data url should pass")
	}
}

func TestStoreRoundTrip(t *testing.T) {
	dir := t.TempDir()
	s := NewStore(dir)
	if r := s.SetName("  Sam  "); !r.OK {
		t.Fatalf("SetName: %s", r.Error)
	}
	p, err := s.Get()
	if err != nil || p.Name != "Sam" || p.ID == "" || p.Color == "" {
		t.Fatalf("Get = %+v err=%v", p, err)
	}
	jpeg := []byte{0xff, 0xd8, 0xff, 0xd9}
	path := filepath.Join(dir, "a.jpg")
	if err := os.WriteFile(path, jpeg, 0o644); err != nil {
		t.Fatal(err)
	}
	if r := s.SetPhotoFromFile(path); !r.OK {
		t.Fatalf("SetPhotoFromFile: %s", r.Error)
	}
	p, _ = s.Get()
	if p.Photo == "" {
		t.Fatalf("expected photo")
	}
	if r := s.SetPhoto(nil); !r.OK {
		t.Fatalf("clear photo: %s", r.Error)
	}
	p, _ = s.Get()
	if p.Photo != "" {
		t.Fatalf("photo should clear")
	}
}

func TestInitials(t *testing.T) {
	if Initials("Ada Lovelace") != "AL" {
		t.Fatalf("Initials = %q", Initials("Ada Lovelace"))
	}
	if Initials("") != "?" {
		t.Fatalf("empty initials")
	}
}

func stringsRepeat(s string, n int) string {
	b := make([]byte, 0, len(s)*n)
	for i := 0; i < n; i++ {
		b = append(b, s...)
	}
	return string(b)
}

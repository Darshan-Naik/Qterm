package browser

import "testing"

func TestNormalizeURL(t *testing.T) {
	u, err := NormalizeURL("example.com")
	if err != nil || u != "https://example.com" {
		t.Fatalf("got %q %v", u, err)
	}
	if _, err := NormalizeURL("ftp://x"); err == nil {
		t.Fatal("expected ftp rejection")
	}
	if _, err := NormalizeURL(""); err == nil {
		t.Fatal("expected empty rejection")
	}
}

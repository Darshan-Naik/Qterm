package browser

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
	"time"

	"qterm/internal/browser/webkit"
)

type fakeExtRuntime struct{}

func (fakeExtRuntime) Supported() bool { return true }
func (fakeExtRuntime) Load(key, _ string, uniqueID string, _ time.Duration) (webkit.LoadedExtension, error) {
	return webkit.LoadedExtension{ID: uniqueID, BaseURL: "webkit-extension://" + key + "/"}, nil
}
func (fakeExtRuntime) Unload(string)                                        {}
func (fakeExtRuntime) OpenPage(string, string, string, time.Duration) error { return nil }

func TestParseStoreExtensionID(t *testing.T) {
	id := "abcdefghijklmnopabcdefghijklmnop"
	if got := ParseStoreExtensionID(id); got != id {
		t.Fatalf("bare id: got %q want %q", got, id)
	}
	u := "https://chromewebstore.google.com/detail/react-developer-tools/" + id + "?hl=en"
	if got := ParseStoreExtensionID(u); got != id {
		t.Fatalf("url id: got %q want %q", got, id)
	}
	if got := ParseStoreExtensionID("not-an-extension"); got != "" {
		t.Fatalf("invalid id: got %q want empty", got)
	}
}

func TestZipOfCRX(t *testing.T) {
	zipPayload := []byte("PK\x03\x04dummy-zip")
	if got, err := ZipOfCRX(zipPayload); err != nil || !bytes.Equal(got, zipPayload) {
		t.Fatalf("plain zip failed: %v %q", err, got)
	}
	// Build a minimal CRX3 envelope.
	hdr := []byte{1, 2, 3, 4}
	buf := bytes.NewBufferString("Cr24")
	_ = binary.Write(buf, binary.LittleEndian, uint32(3))
	_ = binary.Write(buf, binary.LittleEndian, uint32(len(hdr)))
	buf.Write(hdr)
	buf.Write(zipPayload)
	if got, err := ZipOfCRX(buf.Bytes()); err != nil || !bytes.Equal(got, zipPayload) {
		t.Fatalf("crx3 failed: %v %q", err, got)
	}
}

func TestDecryptChromeCookieValue(t *testing.T) {
	key := pbkdf2SHA1([]byte("test-secret"), []byte("saltysalt"), 1003, 16)
	host := ".example.com"
	hostHash := sha256.Sum256([]byte(host))
	raw := append(hostHash[:], []byte("session_token_123")...)
	padLen := aes.BlockSize - (len(raw) % aes.BlockSize)
	padded := append(raw, bytes.Repeat([]byte{byte(padLen)}, padLen)...)

	block, err := aes.NewCipher(key)
	if err != nil {
		t.Fatal(err)
	}
	iv := bytes.Repeat([]byte{0x20}, aes.BlockSize)
	ct := make([]byte, len(padded))
	cipher.NewCBCEncrypter(block, iv).CryptBlocks(ct, padded)
	enc := append([]byte("v10"), ct...)

	got, ok := decryptChromeCookieValue(enc, "", host, key)
	if !ok || got != "session_token_123" {
		t.Fatalf("decrypted got (%q, %v) want (session_token_123, true)", got, ok)
	}
}

func TestExtensionManagerUnpackedValidation(t *testing.T) {
	dataDir := t.TempDir()
	em := NewExtensionManager(dataDir)
	em.rt = fakeExtRuntime{}

	emptyDir := t.TempDir()
	if res := em.AddUnpacked(emptyDir); res.OK {
		t.Fatal("expected error for folder without manifest.json")
	}

	themeDir := t.TempDir()
	_ = os.WriteFile(filepath.Join(themeDir, "manifest.json"), []byte(`{"name":"Dark","theme":{}}`), 0o600)
	if res := em.AddUnpacked(themeDir); res.OK {
		t.Fatal("expected error for theme manifest")
	}

	extDir := t.TempDir()
	_ = os.WriteFile(filepath.Join(extDir, "manifest.json"), []byte(`{
		"manifest_version": 3,
		"name": "Demo Helper",
		"version": "1.2.3",
		"description": "Adds helpers",
		"permissions": ["storage", "sidePanel"]
	}`), 0o600)
	res := em.AddUnpacked(extDir)
	if !res.OK || res.Extension == nil || res.Extension.Name != "Demo Helper" {
		t.Fatalf("unexpected unpacked result: %#v", res)
	}
	if len(res.Extension.Unsupported) != 1 || res.Extension.Unsupported[0] != "a side panel" {
		t.Fatalf("expected sidePanel unsupported warning, got %#v", res.Extension.Unsupported)
	}
	if err := em.Remove(res.Extension.Key); err != nil {
		t.Fatalf("remove failed: %v", err)
	}
	// Unpacked folder must remain on disk after removal.
	if _, err := os.Stat(filepath.Join(extDir, "manifest.json")); err != nil {
		t.Fatalf("unpacked folder should not be deleted: %v", err)
	}
}

package appext

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	maxURLInstallBytes = 40 * 1024 * 1024
	urlInstallTimeout  = 60 * time.Second
)

// InstallURLFor takes a GitHub repository page as its default branch's
// archive and a branch page as that branch's; anything else must be the
// archive itself.
func InstallURLFor(raw string) string {
	raw = strings.TrimSpace(raw)
	u, err := url.Parse(raw)
	if err != nil || !strings.EqualFold(u.Host, "github.com") {
		return raw
	}
	var parts []string
	for _, p := range strings.Split(u.Path, "/") {
		if p != "" {
			parts = append(parts, p)
		}
	}
	if len(parts) == 2 {
		return fmt.Sprintf("https://codeload.github.com/%s/%s/zip/HEAD", parts[0], strings.TrimSuffix(parts[1], ".git"))
	}
	if len(parts) > 3 && parts[2] == "tree" {
		return fmt.Sprintf("https://codeload.github.com/%s/%s/zip/refs/heads/%s", parts[0], parts[1], strings.Join(parts[3:], "/"))
	}
	return raw
}

// StageURL downloads a zip (or folder archive) from https and stages it.
func StageURL(dataDir, rawURL string) (*Staged, error) {
	rawURL = strings.TrimSpace(rawURL)
	u, err := url.Parse(rawURL)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return nil, fmt.Errorf("That install link is not a valid URL.")
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "https" && scheme != "http" {
		return nil, fmt.Errorf("Install links must use http or https.")
	}
	if scheme == "http" {
		return nil, fmt.Errorf("Install links must use https.")
	}

	staging, err := newStaging(dataDir)
	if err != nil {
		return nil, err
	}
	staged := &Staged{staging: staging}
	archive := filepath.Join(staging, "download.zip")

	client := &http.Client{Timeout: urlInstallTimeout}
	req, err := http.NewRequest(http.MethodGet, u.String(), nil)
	if err != nil {
		_ = staged.Discard()
		return nil, err
	}
	req.Header.Set("User-Agent", "Qterm-ExtensionInstall/1")
	resp, err := client.Do(req)
	if err != nil {
		_ = staged.Discard()
		return nil, fmt.Errorf("Could not download that extension: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = staged.Discard()
		return nil, fmt.Errorf("Download failed (%s).", resp.Status)
	}
	if resp.ContentLength > maxURLInstallBytes {
		_ = staged.Discard()
		return nil, fmt.Errorf("That extension is larger than %d MB.", maxURLInstallBytes/(1024*1024))
	}

	out, err := os.Create(archive)
	if err != nil {
		_ = staged.Discard()
		return nil, err
	}
	limited := io.LimitReader(resp.Body, maxURLInstallBytes+1)
	n, copyErr := io.Copy(out, limited)
	closeErr := out.Close()
	if copyErr != nil {
		_ = staged.Discard()
		return nil, copyErr
	}
	if closeErr != nil {
		_ = staged.Discard()
		return nil, closeErr
	}
	if n > maxURLInstallBytes {
		_ = staged.Discard()
		return nil, fmt.Errorf("That extension is larger than %d MB.", maxURLInstallBytes/(1024*1024))
	}
	// Zip archives open with "PK"; anything else is a web page or an error.
	if head, err := os.ReadFile(archive); err != nil || len(head) < 2 || head[0] != 'P' || head[1] != 'K' {
		_ = staged.Discard()
		return nil, fmt.Errorf("That link is not a zip archive.")
	}

	// Unzip into a nested extract folder so ManifestRoot can find the package.
	extract := filepath.Join(staging, "extract")
	if err := os.MkdirAll(extract, 0o755); err != nil {
		_ = staged.Discard()
		return nil, err
	}
	if err := unzipSafe(archive, extract); err != nil {
		_ = staged.Discard()
		return nil, err
	}
	_ = os.Remove(archive)
	root, err := ManifestRoot(extract)
	if err != nil {
		_ = staged.Discard()
		return nil, err
	}
	staged.Root = root
	return staged, nil
}

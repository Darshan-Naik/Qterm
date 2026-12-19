// Package computeruse drives the native computer-use helper for agents.
package computeruse

import (
	"os"
	"path/filepath"
	"sync"
	"time"

	"qterm/internal/appmode"
	"qterm/internal/helperproc"
)

const shotKept = time.Hour

// Service owns the helper client and screenshot housekeeping.
type Service struct {
	mu       sync.Mutex
	client   *helperproc.Client
	dataDir  string
	helper   string
	override string // test / env override
}

// New builds a service. dataDir holds short-lived screenshots.
func New(dataDir string) *Service {
	s := &Service{dataDir: dataDir}
	if v := os.Getenv("QTERM_COMPUTER_USE_HELPER"); v != "" {
		s.override = v
	}
	return s
}

// SetHelperPath overrides binary discovery (tests).
func (s *Service) SetHelperPath(path string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.override = path
	s.helper = ""
	if s.client != nil {
		s.client.Stop()
		s.client = nil
	}
}

// Available reports whether a helper binary is present.
func (s *Service) Available() bool {
	return s.helperPath() != ""
}

// Stop tears down the helper.
func (s *Service) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client != nil {
		s.client.Stop()
		s.client = nil
	}
}

// Call runs one helper method. Caller must already check the user preference.
func (s *Service) Call(method string, params map[string]any) (map[string]any, error) {
	if method == "key" {
		if key, _ := params["key"].(string); key != "" {
			if effect := BlockedEffect(key); effect != "" {
				return nil, &helperproc.Error{
					Code:    "blocked",
					Message: `"` + key + `" would ` + effect + `, which is not something to do on the user’s behalf. Ask them to do it.`,
				}
			}
		}
	}
	if method == "get_state" {
		if params == nil {
			params = map[string]any{}
		}
		if _, has := params["screenshotPath"]; !has {
			if shot, ok := params["screenshot"].(bool); !ok || shot {
				params["screenshotPath"] = s.newShotPath()
			}
			delete(params, "screenshot")
		}
	}

	c, err := s.ensure()
	if err != nil {
		return nil, err
	}
	return c.Call(method, params)
}

func (s *Service) ensure() (*helperproc.Client, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client != nil {
		return s.client, nil
	}
	path := s.helperPathLocked()
	if path == "" {
		return nil, &helperproc.Error{Code: "unavailable", Message: "Computer use is not available in this build."}
	}
	s.client = &helperproc.Client{
		Name:    "Computer use",
		Path:    path,
		Timeout: 75 * time.Second,
	}
	return s.client, nil
}

func (s *Service) helperPath() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.helperPathLocked()
}

func (s *Service) helperPathLocked() string {
	if s.override != "" {
		if _, err := os.Stat(s.override); err == nil {
			return s.override
		}
		return ""
	}
	if s.helper != "" {
		if _, err := os.Stat(s.helper); err == nil {
			return s.helper
		}
		s.helper = ""
	}
	s.helper = runnableHelper(findHelper(), s.dataDir, appmode.AppVersion)
	return s.helper
}

func (s *Service) newShotPath() string {
	dir := filepath.Join(s.dataDir, "computer-use-shots")
	_ = os.MkdirAll(dir, 0o755)
	cutoff := time.Now().Add(-shotKept)
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			continue
		}
		if info.ModTime().Before(cutoff) {
			_ = os.Remove(filepath.Join(dir, e.Name()))
		}
	}
	name := time.Now().UTC().Format("20060102T150405.000000000") + ".png"
	return filepath.Join(dir, name)
}

package mcp

import (
	"archive/zip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

var (
	safeNameSanitizer = regexp.MustCompile(`[^A-Za-z0-9._-]+`)
	placeholderRE     = regexp.MustCompile(`\$\{([^}]+)\}`)
)

type mcpbUserField struct {
	Title    string `json:"title"`
	Default  any    `json:"default"`
	Required bool   `json:"required"`
}

type mcpbConfig struct {
	Command           any                    `json:"command"`
	Args              any                    `json:"args"`
	Env               any                    `json:"env"`
	PlatformOverrides map[string]*mcpbConfig `json:"platform_overrides"`
}

type mcpbManifest struct {
	Name        any                      `json:"name"`
	DisplayName any                      `json:"display_name"`
	Description any                      `json:"description"`
	Version     any                      `json:"version"`
	Server      *struct {
		MCPConfig *mcpbConfig `json:"mcp_config"`
	} `json:"server"`
	UserConfig map[string]mcpbUserField `json:"user_config"`
}

// InstallExtension unpacks a .mcpb/.dxt zip under dataDir/mcp-extensions and
// returns a draft server config for the user to review and save.
func InstallExtension(archivePath, dataDir string) (ExtensionDraft, error) {
	if strings.TrimSpace(archivePath) == "" {
		return ExtensionDraft{}, fmt.Errorf("missing extension archive path")
	}
	if strings.TrimSpace(dataDir) == "" {
		return ExtensionDraft{}, fmt.Errorf("missing data directory")
	}
	extRoot := filepath.Join(dataDir, "mcp-extensions")
	if err := os.MkdirAll(extRoot, 0o755); err != nil {
		return ExtensionDraft{}, err
	}

	staging := filepath.Join(extRoot, fmt.Sprintf(".incoming-%d", os.Getpid()))
	_ = os.RemoveAll(staging)
	if err := os.MkdirAll(staging, 0o755); err != nil {
		return ExtensionDraft{}, err
	}
	defer os.RemoveAll(staging)

	if err := unpackArchive(archivePath, staging); err != nil {
		return ExtensionDraft{}, fmt.Errorf("could not unpack extension: %w", err)
	}

	manifestBytes, err := os.ReadFile(filepath.Join(staging, "manifest.json"))
	if err != nil {
		return ExtensionDraft{}, fmt.Errorf("that file is not an extension: it has no readable manifest")
	}
	var manifest mcpbManifest
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		return ExtensionDraft{}, fmt.Errorf("that file is not an extension: it has no readable manifest")
	}
	nameStr, _ := manifest.Name.(string)
	declared := (*mcpbConfig)(nil)
	if manifest.Server != nil {
		declared = manifest.Server.MCPConfig
	}
	if strings.TrimSpace(nameStr) == "" || declared == nil {
		return ExtensionDraft{}, fmt.Errorf("the extension manifest does not say how to start its server")
	}
	cmdStr, _ := declared.Command.(string)
	if strings.TrimSpace(cmdStr) == "" {
		return ExtensionDraft{}, fmt.Errorf("the extension manifest does not say how to start its server")
	}

	name := safeExtensionName(nameStr)
	dest := filepath.Join(extRoot, name)
	_ = os.RemoveAll(dest)
	if err := os.Rename(staging, dest); err != nil {
		// Cross-device rename fallback.
		if copyErr := copyDir(staging, dest); copyErr != nil {
			return ExtensionDraft{}, copyErr
		}
		_ = os.RemoveAll(staging)
	}

	mcpCfg := mergePlatformConfig(declared)
	fields := manifest.userConfigOrEmpty()
	home, _ := os.UserHomeDir()
	places := map[string]string{
		"__dirname":     dest,
		"HOME":          home,
		"DESKTOP":       filepath.Join(home, "Desktop"),
		"DOCUMENTS":     filepath.Join(home, "Documents"),
		"DOWNLOADS":     filepath.Join(home, "Downloads"),
		"/":             string(os.PathSeparator),
		"pathSeparator": string(os.PathSeparator),
	}
	required := []string{}
	resolve := func(value any) string {
		return resolvePlaceholders(fmt.Sprint(nilString(value)), places, fields, &required)
	}

	config := ServerConfig{
		Type:    "stdio",
		Command: resolve(mcpCfg.Command),
		Args:    nil,
		Env:     map[string]string{},
	}
	if args, ok := mcpCfg.Args.([]any); ok {
		for _, a := range args {
			config.Args = append(config.Args, resolve(a))
		}
	}
	if envMap, ok := mcpCfg.Env.(map[string]any); ok {
		for k, v := range envMap {
			config.Env[k] = resolve(v)
		}
	}

	draft := ExtensionDraft{
		Name:        name,
		Title:       name,
		Description: "",
		Location:    dest,
		Config:      config,
		Required:    required,
	}
	if title, ok := manifest.DisplayName.(string); ok && title != "" {
		draft.Title = title
	}
	if desc, ok := manifest.Description.(string); ok {
		draft.Description = desc
	}
	if ver, ok := manifest.Version.(string); ok {
		draft.Version = ver
	}
	return draft, nil
}

func (m mcpbManifest) userConfigOrEmpty() map[string]mcpbUserField {
	if m.UserConfig == nil {
		return map[string]mcpbUserField{}
	}
	return m.UserConfig
}

func mergePlatformConfig(base *mcpbConfig) *mcpbConfig {
	if base == nil {
		return &mcpbConfig{}
	}
	out := *base
	if base.PlatformOverrides != nil {
		if override := base.PlatformOverrides[runtime.GOOS]; override != nil {
			if override.Command != nil {
				out.Command = override.Command
			}
			if override.Args != nil {
				out.Args = override.Args
			}
			if override.Env != nil {
				out.Env = override.Env
			}
		}
	}
	return &out
}

func nilString(v any) any {
	if v == nil {
		return ""
	}
	return v
}

func resolvePlaceholders(value string, places map[string]string, fields map[string]mcpbUserField, required *[]string) string {
	return placeholderRE.ReplaceAllStringFunc(value, func(whole string) string {
		matches := placeholderRE.FindStringSubmatch(whole)
		if len(matches) < 2 {
			return whole
		}
		key := matches[1]
		if repl, ok := places[key]; ok {
			return repl
		}
		if !strings.HasPrefix(key, "user_config.") {
			return whole
		}
		fieldName := strings.TrimPrefix(key, "user_config.")
		field := fields[fieldName]
		if field.Default != nil {
			switch field.Default.(type) {
			case map[string]any, []any:
				// objects stay for the user to fill
			default:
				return fmt.Sprint(field.Default)
			}
		}
		label := field.Title
		if label == "" {
			label = fieldName
		}
		found := false
		for _, r := range *required {
			if r == label {
				found = true
				break
			}
		}
		if !found {
			*required = append(*required, label)
		}
		return ""
	})
}

func safeExtensionName(value string) string {
	cleaned := safeNameSanitizer.ReplaceAllString(value, "-")
	cleaned = strings.TrimLeft(cleaned, "-.")
	cleaned = strings.TrimRight(cleaned, "-")
	if cleaned == "" {
		return "extension"
	}
	return cleaned
}

func unpackArchive(archivePath, dest string) error {
	zr, err := zip.OpenReader(archivePath)
	if err != nil {
		return err
	}
	defer zr.Close()

	destAbs, err := filepath.Abs(dest)
	if err != nil {
		return err
	}
	for _, f := range zr.File {
		if err := extractZipFile(f, destAbs); err != nil {
			return err
		}
	}
	return nil
}

func extractZipFile(f *zip.File, destAbs string) error {
	name := filepath.Clean(f.Name)
	if name == ".." || strings.HasPrefix(name, ".."+string(os.PathSeparator)) {
		return fmt.Errorf("archive holds a path outside itself")
	}
	if filepath.IsAbs(name) {
		return fmt.Errorf("archive holds a path outside itself")
	}
	// Also reject entries that use backslash absolute / drive tricks after Clean.
	target := filepath.Join(destAbs, name)
	rel, err := filepath.Rel(destAbs, target)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
		return fmt.Errorf("archive holds a path outside itself")
	}
	if f.FileInfo().IsDir() {
		return os.MkdirAll(target, 0o755)
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, f.Mode().Perm())
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, rc)
	return err
}

func copyDir(src, dest string) error {
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dest, rel)
		if info.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, info.Mode().Perm())
		if err != nil {
			return err
		}
		defer out.Close()
		_, err = io.Copy(out, in)
		return err
	})
}

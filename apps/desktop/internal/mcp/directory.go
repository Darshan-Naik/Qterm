package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	registryURL     = "https://registry.modelcontextprotocol.io/v0/servers"
	directoryLimit  = 40
	directoryFresh  = 5 * time.Minute
	directoryTimeout = 15 * time.Second
)

type registryInput struct {
	Name       string `json:"name"`
	Value      string `json:"value"`
	Default    string `json:"default"`
	IsRequired bool   `json:"isRequired"`
	Type       string `json:"type"`
}

type registryPackage struct {
	RegistryType         string          `json:"registryType"`
	Identifier           string          `json:"identifier"`
	Version              string          `json:"version"`
	Transport            *struct{ Type string `json:"type"` } `json:"transport"`
	RuntimeArguments     []registryInput `json:"runtimeArguments"`
	PackageArguments     []registryInput `json:"packageArguments"`
	EnvironmentVariables []registryInput `json:"environmentVariables"`
}

type registryRemote struct {
	Type    string          `json:"type"`
	URL     string          `json:"url"`
	Headers []registryInput `json:"headers"`
}

type registryServer struct {
	Name        string            `json:"name"`
	Title       string            `json:"title"`
	Description string            `json:"description"`
	WebsiteURL  string            `json:"websiteUrl"`
	Repository  *struct {
		URL string `json:"url"`
	} `json:"repository"`
	Packages []registryPackage `json:"packages"`
	Remotes  []registryRemote  `json:"remotes"`
}

type registryResponse struct {
	Servers []struct {
		Server *registryServer `json:"server"`
	} `json:"servers"`
}

type setupResult struct {
	config   ServerConfig
	required []string
}

type cacheEntry struct {
	at      time.Time
	entries []DirectoryEntry
}

var (
	directoryCache   = map[string]cacheEntry{}
	directoryCacheMu sync.Mutex
	httpClient       = &http.Client{Timeout: directoryTimeout}
)

var shortNameSanitizer = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// SearchDirectory queries the public MCP registry. Results are cached for five minutes.
func SearchDirectory(query string) ([]DirectoryEntry, error) {
	key := strings.ToLower(strings.TrimSpace(query))
	directoryCacheMu.Lock()
	if cached, ok := directoryCache[key]; ok && time.Since(cached.at) < directoryFresh {
		out := append([]DirectoryEntry(nil), cached.entries...)
		directoryCacheMu.Unlock()
		return out, nil
	}
	directoryCacheMu.Unlock()

	u, err := url.Parse(registryURL)
	if err != nil {
		return nil, err
	}
	q := u.Query()
	q.Set("limit", fmt.Sprintf("%d", directoryLimit))
	q.Set("version", "latest")
	if key != "" {
		q.Set("search", key)
	}
	u.RawQuery = q.Encode()

	ctx, cancel := context.WithTimeout(context.Background(), directoryTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("MCP directory answered %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, err
	}
	var parsed registryResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("MCP directory response: %w", err)
	}

	seen := map[string]struct{}{}
	entries := make([]DirectoryEntry, 0, len(parsed.Servers))
	for _, row := range parsed.Servers {
		if row.Server == nil {
			continue
		}
		entry, ok := toDirectoryEntry(*row.Server)
		if !ok {
			continue
		}
		if _, dup := seen[entry.ID]; dup {
			continue
		}
		seen[entry.ID] = struct{}{}
		entries = append(entries, entry)
	}

	directoryCacheMu.Lock()
	directoryCache[key] = cacheEntry{at: time.Now(), entries: append([]DirectoryEntry(nil), entries...)}
	directoryCacheMu.Unlock()
	return entries, nil
}

func toDirectoryEntry(server registryServer) (DirectoryEntry, bool) {
	if strings.TrimSpace(server.Name) == "" {
		return DirectoryEntry{}, false
	}
	name := shortName(server.Name)
	entry := DirectoryEntry{
		ID:          server.Name,
		Name:        name,
		Title:       server.Title,
		Description: server.Description,
		Required:    []string{},
	}
	if entry.Title == "" {
		entry.Title = name
	}
	if server.WebsiteURL != "" {
		entry.URL = server.WebsiteURL
	} else if server.Repository != nil && server.Repository.URL != "" {
		entry.URL = server.Repository.URL
	}

	var setup *setupResult
	for _, remote := range server.Remotes {
		if s := fromRemote(remote); s != nil {
			setup = s
			break
		}
	}
	if setup == nil {
		for _, pkg := range server.Packages {
			if s := fromPackage(pkg); s != nil {
				setup = s
				break
			}
		}
	}
	if setup != nil {
		cfg := setup.config
		entry.Config = &cfg
		entry.Required = setup.required
	}
	return entry, true
}

func fillInputs(inputs []registryInput) (map[string]string, []string) {
	values := map[string]string{}
	var required []string
	for _, input := range inputs {
		if input.Name == "" {
			continue
		}
		value := input.Value
		if value == "" {
			value = input.Default
		}
		if value == "" && !input.IsRequired {
			continue
		}
		values[input.Name] = value
		if value == "" {
			required = append(required, input.Name)
		}
	}
	return values, required
}

func positionalArgs(inputs []registryInput) []string {
	var out []string
	for _, input := range inputs {
		if input.Type == "positional" && input.Value != "" {
			out = append(out, input.Value)
		}
	}
	return out
}

func packageRunner(registryType, id, version string) (command string, args []string, ok bool) {
	switch registryType {
	case "npm":
		arg := id
		if version != "" {
			arg = id + "@" + version
		}
		return "npx", []string{"-y", arg}, true
	case "pypi":
		arg := id
		if version != "" {
			arg = id + "==" + version
		}
		return "uvx", []string{arg}, true
	case "oci":
		image := id
		if version != "" && !strings.Contains(id, ":") {
			image = id + ":" + version
		}
		return "docker", []string{"run", "-i", "--rm", image}, true
	default:
		return "", nil, false
	}
}

func fromRemote(remote registryRemote) *setupResult {
	lower := strings.ToLower(remote.URL)
	if remote.URL == "" || (!strings.HasPrefix(lower, "https://") && !strings.HasPrefix(lower, "http://")) {
		return nil
	}
	headers, required := fillInputs(remote.Headers)
	typ := "http"
	if remote.Type == "sse" {
		typ = "sse"
	}
	return &setupResult{
		config: ServerConfig{
			Type:    typ,
			URL:     remote.URL,
			Headers: headers,
		},
		required: required,
	}
}

func fromPackage(pkg registryPackage) *setupResult {
	transport := "stdio"
	if pkg.Transport != nil && pkg.Transport.Type != "" {
		transport = pkg.Transport.Type
	}
	if transport != "stdio" || pkg.Identifier == "" {
		return nil
	}
	command, args, ok := packageRunner(pkg.RegistryType, pkg.Identifier, pkg.Version)
	if !ok {
		return nil
	}
	env, required := fillInputs(pkg.EnvironmentVariables)
	args = append(args, positionalArgs(pkg.PackageArguments)...)
	return &setupResult{
		config: ServerConfig{
			Type:    "stdio",
			Command: command,
			Args:    args,
			Env:     env,
		},
		required: required,
	}
}

func shortName(name string) string {
	part := name
	if i := strings.LastIndex(name, "/"); i >= 0 {
		part = name[i+1:]
	}
	cleaned := shortNameSanitizer.ReplaceAllString(part, "-")
	cleaned = strings.Trim(cleaned, "-")
	if cleaned == "" {
		return "server"
	}
	return cleaned
}

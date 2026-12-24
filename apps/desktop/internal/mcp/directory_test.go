package mcp

import (
	"reflect"
	"testing"
)

func TestShortName(t *testing.T) {
	tests := []struct {
		in   string
		want string
	}{
		{"io.github.acme/files-mcp", "files-mcp"},
		{"com.example/My Server!", "My-Server"},
		{"plain", "plain"},
		{"org/---", "server"},
		{"a/b/c.d_e", "c.d_e"},
		{"/trailing/", "server"},
		{"weird///name***", "name"},
	}
	for _, tt := range tests {
		t.Run(tt.in, func(t *testing.T) {
			if got := shortName(tt.in); got != tt.want {
				t.Fatalf("shortName(%q)=%q want %q", tt.in, got, tt.want)
			}
		})
	}
}

func TestFromPackage(t *testing.T) {
	tests := []struct {
		name string
		pkg  registryPackage
		ok   bool
		cmd  string
		args []string
		req  []string
	}{
		{
			name: "npm latest",
			pkg: registryPackage{
				RegistryType: "npm",
				Identifier:   "@modelcontextprotocol/server-filesystem",
			},
			ok:   true,
			cmd:  "npx",
			args: []string{"-y", "@modelcontextprotocol/server-filesystem"},
		},
		{
			name: "npm versioned with env",
			pkg: registryPackage{
				RegistryType: "npm",
				Identifier:   "demo-mcp",
				Version:      "1.2.3",
				EnvironmentVariables: []registryInput{
					{Name: "API_KEY", IsRequired: true},
					{Name: "REGION", Value: "us"},
					{Name: "OPTIONAL", IsRequired: false},
				},
				PackageArguments: []registryInput{
					{Type: "positional", Value: "/tmp"},
					{Type: "named", Value: "ignored"},
				},
			},
			ok:   true,
			cmd:  "npx",
			args: []string{"-y", "demo-mcp@1.2.3", "/tmp"},
			req:  []string{"API_KEY"},
		},
		{
			name: "pypi",
			pkg: registryPackage{
				RegistryType: "pypi",
				Identifier:   "mcp-server-git",
				Version:      "0.1.0",
			},
			ok:   true,
			cmd:  "uvx",
			args: []string{"mcp-server-git==0.1.0"},
		},
		{
			name: "oci without tag",
			pkg: registryPackage{
				RegistryType: "oci",
				Identifier:   "ghcr.io/example/mcp",
				Version:      "2",
			},
			ok:   true,
			cmd:  "docker",
			args: []string{"run", "-i", "--rm", "ghcr.io/example/mcp:2"},
		},
		{
			name: "oci already tagged",
			pkg: registryPackage{
				RegistryType: "oci",
				Identifier:   "ghcr.io/example/mcp:latest",
				Version:      "2",
			},
			ok:   true,
			cmd:  "docker",
			args: []string{"run", "-i", "--rm", "ghcr.io/example/mcp:latest"},
		},
		{
			name: "non-stdio rejected",
			pkg: registryPackage{
				RegistryType: "npm",
				Identifier:   "x",
				Transport: &struct {
					Type string `json:"type"`
				}{Type: "sse"},
			},
			ok: false,
		},
		{
			name: "unknown registry",
			pkg: registryPackage{
				RegistryType: "rubygems",
				Identifier:   "x",
			},
			ok: false,
		},
		{
			name: "missing identifier",
			pkg: registryPackage{
				RegistryType: "npm",
			},
			ok: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := fromPackage(tt.pkg)
			if !tt.ok {
				if got != nil {
					t.Fatalf("expected nil, got %+v", got)
				}
				return
			}
			if got == nil {
				t.Fatal("expected setup, got nil")
			}
			if got.config.Command != tt.cmd {
				t.Fatalf("command=%q want %q", got.config.Command, tt.cmd)
			}
			if !reflect.DeepEqual(got.config.Args, tt.args) {
				t.Fatalf("args=%v want %v", got.config.Args, tt.args)
			}
			if !reflect.DeepEqual(got.required, tt.req) {
				if len(got.required) == 0 && len(tt.req) == 0 {
					return
				}
				t.Fatalf("required=%v want %v", got.required, tt.req)
			}
			if got.config.Type != "stdio" {
				t.Fatalf("type=%q want stdio", got.config.Type)
			}
		})
	}
}

func TestFromRemote(t *testing.T) {
	got := fromRemote(registryRemote{
		Type: "sse",
		URL:  "https://example.com/mcp",
		Headers: []registryInput{
			{Name: "Authorization", IsRequired: true},
		},
	})
	if got == nil {
		t.Fatal("expected remote setup")
	}
	if got.config.Type != "sse" || got.config.URL != "https://example.com/mcp" {
		t.Fatalf("unexpected config: %+v", got.config)
	}
	if !reflect.DeepEqual(got.required, []string{"Authorization"}) {
		t.Fatalf("required=%v", got.required)
	}
	if fromRemote(registryRemote{URL: "ftp://x"}) != nil {
		t.Fatal("ftp should be rejected")
	}
}

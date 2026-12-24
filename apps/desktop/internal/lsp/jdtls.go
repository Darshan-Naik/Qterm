package lsp

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"qterm/internal/jdk"
)

const jdtlsURL = "https://download.eclipse.org/jdtls/snapshots/jdt-language-server-latest.tar.gz"

// jdtlsInstallMu keeps two projects from downloading jdtls at once.
var jdtlsInstallMu sync.Mutex

// The Java releases jdtls runs on: current builds need 21, older ones ran on
// 17. Anything before that dies at launch on its module flags.
const (
	jdtlsJava    = 21
	jdtlsMinJava = 17
)

// jdtlsAdapter runs the Eclipse JDT Language Server: a tarball downloaded
// once into the app's data dir, launched through its Equinox launcher jar
// with a per-project workspace. The project may build with any Java; the
// server itself runs on whichever installed JDK is new enough.
type jdtlsAdapter struct{}

func (jdtlsAdapter) id() string          { return "jdtls" }
func (jdtlsAdapter) languages() []string { return []string{"java"} }
func (jdtlsAdapter) detect(projectPath string) (bool, string) {
	if _, err := jdtlsRuntime(projectPath); err != nil {
		return false, err.Error()
	}
	return true, ""
}

// jdtlsRuntime picks the JDK to run jdtls on: the project's own when it is
// new enough, else the newest installed.
func jdtlsRuntime(projectPath string) (jdk.JDK, error) {
	candidates := jdk.Installed()
	if own, ok := jdk.OfBinary(whichIn("java", projectPath)); ok {
		candidates = append([]jdk.JDK{own}, candidates...)
	}
	return pickJdtlsRuntime(candidates)
}

// pickJdtlsRuntime takes the first candidate when it will do, else the newest.
func pickJdtlsRuntime(candidates []jdk.JDK) (jdk.JDK, error) {
	var best jdk.JDK
	for i, c := range candidates {
		if i == 0 && c.Major >= jdtlsJava {
			return c, nil
		}
		if c.Major > best.Major {
			best = c
		}
	}
	switch {
	case best.Major >= jdtlsMinJava:
		return best, nil
	case best.Major > 0:
		return jdk.JDK{}, fmt.Errorf("Needs Java %d or newer (found Java %d)", jdtlsJava, best.Major)
	default:
		return jdk.JDK{}, fmt.Errorf("Needs Java %d or newer", jdtlsJava)
	}
}

func (jdtlsAdapter) resolve(ctx resolveContext) (LaunchSpec, error) {
	runtimeJdk, err := jdtlsRuntime(ctx.projectPath)
	if err != nil {
		return LaunchSpec{}, err
	}
	home := filepath.Join(ctx.sharedDir, "jdtls")
	launcher, err := ensureJdtls(home, ctx.onProgress)
	if err != nil {
		return LaunchSpec{}, err
	}
	workspace := filepath.Join(ctx.dataDir, "jdtls-workspace")
	if err := os.MkdirAll(workspace, 0o755); err != nil {
		return LaunchSpec{}, err
	}
	return LaunchSpec{
		Command: runtimeJdk.Java(),
		Env:     []string{"JAVA_HOME=" + runtimeJdk.Home},
		Args: []string{
			"-Declipse.application=org.eclipse.jdt.ls.core.id1",
			"-Dosgi.bundles.defaultStartLevel=4",
			"-Declipse.product=org.eclipse.jdt.ls.core.product",
			"-Dlog.level=ALL",
			"-Xmx1G",
			"--add-modules=ALL-SYSTEM",
			"--add-opens", "java.base/java.util=ALL-UNNAMED",
			"--add-opens", "java.base/java.lang=ALL-UNNAMED",
			"-jar", launcher,
			"-configuration", filepath.Join(home, jdtlsConfigDir(home)),
			"-data", workspace,
		},
	}, nil
}

// jdtlsConfigDir is the launcher's config folder for this machine; newer
// builds ship separate ones for arm64.
func jdtlsConfigDir(home string) string {
	if runtime.GOARCH == "arm64" && runtime.GOOS != "windows" {
		name := "config_linux_arm"
		if runtime.GOOS == "darwin" {
			name = "config_mac_arm"
		}
		if st, err := os.Stat(filepath.Join(home, name)); err == nil && st.IsDir() {
			return name
		}
	}
	switch runtime.GOOS {
	case "darwin":
		return "config_mac"
	case "windows":
		return "config_win"
	default:
		return "config_linux"
	}
}

// ensureJdtls downloads and unpacks jdtls into home unless it is there, and
// returns the launcher jar.
func ensureJdtls(home string, onProgress func(string)) (string, error) {
	jdtlsInstallMu.Lock()
	defer jdtlsInstallMu.Unlock()
	plugins := filepath.Join(home, "plugins")
	if jar := findByPrefix(plugins, "org.eclipse.equinox.launcher_", ".jar"); jar != "" {
		return jar, nil
	}
	if err := os.MkdirAll(home, 0o755); err != nil {
		return "", err
	}
	onProgress("Downloading jdtls…")
	tarball := filepath.Join(filepath.Dir(home), "jdtls-latest.tar.gz")
	if err := downloadToFile(jdtlsURL, tarball); err != nil {
		return "", err
	}
	defer os.Remove(tarball)
	onProgress("Extracting jdtls…")
	if out, err := exec.Command("tar", "-xzf", tarball, "-C", home).CombinedOutput(); err != nil {
		return "", fmt.Errorf("extracting jdtls failed: %s", trimErr(out))
	}
	jar := findByPrefix(plugins, "org.eclipse.equinox.launcher_", ".jar")
	if jar == "" {
		return "", fmt.Errorf("jdtls launcher jar not found after extraction")
	}
	return jar, nil
}

// findByPrefix returns the first file in dir named prefix…suffix.
func findByPrefix(dir, prefix, suffix string) string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	for _, e := range entries {
		name := e.Name()
		if strings.HasPrefix(name, prefix) && strings.HasSuffix(name, suffix) {
			return filepath.Join(dir, name)
		}
	}
	return ""
}

func downloadToFile(url, dest string) error {
	client := &http.Client{Timeout: 10 * time.Minute}
	resp, err := client.Get(url)
	if err != nil {
		return fmt.Errorf("download failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download failed (%d) for %s", resp.StatusCode, url)
	}
	tmp := dest + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		f.Close()
		os.Remove(tmp)
		return fmt.Errorf("download failed: %w", err)
	}
	if err := f.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dest)
}

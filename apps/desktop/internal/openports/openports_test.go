package openports

import (
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestReadingTheKernelsTable(t *testing.T) {
	const table = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:0BB8 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 111 1 0 100 0 0 10 0
   1: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 222 1 0 100 0 0 10 0
   2: 0100007F:0BB8 0100007F:C350 01 00000000:00000000 00:00000000 00000000  1000        0 333 1 0 100 0 0 10 0
`
	if got := listeningIn(table, 1000); !reflect.DeepEqual(got, map[string]int{"111": 3000}) {
		t.Errorf("read %v", got)
	}
}

func TestReadingLsof(t *testing.T) {
	got := readLsof("p10\ncnode\nf20\nn*:3000\nf21\nn[::1]:5173\np11\ncPython\nf3\nn127.0.0.1:8000\n")
	want := []listener{{Port{3000, "node", ""}, 10}, {Port{5173, "node", ""}, 10}, {Port{8000, "Python", ""}, 11}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("read %+v", got)
	}
}

func TestOnlyTheUsersServersAreListed(t *testing.T) {
	found := []listener{
		{Port{3000, "node", "/home/me/api"}, 1},
		{Port{3000, "node", "/home/me/api"}, 1}, // on IPv6 too
		{Port{80, "nginx", "/home/me/api"}, 2},
		{Port{7000, "rapportd", "/"}, 3},
		{Port{7001, "agent", "/home/me"}, 4},
		{Port{7002, "helper", "/home/me/Library/Foo"}, 5},
		{Port{4000, "qterm", "/home/me/x"}, 99},
		{Port{7003, "other", "/home/meow/x"}, 6},
	}
	if got := servers(found, "/home/me", 99); !reflect.DeepEqual(got, []Port{{3000, "node", "/home/me/api"}}) {
		t.Errorf("listed %+v", got)
	}
}

// helper listens until it is killed.
func TestMain(m *testing.M) {
	if at := os.Getenv("LISTEN_TEST"); at != "" {
		l, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			os.Exit(1)
		}
		_ = os.WriteFile(at, []byte(l.Addr().String()), 0o600)
		time.Sleep(time.Minute)
	}
	os.Exit(m.Run())
}

func TestARealServerIsFound(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dir := filepath.Join(home, "shop")
	_ = os.Mkdir(dir, 0o755)
	at := filepath.Join(home, "addr")
	cmd := exec.Command(os.Args[0])
	cmd.Dir, cmd.Env = dir, append(os.Environ(), "LISTEN_TEST="+at)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = cmd.Process.Kill(); _ = cmd.Wait() }()
	var addr []byte
	for range 100 {
		if addr, _ = os.ReadFile(at); len(addr) > 0 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	got, err := List(t.Context())
	if err != nil || len(got) != 1 || filepath.Base(got[0].Folder) != "shop" {
		t.Fatalf("found %+v (%v), want the one on %s", got, err, addr)
	}
}

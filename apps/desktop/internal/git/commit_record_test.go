package git

import "testing"

func TestReadCommitRecord(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "a.txt", "a\n")
	gitCmd(t, dir, "add", "-A")
	gitCmd(t, dir, "commit", "-m", "first", "-m", "the body")
	gitCmd(t, dir, "remote", "add", "origin", "git@github.com:o/r.git")
	head := gitOut(t, dir, "rev-parse", "HEAD")
	info := ReadCommitRecord(dir, head)
	if info == nil || info.Subject != "first" || info.Body != "the body" || info.Author == "" || info.TS == 0 || len(info.Files) != 1 {
		t.Fatalf("info: %+v", info)
	}
	if info.URL != "https://github.com/o/r/commit/"+head {
		t.Fatalf("url: %q", info.URL)
	}
	if ReadCommitRecord(dir, "--all") != nil {
		t.Fatal("accepted a flag")
	}
}

func TestRemoteWebURLDropsCredentials(t *testing.T) {
	for in, want := range map[string]string{
		"git@github.com:o/r.git":               "https://github.com/o/r",
		"https://tok@github.com/o/r.git":       "https://github.com/o/r",
		"ssh://git@gitlab.example.com/g/r.git": "https://gitlab.example.com/g/r",
		"/local/path":                          "",
	} {
		if got := remoteWebURL(in); got != want {
			t.Errorf("remoteWebURL(%q) = %q, want %q", in, got, want)
		}
	}
}

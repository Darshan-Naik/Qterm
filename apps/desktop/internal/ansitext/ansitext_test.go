package ansitext

import "testing"

func TestPlain(t *testing.T) {
	for name, tc := range map[string]struct{ in, want string }{
		"colours":          {"\x1b[1;31merror\x1b[0m: no\r\n", "error: no\n"},
		"titles and links": {"\x1b]0;make\x07\x1b]8;;https://a.b\x1b\\site\x1b]8;;\x1b\\", "site"},
		"progress":         {"10%\r50%\r100%\r\ndone", "100%\ndone"},
		"backspace":        {"ab\bc", "ac"},
		"charset choice":   {"a\x1b(B\x1b[mb", "ab"},
		"keypad modes":     {"\x1b=$ ls\x1b>\r\nx", "$ ls\nx"},
		"zsh prompt":       {"%      \r \r\x1b[0m~ $ e\becho hi", "~ $ echo hi"},
		"cut off":          {"ok\x1b[3", "ok"},
		"control bytes":    {"a\x07b\tc\x00", "ab\tc"},
		"utf-8":            {"\x1b[32m✓\x1b[m né", "✓ né"},
		"empty":            {"", ""},
	} {
		if got := Plain([]byte(tc.in)); got != tc.want {
			t.Errorf("%s: %q, want %q", name, got, tc.want)
		}
	}
}

package webdoor

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
)

func door(t *testing.T) (s *Server, base, key string) {
	t.Helper()
	s = &Server{
		Pages: fstest.MapFS{"index.html": {Data: []byte("window")}, "browser.html": {Data: []byte("browser")}, "assets/a.js": {Data: []byte("1")}},
		Serve: func(c io.ReadWriteCloser) { _, _ = io.Copy(c, c) },
	}
	url, err := s.Open()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	base, key, _ = strings.Cut(url, "/#key=")
	return s, base, key
}

func ask(t *testing.T, method, url, body string, headers map[string]string) (int, string) {
	t.Helper()
	r, _ := http.NewRequest(method, url, strings.NewReader(body))
	for k, v := range headers {
		if k == "Host" {
			r.Host = v
		} else {
			r.Header.Set(k, v)
		}
	}
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(out)
}

func TestTheKeyWorksOnceAndOnlyFromItsOwnPage(t *testing.T) {
	_, base, key := door(t)
	login, body := base+"/engine/login", `{"key":"`+key+`"}`
	own := map[string]string{"Origin": base}
	for name, tc := range map[string]struct {
		headers map[string]string
		body    string
		want    int
	}{
		"another site":         {map[string]string{"Origin": "https://evil.example"}, body, 403},
		"no page at all":       {nil, body, 403},
		"a name pointed here":  {map[string]string{"Origin": base, "Host": "evil.example"}, body, 403},
		"somebody guessing":    {own, `{"key":"00"}`, 401},
		"nothing that is read": {own, `x`, 400},
	} {
		if code, _ := ask(t, "POST", login, tc.body, tc.headers); code != tc.want {
			t.Errorf("%s: %d, want %d", name, code, tc.want)
		}
	}
	if code, got := ask(t, "POST", login, body, own); code != 200 || !strings.Contains(got, "token") {
		t.Fatalf("its own page: %d %s", code, got)
	}
	if code, _ := ask(t, "POST", login, body, own); code != 401 {
		t.Errorf("a key used twice: %d", code)
	}
}

func TestAnOldKeyIsNoGood(t *testing.T) {
	s, _, key := door(t)
	for k := range s.keys {
		s.keys[k] = time.Now().Add(-time.Second)
	}
	if _, ok := s.trade(key); ok {
		t.Error("let in on an opening long past")
	}
}

func TestABrowserGetsItsOwnPage(t *testing.T) {
	_, base, _ := door(t)
	if code, got := ask(t, "GET", base+"/", "", nil); code != 200 || got != "browser" {
		t.Errorf("%d %s", code, got)
	}
	if code, got := ask(t, "GET", base+"/assets/a.js", "", nil); code != 200 || got != "1" {
		t.Errorf("%d %s", code, got)
	}
	if code, _ := ask(t, "GET", base+"/", "", map[string]string{"Host": "evil.example"}); code != 403 {
		t.Errorf("by another name: %d", code)
	}
}

func TestLinkingTakesTheToken(t *testing.T) {
	s, base, key := door(t)
	token, _ := s.trade(key)
	link := func(say, origin string) (string, error) {
		ctx, done := context.WithTimeout(t.Context(), 5*time.Second)
		defer done()
		c, _, err := websocket.Dial(ctx, base+"/engine/link", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}})
		if err != nil {
			return "", err
		}
		defer c.CloseNow()
		_ = c.Write(ctx, websocket.MessageText, []byte(say))
		_ = c.Write(ctx, websocket.MessageBinary, []byte("hi"))
		_, got, err := c.Read(ctx)
		return string(got), err
	}
	if got, err := link(token, base); err != nil || got != "hi" {
		t.Errorf("let in: %q, %v", got, err)
	}
	if _, err := link("wrong", base); err == nil {
		t.Error("linked without the token")
	}
	if _, err := link(token, "https://evil.example"); err == nil {
		t.Error("linked from another site")
	}
	s.Close()
	if s.knows(token) {
		t.Error("the token outlived the door")
	}
}

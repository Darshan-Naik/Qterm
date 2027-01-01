package tailnet_test

import (
	"reflect"
	"testing"

	"qterm/internal/tailnet"
	"qterm/internal/tailnet/tailnettest"
)

const target = "http://127.0.0.1:4000"

func TestAnEntryIsAddedAndOnlyThatRemoved(t *testing.T) {
	fake := tailnettest.Install(t)
	theirs := tailnettest.Config{
		TCP: map[string]map[string]bool{"443": {"HTTPS": true}},
		Web: map[string]tailnettest.Web{tailnettest.Name + ":443": {Handlers: map[string]tailnettest.Handler{"/": {Proxy: "http://127.0.0.1:3000"}}}},
	}
	fake.Serve(theirs)
	if err := tailnet.Serve(t.Context(), 19543, target); err != nil {
		t.Fatal(err)
	}
	s, err := tailnet.ReadServed(t.Context())
	if err != nil || !s.Ours(19543, target) || !s.Taken(19543) || !s.Taken(443) || s.Taken(8443) {
		t.Errorf("%+v %v", s, err)
	}
	if s.Ours(443, target) || s.Ours(19543, "http://127.0.0.1:4001") || s.Ours(8443, target) {
		t.Error("took another's for ours")
	}
	if err := tailnet.Unserve(t.Context(), 19543); err != nil {
		t.Fatal(err)
	}
	if got := fake.Served(); !reflect.DeepEqual(got, theirs) {
		t.Errorf("left %+v", got)
	}
}

func TestWhatTheInternetReachesIsSeen(t *testing.T) {
	fake := tailnettest.Install(t)
	fake.Serve(tailnettest.Config{AllowFunnel: map[string]bool{tailnettest.Name + ":19543": true, tailnettest.Name + ":443": false}})
	s, err := tailnet.ReadServed(t.Context())
	if err != nil || !s.Public(19543) || s.Public(443) || s.Public(8443) {
		t.Errorf("%+v %v", s, err)
	}
}

func TestWhatIsServedFromATerminalCountsToo(t *testing.T) {
	fake := tailnettest.Install(t)
	fake.ServeRaw(`{"Foreground":{"x":{"TCP":{"19543":{"HTTPS":true}},"Web":{"mac.tail1.ts.net:19543":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:1"}}}},"AllowFunnel":{"mac.tail1.ts.net:19543":true}}}}`)
	s, err := tailnet.ReadServed(t.Context())
	if err != nil || !s.Taken(19543) || !s.Public(19543) || s.Ours(19543, target) {
		t.Errorf("%+v %v", s, err)
	}
	fake.ServeRaw("Welcome!")
	if _, err := tailnet.ReadServed(t.Context()); err == nil {
		t.Error("what can't be read was taken for nothing")
	}
}

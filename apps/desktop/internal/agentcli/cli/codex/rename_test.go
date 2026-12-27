package codex

import "testing"

func TestNameThread(t *testing.T) {
	rpc := newFakeRPC()
	if err := nameThread(rpc, "th-1", "Login fix"); err != nil {
		t.Fatal(err)
	}
	call, ok := rpc.call("thread/name/set")
	if !ok || call.params["threadId"] != "th-1" || call.params["name"] != "Login fix" {
		t.Fatalf("got %+v", call)
	}
	if rpc.calls[0].method != "initialize" {
		t.Fatalf("the server was not greeted first: %+v", rpc.calls)
	}
}

func TestRenameSessionRefusesAnIDThatIsntOne(t *testing.T) {
	if (adapter{}).RenameSession("", "../etc", "x") == nil {
		t.Fatal("took it")
	}
}

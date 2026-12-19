package claude

import "testing"

func TestRewindFiles(t *testing.T) {
	h := newHarness(t)
	h.replies["rewind_files"] = jsonObj{"canRewind": true, "filesChanged": []any{"a.go", "b.go"}}
	res, err := h.c.RewindFiles("u1", true)
	if err != nil || !res.OK || res.FilesChanged != 2 {
		t.Fatalf("dry run: %+v %v", res, err)
	}
	req := rec(h.waitWritten(t, controlRequest("rewind_files"))["request"])
	if str(req["user_message_id"]) != "u1" || req["dry_run"] != true {
		t.Fatalf("request: %v", req)
	}
	h.replies["rewind_files"] = jsonObj{"canRewind": false, "error": "no snapshot"}
	if res, _ := h.c.RewindFiles("u1", false); res.OK || res.Error != "no snapshot" {
		t.Fatalf("can't: %+v", res)
	}
}

func TestSendRecordedCarriesTheIDAndSteers(t *testing.T) {
	h := newHarness(t)
	h.c.SendRecorded("hi", nil, true, "u-9")
	msg := h.waitWritten(t, func(m jsonObj) bool { return str(m["type"]) == "user" })
	if str(msg["uuid"]) != "u-9" || str(msg["priority"]) != "next" {
		t.Fatalf("user message: %v", msg)
	}
	h.replies["interrupt"] = jsonObj{"still_queued": []any{}, "cancelled": []any{"u-9"}}
	dropped, err := h.c.InterruptCancelQueued()
	if err != nil || len(dropped) != 1 || dropped[0] != "u-9" {
		t.Fatalf("dropped: %v %v", dropped, err)
	}
	req := rec(h.waitWritten(t, controlRequest("interrupt"))["request"])
	if req["cancel_queued"] != true {
		t.Fatalf("interrupt asks to cancel queued: %v", req)
	}
}

package chat

import "testing"

func TestSteerJoinsTheRunningTurnAndSettlesOnTheNextStep(t *testing.T) {
	m, sent := queueManager()
	m.SetSteers("s1", true, nil)
	if _, err := m.SubmitUserSteer("s1", "first", nil, true); err != nil {
		t.Fatal(err)
	}
	queued, err := m.SubmitUserSteer("s1", "also this", nil, true)
	if err != nil || queued {
		t.Fatalf("a steerable agent takes it now: queued=%v err=%v", queued, err)
	}
	got := sent()
	if len(got) != 2 || !got[1].d.Now || got[1].d.UUID == "" {
		t.Fatalf("steered send goes now with an id: %+v", got)
	}
	st := m.Snapshot("s1")
	steered := st.Items[len(st.Items)-1]
	if !st.Steers || !steered.Steered || !steered.Pending || steered.UUID != got[1].d.UUID {
		t.Fatalf("steered item: %+v", steered)
	}
	m.UpsertItem("s1", Item{Kind: "tool", ID: "t1", Status: "done"})
	st = m.Snapshot("s1")
	if it := st.Items[len(st.Items)-2]; it.Pending {
		t.Fatalf("a finished step settles it: %+v", it)
	}
	m.SetWorking("s1", false)
	st = m.Snapshot("s1")
	if st.Items[0].DurationMs == 0 && st.Items[1].DurationMs != 0 {
		t.Fatalf("the turn's time goes on the message that started it: %+v", st.Items)
	}
}

func TestTabQueuesAndUnsteerableAgentQueues(t *testing.T) {
	m, _ := queueManager()
	m.SubmitUserSteer("s1", "first", nil, true)
	if queued, _ := m.SubmitUserSteer("s1", "second", nil, true); !queued {
		t.Fatal("an agent that can't steer queues it")
	}
	m.SetSteers("s1", true, nil)
	if queued, _ := m.SubmitUserSteer("s1", "third", nil, false); !queued {
		t.Fatal("without steer it waits for the turn")
	}
}

func TestRequeueUnreadPutsSteeredBackAtTheFront(t *testing.T) {
	m, sent := queueManager()
	m.SetSteers("s1", true, nil)
	m.SubmitUserSteer("s1", "first", nil, true)
	m.SubmitUser("s1", "queued", nil)
	m.mu.Lock()
	m.chats["s1"].queue = nil
	m.mu.Unlock()
	m.SubmitUserSteer("s1", "steered", nil, true)
	uuid := sent()[1].d.UUID
	last := m.LastItemID("s1")
	back := m.RequeueUnread("s1", []string{uuid})
	if back[last] == "" {
		t.Fatalf("the dropped message is handed back: %+v", back)
	}
	st := m.Snapshot("s1")
	if len(st.Queued) != 1 || st.Queued[0].Text != "steered" {
		t.Fatalf("queued at the front: %+v", st.Queued)
	}
	for _, it := range st.Items {
		if it.ID == last {
			t.Fatal("it comes off the timeline")
		}
	}
}

func TestSentImagesGetThumbnails(t *testing.T) {
	m, _ := queueManager()
	// A 1x1 PNG.
	png := "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
	m.SubmitUser("s1", "look", []Image{{MediaType: "image/png", Data: png}, {MediaType: MediaTypePDF, Data: "eA=="}})
	it := m.Snapshot("s1").Items[0]
	if it.ImageCount != 2 || len(it.Thumbnails) != 1 || len(it.Images) != 1 {
		t.Fatalf("one thumbnail for the image, none for the PDF: %+v", it)
	}
}

func TestMidTurnChangesRideOnTheSnapshot(t *testing.T) {
	m, _ := queueManager()
	if m.Snapshot("s1").MidTurn != nil {
		t.Fatal("absent until an agent is running")
	}
	m.SetSteers("s1", false, &MidTurnChanges{PermissionMode: true})
	got := m.Snapshot("s1").MidTurn
	if got == nil || !got.PermissionMode || got.Model || got.Effort {
		t.Fatalf("snapshot carries what applies mid-turn: %+v", got)
	}
	m.SetSteers("s1", false, nil)
	if m.Snapshot("s1").MidTurn != nil {
		t.Fatal("cleared when the agent closes")
	}
}

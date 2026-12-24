package notch

import "testing"

func TestActivityForUser(t *testing.T) {
	is := func(ids ...string) func(string) bool {
		return func(id string) bool {
			for _, x := range ids {
				if x == id {
					return true
				}
			}
			return false
		}
	}
	rows := func(ids ...string) (out []Row) {
		for _, id := range ids {
			out = append(out, Row{SessionID: id})
		}
		return out
	}
	got := Activity{
		Waiting: rows("mine", "bot", "worker-stuck", "worker-asking"),
		Running: rows("mine", "bot", "worker-busy"),
		Done:    rows("mine", "bot", "worker-over"),
	}.ForUser(is("bot"), is("worker-stuck", "worker-asking", "worker-busy", "worker-over"), is("worker-stuck"))
	ids := func(rows []Row) (s string) {
		for _, r := range rows {
			s += r.SessionID + " "
		}
		return s
	}
	if s := ids(got.Waiting); s != "mine bot worker-stuck " {
		t.Errorf("waiting: %s", s)
	}
	if s := ids(got.Running); s != "mine " {
		t.Errorf("running: %s", s)
	}
	if s := ids(got.Done); s != "mine bot " {
		t.Errorf("done: %s", s)
	}
}

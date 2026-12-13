package keepawake

import "testing"

func TestSetOffIsIdempotent(t *testing.T) {
	if err := Set(false); err != nil {
		t.Fatal(err)
	}
	if Active() {
		t.Fatal("expected off")
	}
}

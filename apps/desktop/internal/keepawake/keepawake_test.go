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

func TestIsBatteryLow(t *testing.T) {
	for report, want := range map[string]bool{
		"Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t9%; discharging; 0:20": true,
		"Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t10%; discharging":      true,
		"Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t64%; discharging":      false,
		"Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t4%; charging":               false,
		"Now drawing from 'AC Power'": false,
		"":                            false,
	} {
		if got := isBatteryLow(report); got != want {
			t.Errorf("%q: got %v", report, got)
		}
	}
}

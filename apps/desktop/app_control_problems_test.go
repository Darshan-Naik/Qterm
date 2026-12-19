package main

import "testing"

func TestProblemsViewSortsErrorsFirstAndCounts(t *testing.T) {
	diag := func(sev float64, line float64, msg string) map[string]any {
		return map[string]any{
			"severity": sev, "message": msg, "code": float64(2322), "source": "ts",
			"range": map[string]any{"start": map[string]any{"line": line, "character": float64(3)}},
		}
	}
	view := problemsView([]interface{}{diag(2, 1, "unused"), diag(1, 9, "type"), diag(1, 4, "syntax"), map[string]any{"message": ""}})
	if view["errors"] != 2 || view["warnings"] != 1 {
		t.Fatalf("counts = %v/%v", view["errors"], view["warnings"])
	}
	problems := view["problems"].([]map[string]any)
	if len(problems) != 3 || problems[0]["message"] != "syntax" || problems[1]["message"] != "type" || problems[2]["message"] != "unused" {
		t.Fatalf("order = %v", problems)
	}
	if problems[0]["line"] != 5 || problems[0]["column"] != 4 || problems[0]["code"] != "2322" {
		t.Fatalf("first = %v", problems[0])
	}
	if problemsView(nil)["problems"] != nil {
		t.Fatal("empty view should have no problems list")
	}
}

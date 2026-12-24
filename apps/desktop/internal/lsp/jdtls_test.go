package lsp

import (
	"testing"

	"qterm/internal/jdk"
)

func TestPickJdtlsRuntime(t *testing.T) {
	cases := []struct {
		name string
		have []int
		want int
	}{
		{"the project's own is new enough", []int{21, 25}, 21},
		{"the project builds with an old one", []int{8, 17, 24}, 24},
		{"only an older one that still works", []int{8, 17}, 17},
		{"too old", []int{8, 11}, 0},
		{"none", nil, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var have []jdk.JDK
			for _, major := range tc.have {
				have = append(have, jdk.JDK{Home: "/jdk", Major: major})
			}
			got, err := pickJdtlsRuntime(have)
			if got.Major != tc.want || (err != nil) != (tc.want == 0) {
				t.Fatalf("got %+v, %v", got, err)
			}
		})
	}
}

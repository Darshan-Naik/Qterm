package config

import (
	"reflect"
	"testing"
)

func TestNormalizeBarLayout(t *testing.T) {
	tests := []struct {
		name string
		in   *BarLayout
		want *BarLayout
	}{
		{"nothing changed", nil, nil},
		{"empty", &BarLayout{}, nil},
		{"unknown areas only", &BarLayout{Areas: map[string][]string{"middle": {"a"}}}, nil},
		{
			"an item sits in one area",
			&BarLayout{Areas: map[string][]string{"top-left": {"a", "a", " "}, "bottom-right": {"a", "b"}}},
			&BarLayout{Areas: map[string][]string{"top-left": {"a"}, "bottom-right": {"b"}}},
		},
		{
			"an emptied area is kept",
			&BarLayout{Areas: map[string][]string{"top-right": {}}},
			&BarLayout{Areas: map[string][]string{"top-right": {}}},
		},
		{
			"a hidden item keeps its place",
			&BarLayout{Areas: map[string][]string{"top-right": {"a", "b"}}, Hidden: []string{"b", "b"}},
			&BarLayout{Areas: map[string][]string{"top-right": {"a", "b"}}, Hidden: []string{"b"}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := NormalizeBarLayout(tt.in); !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

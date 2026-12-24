package jsonc

import (
	"encoding/json"
	"reflect"
	"slices"
)

// Merge makes the object in src hold exactly what want holds, touching only
// the values that differ: comments, key order and spacing stay as the user
// left them. A source that isn't a JSON object is an error, never written over.
func Merge(src []byte, want any) ([]byte, error) {
	raw, err := json.Marshal(want)
	if err != nil {
		return nil, err
	}
	var target map[string]any
	if err := json.Unmarshal(raw, &target); err != nil {
		return nil, errNotObject
	}
	have := map[string]any{}
	if skipSpace(src, 0) < len(src) {
		if _, err := parsed(src); err != nil {
			return nil, err
		}
		if err := Unmarshal(src, &have); err != nil {
			return nil, err
		}
	}
	return merge(src, have, target, nil)
}

func merge(src []byte, have, want map[string]any, path []string) ([]byte, error) {
	var err error
	for _, key := range sortedKeys(have) {
		if _, keep := want[key]; keep {
			continue
		}
		if src, err = Delete(src, append(slices.Clone(path), key)...); err != nil {
			return nil, err
		}
	}
	for _, key := range sortedKeys(want) {
		at := append(slices.Clone(path), key)
		old, had := have[key]
		if had && reflect.DeepEqual(old, want[key]) {
			continue
		}
		oldObj, wasObj := old.(map[string]any)
		newObj, isObj := want[key].(map[string]any)
		if wasObj && isObj {
			src, err = merge(src, oldObj, newObj, at)
		} else {
			src, err = Set(src, want[key], at...)
		}
		if err != nil {
			return nil, err
		}
	}
	return src, nil
}

func sortedKeys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

//go:build !darwin

package fsx

func startProjectWatcher(_ string, _ func(relPath string)) projectWatcher {
	return nil
}

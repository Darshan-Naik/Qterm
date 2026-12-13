//go:build !darwin && !windows

package loginitem

func get() Status {
	return Status{Supported: false, Enabled: false}
}

func set(bool) Status {
	return Status{Supported: false, Enabled: false}
}

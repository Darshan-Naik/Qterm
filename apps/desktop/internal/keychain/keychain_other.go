//go:build !darwin

package keychain

func Get(service, account string) ([]byte, error)    { return nil, ErrUnavailable }
func Set(service, account string, data []byte) error { return ErrUnavailable }
func ConfirmOwner(reason string) error               { return nil }

package browser

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"sync"

	"qterm/internal/keychain"
)

// Saved passwords are sealed with AES-256-GCM under a key kept in the login
// keychain, made the first time one is saved.
const (
	passwordKeyService = "Qterm Browser Passwords"
	passwordKeyAccount = "encryption-key"
)

type gcmSealer struct{ aead cipher.AEAD }

func newGCMSealer(key []byte) (*gcmSealer, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &gcmSealer{aead: aead}, nil
}

func (s *gcmSealer) Seal(plain string) (string, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(s.aead.Seal(nonce, nonce, []byte(plain), nil)), nil
}

func (s *gcmSealer) Open(sealed string) (string, error) {
	b, err := base64.StdEncoding.DecodeString(sealed)
	if err != nil {
		return "", err
	}
	n := s.aead.NonceSize()
	if len(b) < n {
		return "", errors.New("sealed value too short")
	}
	plain, err := s.aead.Open(nil, b[:n], b[n:], nil)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

var (
	keychainSealerMu sync.Mutex
	keychainSealer   *gcmSealer
)

// KeychainSealer returns the sealer keyed from the login keychain, making the
// key on first use. A failure isn't remembered, so a keychain that was locked
// works once it's unlocked.
func KeychainSealer() (Sealer, error) {
	keychainSealerMu.Lock()
	defer keychainSealerMu.Unlock()
	if keychainSealer != nil {
		return keychainSealer, nil
	}
	key, err := keychain.Get(passwordKeyService, passwordKeyAccount)
	if errors.Is(err, keychain.ErrNotFound) {
		key = make([]byte, 32)
		if _, err = rand.Read(key); err == nil {
			err = keychain.Set(passwordKeyService, passwordKeyAccount, key)
		}
	}
	if err != nil {
		return nil, err
	}
	if len(key) != 32 {
		return nil, errors.New("the keychain's password key is damaged")
	}
	s, err := newGCMSealer(key)
	if err != nil {
		return nil, err
	}
	keychainSealer = s
	return s, nil
}

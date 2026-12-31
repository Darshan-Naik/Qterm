//go:build !darwin

package notify

type stubPoster struct {
	onActivate ActivateHandler
}

func newPoster() Poster { return &stubPoster{} }

func (s *stubPoster) RequestAuth()                    {}
func (s *stubPoster) Post(Note)                       {}
func (s *stubPoster) Remove(...string)                {}
func (s *stubPoster) SetBadge(int)                    {}
func (s *stubPoster) SetOnActivate(h ActivateHandler) { s.onActivate = h }
func (s *stubPoster) SetOnActiveChange(func())        {}
func (s *stubPoster) SetOnAnswer(AnswerHandler)       {}
func (s *stubPoster) AppActive() bool                 { return true }
func (s *stubPoster) BringToFront()                   {}

// AuthStatus is unknown off macOS.
func AuthStatus() string { return "unknown" }

// AskAuth is a no-op off macOS.
func AskAuth() bool { return false }

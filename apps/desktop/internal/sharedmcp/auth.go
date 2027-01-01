package sharedmcp

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// auth is a server's sign-in: what it gave, and what it takes to renew it.
type auth struct {
	// For is the address it was made with. It is no good for any other.
	For string `json:"for"`
	// Resource names the server to the one that signs in.
	Resource      string `json:"resource"`
	Issuer        string `json:"issuer"`
	TokenEndpoint string `json:"tokenEndpoint"`
	client
	Scope string `json:"scope,omitempty"`
	// Wanted is what a call was refused for not having: the next sign-in asks
	// for it too.
	Wanted       string `json:"wanted,omitempty"`
	AccessToken  string `json:"accessToken,omitempty"`
	RefreshToken string `json:"refreshToken,omitempty"`
	ExpiresAt    int64  `json:"expiresAt,omitempty"` // unix seconds, 0 when it didn't say
}

// client is the app as the one that signs in knows it.
type client struct {
	ClientID     string `json:"clientId,omitempty"`
	ClientSecret string `json:"clientSecret,omitempty"`
	// Method is how it proves it is that client: none, client_secret_post or
	// client_secret_basic.
	Method string `json:"clientAuth,omitempty"`
}

const (
	// renewBefore is how long before its end a sign-in is renewed.
	renewBefore   = time.Minute
	renewWithin   = 30 * time.Second
	signInMessage = "Authentication required: sign in to %s in Qterm, in Settings under MCP servers."
)

// SignInError: the user has to sign in before the server can be used.
type SignInError struct{ Name string }

func (e SignInError) Error() string { return strings.ReplaceAll(signInMessage, "%s", e.Name) }

func (a auth) ends(within time.Duration) bool {
	return a.ExpiresAt > 0 && time.Now().Add(within).Unix() >= a.ExpiresAt
}

func (s *Store) auth(server Server) (auth, error) {
	var a auth
	if err := readJSON(s.authPath(server.ID), &a); err != nil {
		return auth{}, err
	}
	if a.For != server.Config.URL {
		return auth{}, nil
	}
	return a, nil
}

// SignedIn reports whether there is a sign-in that is good, or can be renewed.
func (s *Store) SignedIn(server Server) bool {
	a, err := s.auth(server)
	return err == nil && a.AccessToken != "" && (a.RefreshToken != "" || !a.ends(0))
}

// SignOut forgets a server's sign-in.
func (s *Store) SignOut(id string) error {
	path := s.authPath(id)
	if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), renewWithin+5*time.Second)
	defer cancel()
	return s.locked(ctx, path, func() error { return os.Remove(path) })
}

// bearer is the token to call a server with, renewed when it is due; "" for a
// server nobody signed in to. rejected is one the server just refused.
func (s *Store) bearer(ctx context.Context, hc *http.Client, server Server, rejected string) (string, error) {
	a, err := s.auth(server)
	if err != nil {
		return "", err
	}
	good := func(a auth) bool {
		return a.AccessToken == "" || a.AccessToken != rejected && !a.ends(renewBefore)
	}
	if good(a) {
		return a.AccessToken, nil
	}
	ctx, cancel := context.WithTimeout(ctx, renewWithin)
	defer cancel()
	err = s.locked(ctx, s.authPath(server.ID), func() error {
		// Another agent's process may have renewed it, or the user signed out,
		// while this one waited.
		if a, err = s.auth(server); err != nil || good(a) {
			return err
		}
		if a.RefreshToken == "" {
			if a.AccessToken != rejected && !a.ends(0) {
				return nil
			}
			return SignInError{server.Name}
		}
		got, err := renew(ctx, hc, server, a)
		var refused *refusal
		if errors.As(err, &refused) && refused.signInOver() {
			a.AccessToken, a.RefreshToken = "", ""
			if err := writeJSON(s.authPath(server.ID), a); err != nil {
				return err
			}
			return SignInError{server.Name}
		}
		if err != nil {
			if a.AccessToken != rejected && !a.ends(0) {
				return nil // it has a little time left
			}
			return err
		}
		// Kept before it is used: the one it replaces is gone by now, and a
		// process that ends here would take the sign-in with it.
		a = got
		return writeJSON(s.authPath(server.ID), a)
	})
	if err != nil {
		return "", err
	}
	return a.AccessToken, nil
}

func renew(ctx context.Context, hc *http.Client, server Server, a auth) (auth, error) {
	form := url.Values{"grant_type": {"refresh_token"}, "refresh_token": {a.RefreshToken}, "resource": {a.Resource}}
	got, err := askForToken(ctx, hc, server, a.TokenEndpoint, a.client, form)
	if err != nil {
		return a, err
	}
	a.take(got)
	return a, nil
}

// take keeps what a token answer gave. One that leaves the refresh token or the
// scope out means the ones it had.
func (a *auth) take(got tokenAnswer) {
	a.AccessToken, a.ExpiresAt = got.AccessToken, 0
	if got.RefreshToken != "" {
		a.RefreshToken = got.RefreshToken
	}
	if got.Scope != "" {
		a.Scope = got.Scope
	}
	if got.ExpiresIn > 0 {
		a.ExpiresAt = time.Now().Unix() + int64(got.ExpiresIn)
	}
}

// wants notes the scopes a call was refused for not having.
func (s *Store) wants(ctx context.Context, server Server, scope string) {
	if scope == "" {
		return
	}
	_ = s.locked(ctx, s.authPath(server.ID), func() error {
		a, err := s.auth(server)
		if err != nil || a.AccessToken == "" {
			return err
		}
		a.Wanted = joinScopes(a.Wanted, scope)
		return writeJSON(s.authPath(server.ID), a)
	})
}

func joinScopes(lists ...string) string {
	var out []string
	seen := map[string]bool{}
	for _, scope := range strings.Fields(strings.Join(lists, " ")) {
		if !seen[scope] {
			seen[scope] = true
			out = append(out, scope)
		}
	}
	return strings.Join(out, " ")
}

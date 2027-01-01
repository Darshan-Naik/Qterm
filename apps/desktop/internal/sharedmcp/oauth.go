package sharedmcp

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"qterm/internal/appmode"
)

// Signing in to a server, as the MCP authorization spec has it: the server says
// who signs in for it (RFC 9728), that one says where (RFC 8414 or OpenID), the
// app registers itself there (RFC 7591) and the user agrees in the browser.

const (
	clientName  = "Qterm"
	oauthWithin = 15 * time.Second
	oauthMost   = 1 << 20

	authNone  = "none"
	authPost  = "client_secret_post"
	authBasic = "client_secret_basic"
)

// challenge is what a 401 or 403 says of signing in.
type challenge struct{ metadata, scope, problem string }

var challengeParam = regexp.MustCompile(`([A-Za-z_]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,"]+))`)

func readChallenge(h http.Header) challenge {
	var c challenge
	for _, line := range h.Values("WWW-Authenticate") {
		for _, m := range challengeParam.FindAllStringSubmatch(line, -1) {
			value := m[3]
			if m[2] != "" {
				value = strings.NewReplacer(`\"`, `"`, `\\`, `\`).Replace(m[2])
			}
			switch strings.ToLower(m[1]) {
			case "resource_metadata":
				c.metadata = cmp.Or(c.metadata, value)
			case "scope":
				c.scope = cmp.Or(c.scope, value)
			case "error":
				c.problem = cmp.Or(c.problem, value)
			}
		}
	}
	return c
}

// signInPlan is where and how to sign in to one server.
type signInPlan struct {
	resource, scope string
	asMetadata
}

type asMetadata struct {
	Issuer            string   `json:"issuer"`
	AuthorizeEndpoint string   `json:"authorization_endpoint"`
	TokenEndpoint     string   `json:"token_endpoint"`
	RegisterEndpoint  string   `json:"registration_endpoint"`
	Scopes            []string `json:"scopes_supported"`
	Challenges        []string `json:"code_challenge_methods_supported"`
	TokenAuth         []string `json:"token_endpoint_auth_methods_supported"`
	SaysIssuer        bool     `json:"authorization_response_iss_parameter_supported"`
}

var (
	errNoSignIn = errors.New("This server doesn’t say how to sign in to it. It may need a key in a header instead.")
	errNoClient = errors.New("This server doesn’t let apps register themselves. Create an OAuth client for it, and add its client ID to the server’s settings.")
)

// secure takes an address a sign-in may go to: https, or plain http on this
// computer for a server that runs here itself.
func secure(raw string, server *url.URL) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" {
		return nil, errors.New("The sign-in has an address that isn’t valid.")
	}
	if u.Scheme == "https" || u.Scheme == "http" && isLoopback(u) && isLoopback(server) {
		return u, nil
	}
	return nil, errors.New("The sign-in goes over an address that isn’t secure.")
}

func isLoopback(u *url.URL) bool {
	host := u.Hostname()
	ip := net.ParseIP(host)
	return strings.EqualFold(host, "localhost") || ip != nil && ip.IsLoopback()
}

func sameOrigin(a, b *url.URL) bool {
	return strings.EqualFold(a.Scheme, b.Scheme) && strings.EqualFold(a.Hostname(), b.Hostname()) && portOf(a) == portOf(b)
}

func portOf(u *url.URL) string {
	return cmp.Or(u.Port(), map[string]string{"https": "443", "http": "80"}[strings.ToLower(u.Scheme)])
}

// planSignIn finds out how to sign in to the server at address.
func planSignIn(ctx context.Context, hc *http.Client, address string, said challenge) (signInPlan, error) {
	server, err := url.Parse(address)
	if err != nil {
		return signInPlan{}, err
	}
	bare := *server
	bare.Fragment, bare.RawQuery, bare.User = "", "", nil
	plan := signInPlan{resource: strings.TrimSuffix(bare.String(), "/"), scope: said.scope}
	var about struct {
		Resource string   `json:"resource"`
		Servers  []string `json:"authorization_servers"`
		Scopes   []string `json:"scopes_supported"`
	}
	places := []string{said.metadata}
	if said.metadata == "" {
		const known = "/.well-known/oauth-protected-resource"
		places = slices.Compact([]string{wellKnown(&bare, known, true), wellKnown(&bare, known, false)})
	}
	found := false
	for _, place := range places {
		if found, err = getJSON(ctx, hc, place, server, &about); err != nil {
			return plan, err
		}
		if found {
			break
		}
	}
	// A server from before it had to say so signs in at its own address.
	issuer := (&url.URL{Scheme: bare.Scheme, Host: bare.Host}).String()
	if found {
		if about.Resource != "" {
			if !covers(about.Resource, &bare) {
				return plan, errors.New("The server’s sign-in is for another address than its own.")
			}
			plan.resource = about.Resource
		}
		if len(about.Servers) > 0 {
			issuer = about.Servers[0]
		}
		if plan.scope == "" {
			plan.scope = strings.Join(about.Scopes, " ")
		}
	}
	at, err := secure(issuer, server)
	if err != nil {
		return plan, err
	}
	const oauthKnown, openID = "/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"
	places = []string{wellKnown(at, oauthKnown, true), wellKnown(at, openID, true)}
	if strings.Trim(at.Path, "/") != "" {
		places = append(places, strings.TrimSuffix(issuer, "/")+openID)
	}
	found = false
	for _, place := range places {
		if found, err = getJSON(ctx, hc, place, server, &plan.asMetadata); err != nil {
			return plan, err
		}
		if found {
			break
		}
	}
	if !found {
		return plan, errNoSignIn
	}
	// A closing slash is all it may differ by: many write one without meaning it.
	if strings.TrimSuffix(plan.Issuer, "/") != strings.TrimSuffix(issuer, "/") {
		return plan, errors.New("The server’s sign-in says it belongs to someone else, so it isn’t used.")
	}
	for _, endpoint := range []string{plan.AuthorizeEndpoint, plan.TokenEndpoint} {
		if _, err := secure(endpoint, server); err != nil {
			return plan, err
		}
	}
	if !slices.Contains(plan.Challenges, "S256") {
		return plan, errors.New("The server’s sign-in lacks a protection Qterm needs (PKCE), so it isn’t used.")
	}
	if plan.scope != "" && slices.Contains(plan.Scopes, "offline_access") {
		plan.scope = joinScopes(plan.scope, "offline_access")
	}
	return plan, nil
}

// wellKnown puts a well-known path in front of an address's own.
func wellKnown(u *url.URL, known string, withPath bool) string {
	at := url.URL{Scheme: u.Scheme, Host: u.Host, Path: known}
	if path := strings.Trim(u.Path, "/"); withPath && path != "" {
		at.Path += "/" + path
	}
	return at.String()
}

// covers reports whether a sign-in for resource is one for server.
func covers(resource string, server *url.URL) bool {
	u, err := url.Parse(resource)
	if err != nil || !sameOrigin(u, server) {
		return false
	}
	path, own := strings.TrimSuffix(u.Path, "/"), strings.TrimSuffix(server.Path, "/")
	return own == path || strings.HasPrefix(own, path+"/")
}

// getJSON reads a document; found is false where there is none.
func getJSON(ctx context.Context, hc *http.Client, address string, server *url.URL, out any) (found bool, err error) {
	if _, err := secure(address, server); err != nil {
		return false, err
	}
	ctx, cancel := context.WithTimeout(ctx, oauthWithin)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("MCP-Protocol-Version", protocolVersion)
	// It carries nothing secret, so it may be sent on, if only to a safe place.
	follow := *hc
	follow.CheckRedirect = func(next *http.Request, via []*http.Request) error {
		if len(via) > 3 {
			return errors.New("too many redirects")
		}
		_, err := secure(next.URL.String(), server)
		return err
	}
	res, err := follow.Do(req)
	if err != nil {
		return false, plainly(err)
	}
	defer res.Body.Close()
	if res.StatusCode >= 500 {
		return false, fmt.Errorf("Its sign-in answered %s.", res.Status)
	}
	if res.StatusCode != http.StatusOK {
		return false, nil
	}
	// A page for people where a document would be is no document.
	return json.NewDecoder(io.LimitReader(res.Body, oauthMost)).Decode(out) == nil, nil
}

// register has the app known where the user signs in. It is done anew for each
// sign-in: the address the browser comes back to has another port every time.
func register(ctx context.Context, hc *http.Client, plan signInPlan, redirect string, server *url.URL) (client, error) {
	if plan.RegisterEndpoint == "" {
		return client{}, errNoClient
	}
	if _, err := secure(plan.RegisterEndpoint, server); err != nil {
		return client{}, err
	}
	method := authNone
	if len(plan.TokenAuth) > 0 && !slices.Contains(plan.TokenAuth, authNone) {
		method = clientAuth(plan.TokenAuth)
	}
	about := map[string]any{
		"client_name": clientName, "application_type": "native", "redirect_uris": []string{redirect},
		"grant_types": []string{"authorization_code", "refresh_token"}, "response_types": []string{"code"},
		"token_endpoint_auth_method": method,
	}
	if plan.scope != "" {
		about["scope"] = plan.scope
	}
	body, _ := json.Marshal(about)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, plan.RegisterEndpoint, bytes.NewReader(body))
	if err != nil {
		return client{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	var got struct {
		ID     string `json:"client_id"`
		Secret string `json:"client_secret"`
		Method string `json:"token_endpoint_auth_method"`
	}
	if err := ask(hc, req, &got); err != nil {
		return client{}, fmt.Errorf("The server didn’t let Qterm register. %w", err)
	}
	if got.ID == "" {
		return client{}, errors.New("The server didn’t let Qterm register.")
	}
	c := client{ClientID: got.ID, ClientSecret: got.Secret, Method: cmp.Or(got.Method, method)}
	if c.ClientSecret != "" && c.Method == authNone && method != authNone {
		c.Method = method
	}
	return c, nil
}

func clientAuth(offered []string) string {
	if slices.Contains(offered, authPost) {
		return authPost
	}
	return authBasic
}

// ownClient is the client the user made for the app by hand.
func ownClient(server Server, plan signInPlan) (client, error) {
	c := client{ClientID: server.Config.ClientID, ClientSecret: server.Config.ClientSecret, Method: authNone}
	if server.ClientIssuer != "" && server.ClientIssuer != plan.Issuer {
		return c, errors.New("The server now signs in somewhere else than its client ID is for. Create a client there and add its ID.")
	}
	if c.ClientSecret != "" {
		c.Method = clientAuth(plan.TokenAuth)
	}
	return c, nil
}

// seconds is a number some send as text.
type seconds int64

func (s *seconds) UnmarshalJSON(b []byte) error {
	n, err := strconv.ParseFloat(strings.Trim(string(b), `"`), 64)
	if err == nil && n > 0 && n < 1e10 {
		*s = seconds(n)
	}
	return nil // without one it is used until it is refused
}

type tokenAnswer struct {
	AccessToken  string  `json:"access_token"`
	TokenType    string  `json:"token_type"`
	RefreshToken string  `json:"refresh_token"`
	Scope        string  `json:"scope"`
	ExpiresIn    seconds `json:"expires_in"`
}

func askForToken(ctx context.Context, hc *http.Client, server Server, endpoint string, c client, form url.Values) (tokenAnswer, error) {
	var got tokenAnswer
	at, err := url.Parse(server.Config.URL)
	if err != nil {
		return got, err
	}
	if _, err := secure(endpoint, at); err != nil {
		return got, err
	}
	switch c.Method {
	case authBasic:
	case authPost:
		form.Set("client_secret", c.ClientSecret)
		fallthrough
	default:
		form.Set("client_id", c.ClientID)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return got, err
	}
	if c.Method == authBasic {
		req.SetBasicAuth(url.QueryEscape(c.ClientID), url.QueryEscape(c.ClientSecret))
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if err := ask(hc, req, &got); err != nil {
		return got, err
	}
	if got.AccessToken == "" || got.TokenType != "" && !strings.EqualFold(got.TokenType, "bearer") {
		return got, errors.New("The sign-in gave nothing the app can use.")
	}
	return got, nil
}

// refusal is an OAuth endpoint saying no.
type refusal struct {
	status     int
	Code       string `json:"error"`
	Descriptor string `json:"error_description"`
}

func (r *refusal) Error() string {
	said := clip(cmp.Or(r.Descriptor, r.Code), 200)
	if said == "" {
		said = http.StatusText(r.status)
	}
	return fmt.Sprintf("It answered %d: %s", r.status, said)
}

// signInOver: what was signed in with is no good any more, as opposed to the
// one asked having trouble of its own.
func (r *refusal) signInOver() bool {
	switch r.Code {
	case "invalid_grant", "invalid_client", "unauthorized_client":
		return true
	}
	return r.Code == "" && r.status == http.StatusUnauthorized
}

// ask sends what may hold secrets, so it goes nowhere but where it was sent.
func ask(hc *http.Client, req *http.Request, out any) error {
	ctx, cancel := context.WithTimeout(req.Context(), oauthWithin)
	defer cancel()
	req = req.WithContext(ctx)
	req.Header.Set("Accept", "application/json")
	stay := *hc
	stay.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := stay.Do(req)
	if err != nil {
		return plainly(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, oauthMost))
	if err != nil {
		return plainly(err)
	}
	if res.StatusCode < 200 || res.StatusCode > 299 {
		said := &refusal{}
		_ = json.Unmarshal(body, said)
		said.status = res.StatusCode
		return said
	}
	if json.Unmarshal(body, out) != nil {
		return errors.New("It answered something that can’t be read.")
	}
	return nil
}

// plainly is a network error without the address it was for, which may hold a
// key.
func plainly(err error) error {
	var at *url.Error
	if errors.As(err, &at) {
		err = at.Err
	}
	var name *net.DNSError
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return fmt.Errorf("It took too long to answer. %w", context.DeadlineExceeded)
	case errors.As(err, &name) && name.IsNotFound:
		return fmt.Errorf("There is no %s.", name.Name)
	case errors.Is(err, syscall.ECONNREFUSED), errors.Is(err, syscall.EHOSTUNREACH), errors.Is(err, syscall.ENETUNREACH):
		return errors.New("It can’t be reached. Check the address, and that it is running.")
	}
	return err
}

func newHTTPClient() *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DialContext = (&net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}).DialContext
	return &http.Client{Transport: named{transport}}
}

// named says who is asking.
type named struct{ http.RoundTripper }

func (n named) RoundTrip(req *http.Request) (*http.Response, error) {
	if req.Header.Get("User-Agent") == "" {
		req = req.Clone(req.Context())
		req.Header.Set("User-Agent", clientName+"/"+cmp.Or(appmode.AppVersion, "dev"))
	}
	return n.RoundTripper.RoundTrip(req)
}

package pullrequest

import (
	"strconv"
	"time"
)

// How long each kind of answer is reused before gh is asked again. Every
// write drops the PR's entries, so these only bound drift made elsewhere.
const (
	ttlDetail = 20 * time.Second
	ttlList   = 20 * time.Second
	ttlLookup = 30 * time.Second
	ttlDiff   = 10 * time.Minute // keyed by head commit, so it can't go stale
	ttlLog    = 10 * time.Minute
	ttlRepo   = 10 * time.Minute
	ttlBranch = 10 * time.Second
)

// Service talks to GitHub through gh and caches what it reads.
type Service struct {
	run   Runner
	cache *cache
}

func New(run Runner) *Service {
	return &Service{run: run, cache: newCache()}
}

var std = New(ExecRunner)

// Default is the app-wide service.
func Default() *Service { return std }

func prKey(kind string, number int, cwd string) string {
	return kind + "|#" + strconv.Itoa(number) + "|" + cwd
}

// invalidate drops everything cached about one PR, plus lists and branch
// lookups that show its state.
func (s *Service) invalidate(number int) {
	s.cache.drop("|#" + strconv.Itoa(number) + "|")
	s.cache.drop("list|")
	s.cache.drop("lookup|")
	s.cache.drop("branchpr|")
}

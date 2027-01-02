//go:build !darwin && !windows

package update

// imageIntact checks a release tarball's integrity. Swapped in tests.
var imageIntact = verifyTarGz

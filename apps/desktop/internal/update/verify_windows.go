//go:build windows

package update

// imageIntact checks a Windows release zip archive's integrity. Swapped in tests.
var imageIntact = verifyZip

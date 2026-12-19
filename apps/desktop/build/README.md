# Build Directory

The build directory is used to house all the build files and assets for your application. 

The structure is:

* bin - Output directory
* darwin - macOS specific files
* windows - Windows specific files

## Native helpers

`build-native-helpers.cjs` compiles the Swift helpers under `native/computer-use` and
`native/dictation` into `build/native/` on macOS (Apple silicon). Packaging copies them
into the app bundle at `Contents/MacOS/helpers/`. Off macOS the script exits cleanly; the
app then reports those features unavailable. Linux CI can exercise the JSON-line protocol
with `go build -o build/native/qterm-helper-stub ./cmd/qterm-helper-stub`.

`fetch-ripgrep.cjs` downloads a pinned ripgrep release (SHA-256 checked) to
`build/native/rg`, packaged beside the helpers. Search and the quick-open file list use
it, else the user's `rg`, else a Go scan. Run it once to use it in development too.

## Mac

The `darwin` directory holds files specific to Mac builds.
These may be customised and used as part of the build. To return these files to the default state, simply delete them
and
build with `wails build`.

The directory contains the following files:

- `Info.plist` - the main plist file used for Mac builds. It is used when building using `wails build`.
- `Info.dev.plist` - same as the main plist file but used when building using `wails dev`.

## Windows

The `windows` directory contains the manifest and rc files used when building with `wails build`.
These may be customised for your application. To return these files to the default state, simply delete them and
build with `wails build`.

- `icon.ico` - The icon used for the application. This is used when building using `wails build`. If you wish to
  use a different icon, simply replace this file with your own. If it is missing, a new `icon.ico` file
  will be created using the `appicon.png` file in the build directory.
- `installer/*` - The files used to create the Windows installer. These are used when building using `wails build`.
- `info.json` - Application details used for Windows builds. The data here will be used by the Windows installer,
  as well as the application itself (right click the exe -> properties -> details)
- `wails.exe.manifest` - The main application manifest file.
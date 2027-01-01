//go:build !engine

package main

import (
	"embed"
	"io/fs"
	"os"
	"runtime"
	"strings"

	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/shellenv"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

// builtPages is the page, for a browser.
func builtPages() fs.FS {
	pages, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		return nil
	}
	return pages
}

//go:embed build/appicon.png
var appIcon []byte

func main() {
	var pendingDeepLink string
	pendingFolder := folderArg(os.Args)
	if runCommand(os.Args) {
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "attach" {
		attachToApp()
		return
	}
	if len(os.Args) > 1 && strings.HasPrefix(os.Args[1], "qterm://") {
		pendingDeepLink = os.Args[1]
	}

	host := NewApp()
	host.makeDoor()
	host.readWindowOpening()
	policy := application.ActivationPolicyRegular
	if host.opensUnasked() {
		// A regular app is brought to the front as it starts. This one takes
		// its place in the Dock once its window is where it belongs.
		policy = application.ActivationPolicyAccessory
	}

	app := application.New(application.Options{
		Name:        appmode.AppTitle,
		Description: appmode.AboutMessage(),
		Icon:        appIcon,
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: host.routeCalls,
		},
		Services: []application.Service{
			application.NewService(host),
		},
		Mac: application.MacOptions{
			ActivationPolicy: policy,
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
		ShouldQuit: host.shouldQuit,
		OnShutdown: func() {
			host.shutdown()
		},
	})

	host.attach(app)

	app.Event.OnApplicationEvent(events.Mac.ApplicationShouldHandleReopen, func(_ *application.ApplicationEvent) {
		application.InvokeAsync(host.revealWindow)
	})
	app.Event.OnApplicationEvent(events.Common.ApplicationLaunchedWithUrl, func(e *application.ApplicationEvent) {
		if e != nil {
			host.onOpenedWithURL(e.Context().URL())
		}
	})
	app.Event.OnApplicationEvent(events.Common.ApplicationOpenedWithFile, func(e *application.ApplicationEvent) {
		if e != nil {
			host.onOpenedWithFile(e.Context().Filename())
		}
	})
	app.Event.OnApplicationEvent(events.Mac.ApplicationWillTerminate, func(_ *application.ApplicationEvent) {
		host.shuttingDown = true
	})

	mainOpts := application.WebviewWindowOptions{
		Name:  appwin.Main,
		Title: appmode.AppTitle,
		// Half of a 13-inch screen, so it can be tiled beside another app.
		MinWidth:         720,
		MinHeight:        500,
		StartState:       application.WindowStateNormal,
		BackgroundColour: application.NewRGB(37, 37, 37),
		EnableFileDrop:   true,
		KeyBindings:      host.mainWindowKeyBindings(),
		Mac: application.MacWindow{
			TitleBar:   macChromeTitleBar,
			Appearance: application.NSAppearanceNameDarkAqua,
			CollectionBehavior: application.MacWindowCollectionBehaviorManaged |
				application.MacWindowCollectionBehaviorParticipatesInCycle |
				application.MacWindowCollectionBehaviorFullScreenPrimary,
		},
	}
	host.placeMainWindow(&mainOpts)
	mainWindow, err := host.windows.Ensure(mainOpts)
	if err != nil {
		println("Error:", err.Error())
		os.Exit(1)
	}

	// Closing the main window on macOS hides it instead of terminating, so live
	// terminals, agents, and the menu-bar icon stay active and clicking the Dock
	// icon or tray reopens it cleanly.
	mainWindow.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if host.shuttingDown || runtime.GOOS != "darwin" {
			return
		}
		if e != nil {
			e.Cancel()
		}
		host.hideMainWindow()
	})
	host.bindWindowFullscreenEvents(mainWindow)
	mainWindow.OnWindowEvent(events.Mac.WindowDidExitFullScreen, func(_ *application.WindowEvent) {
		host.onMainWindowExitedFullscreen()
	})
	mainWindow.OnWindowEvent(events.Common.WindowShow, func(_ *application.WindowEvent) {
		host.markMainVisible()
	})
	mainWindow.OnWindowEvent(events.Common.WindowHide, func(_ *application.WindowEvent) {
		host.markMainHidden()
	})
	mainWindow.OnWindowEvent(events.Common.WindowFocus, func(_ *application.WindowEvent) {
		host.markMainVisible()
		// rc files may have been edited elsewhere; folder environments catch up.
		shellenv.RefreshOnFocus()
		host.onFocusChange()
		host.usageOnFocus()
	})
	mainWindow.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
		host.refreshBadge()
		host.updates.noteUse()
		host.onFocusChange()
	})

	mainWindow.OnWindowEvent(events.Common.WindowRuntimeReady, func(_ *application.WindowEvent) {
		host.presentMainWindow(mainWindow)
		host.onMainReady()
		if pendingDeepLink != "" {
			link := pendingDeepLink
			pendingDeepLink = ""
			go func() { _ = host.HandleDeepLink(link) }()
		}
		if pendingFolder != "" {
			folder := pendingFolder
			pendingFolder = ""
			go func() { _, _ = host.openFolderAsProject(folder) }()
		}
		host.flushPendingOpens()
	})
	host.watchFileDrops(mainWindow)

	if err := app.Run(); err != nil {
		println("Error:", err.Error())
	}
}

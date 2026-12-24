package main

import (
	"embed"
	"os"
	"runtime"
	"strings"

	"qterm/internal/agentcli/bridge"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/qtcli"
	"qterm/internal/shellenv"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

func main() {
	var pendingDeepLink string
	pendingFolder := folderArg(os.Args)
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "mcp":
			bridge.RunMCP()
			return
		case "help", "-h", "--help",
			"notify", "list", "list-terminals", "focus", "split",
			"jump-unread", "unread", "create", "write":
			os.Exit(qtcli.Run(os.Args[1:]))
		default:
			if strings.HasPrefix(os.Args[1], "qterm://") {
				pendingDeepLink = os.Args[1]
			}
		}
	}

	host := NewApp()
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
			Handler: application.AssetFileServerFS(assets),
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
		Name:             appwin.Main,
		Title:            appmode.AppTitle,
		MinWidth:         900,
		MinHeight:        560,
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
		host.onMainFocusChange(true)
		host.usageOnFocus()
	})
	mainWindow.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
		host.refreshBadge()
		host.updates.noteUse()
		host.onMainFocusChange(false)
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
	mainWindow.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		if e == nil {
			return
		}
		ctx := e.Context()
		if ctx == nil {
			return
		}
		paths := ctx.DroppedFiles()
		x, y := 0, 0
		if details := ctx.DropTargetDetails(); details != nil {
			x, y = details.X, details.Y
		}
		host.emit("app:file-drop", map[string]any{
			"x":     x,
			"y":     y,
			"paths": paths,
		})
	})

	if err := app.Run(); err != nil {
		println("Error:", err.Error())
	}
}

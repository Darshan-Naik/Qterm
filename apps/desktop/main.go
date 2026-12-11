package main

import (
	"embed"
	"os"
	"strings"

	"qterm/internal/agentcli/bridge"
	"qterm/internal/appmode"
	"qterm/internal/appwin"
	"qterm/internal/qtcli"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

func main() {
	var pendingDeepLink string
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
		OnShutdown: func() {
			host.shutdown()
		},
	})

	host.attach(app)

	mainWindow, err := host.windows.Ensure(application.WebviewWindowOptions{
		Name:             appwin.Main,
		Title:            appmode.AppTitle,
		Width:            1280,
		Height:           800,
		MinWidth:         900,
		MinHeight:        560,
		BackgroundColour: application.NewRGB(37, 37, 37),
		EnableFileDrop:   true,
		Mac: application.MacWindow{
			TitleBar:   application.MacTitleBarHidden,
			Appearance: application.NSAppearanceNameDarkAqua,
		},
	})
	if err != nil {
		println("Error:", err.Error())
		os.Exit(1)
	}

	mainWindow.OnWindowEvent(events.Common.WindowRuntimeReady, func(_ *application.WindowEvent) {
		host.onMainReady()
		if pendingDeepLink != "" {
			link := pendingDeepLink
			pendingDeepLink = ""
			go func() { _ = host.HandleDeepLink(link) }()
		}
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

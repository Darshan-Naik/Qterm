package main

import (
	"cmp"
	"fmt"
	"slices"
	"sync"

	"qterm/internal/agentcli"
	"qterm/internal/agentcli/core"
	"qterm/internal/chat"
	"qterm/internal/commitmsg"
	"qterm/internal/config"
	"qterm/internal/control"
	"qterm/internal/instructions"
	"qterm/internal/keepawake"
	"qterm/internal/sessionlaunch"
	"qterm/internal/update"
)

// The app's settings as an agent reads and changes them, by the names the
// Settings page gives them. A new setting gets a line here, with Asks when it
// decides what agents may do, what is spent or what gets installed. One that
// can't be changed on this Mac is left out.

// settingsChangedEvent tells every window to read the settings again: something
// other than its own Settings page changed them.
const settingsChangedEvent = "settings:changed"

func switchSetting(key, name, about string, read func() bool, write func(bool) error) control.Setting {
	return control.Setting{
		Key: key, Name: name, About: about, Kind: control.SettingSwitch,
		Read:  func() any { return read() },
		Write: func(v any) error { return write(v.(bool)) },
	}
}

func choiceSetting(key, name, about string, choices []string, labels map[string]string, read func() string, write func(string) error) control.Setting {
	return control.Setting{
		Key: key, Name: name, About: about, Kind: control.SettingChoice, Choices: choices, Labels: labels,
		Read:  func() any { return read() },
		Write: func(v any) error { return write(v.(string)) },
	}
}

func numberSetting(key, name, about string, low, high int, read func() int, write func(int) error) control.Setting {
	return control.Setting{
		Key: key, Name: name, About: about, Kind: control.SettingNumber, Min: float64(low), Max: float64(high),
		Read:  func() any { return float64(read()) },
		Write: func(v any) error { return write(int(v.(float64))) },
	}
}

func textSetting(key, name, about string, read func() string, write func(string) error) control.Setting {
	return control.Setting{
		Key: key, Name: name, About: about, Kind: control.SettingText,
		Read:  func() any { return read() },
		Write: func(v any) error { return write(v.(string)) },
	}
}

func asking(settings ...control.Setting) []control.Setting {
	for i := range settings {
		settings[i].Asks = true
	}
	return settings
}

// agentSettings is every setting an agent can read, the ones that ask last.
func (a *App) agentSettings() []control.Setting {
	return slices.Concat(a.lookSettings(), a.machineSettings(), a.screenSettings(), a.behaviourSettings(), asking(a.askedSettings()...),
		asking(a.providerSettings()...), asking(a.updateSettings()...))
}

func (a *App) editConfig(edit func(*config.AppConfig)) error { return a.store.Update(edit) }

// updateSetting saves a setting and lets every window catch up at once.
func (a *App) updateSetting(edit func(*config.AppConfig)) error {
	if err := a.store.Update(edit); err != nil {
		return err
	}
	a.emit(settingsChangedEvent)
	return nil
}

func (a *App) themeSetting() control.Setting {
	themes := a.menuThemes()
	labels := map[string]string{}
	var keys []string
	for _, t := range slices.Concat(builtinMenuThemes, themes.Extensions) {
		keys, labels[t.Key] = append(keys, t.Key), t.Label
	}
	return choiceSetting("theme", "Theme", "The app's theme.", keys, labels,
		func() string { return a.menuThemes().Current },
		// The main window owns the theme, and an extension's is only known there.
		func(key string) error { a.emit("app:theme", key); return nil })
}

// activitySetting takes the app's own two styles, and what the extensions that
// are on add.
func (a *App) activitySetting() control.Setting {
	styles := []string{config.ActivityOrbs, config.ActivityLoaders}
	labels := map[string]string{config.ActivityOrbs: "Orbs", config.ActivityLoaders: "Loaders"}
	if a.appext != nil {
		for _, ext := range a.appext.Registry().ListInfo() {
			orbs := ext.Contributes.Orbs
			if orbs == nil || !ext.Enabled || ext.Paused {
				continue
			}
			style := config.ActivityExtension + ext.ID
			styles, labels[style] = append(styles, style), cmp.Or(orbs.Label, ext.Name)
		}
	}
	return choiceSetting("activityStyle", "Activity", "What shows an agent at work: dot orbs, simple loaders, or an extension's art.", styles, labels,
		func() string { return config.NormalizeActivityStyle(a.store.Get().ActivityStyle) }, a.SaveActivityStyle)
}

// machineSettings are which of the user's machines the sidebar lists.
func (a *App) machineSettings() []control.Setting {
	var out []control.Setting
	for _, m := range a.store.Get().Machines {
		out = append(out, switchSetting("machines."+m.ID+".inSidebar", m.Name+" in the sidebar",
			"Whether the sidebar lists "+m.Name+". What runs there goes on either way.",
			func() bool {
				return slices.ContainsFunc(a.store.Get().Machines, func(now config.MachineMeta) bool { return now.ID == m.ID && !now.Hidden })
			},
			func(listed bool) error { return a.MachineSetHidden(m.ID, !listed) }))
	}
	return out
}

func (a *App) lookSettings() []control.Setting {
	cfg := a.store.Get
	return []control.Setting{
		a.themeSetting(),
		choiceSetting("motionLevel", "Motion", "How much the interface animates.",
			[]string{config.MotionSystem, config.MotionFull, config.MotionReduced, config.MotionOff},
			map[string]string{config.MotionSystem: "System", config.MotionFull: "Full", config.MotionReduced: "Reduced", config.MotionOff: "Off"},
			func() string { return config.NormalizeMotionLevel(cfg().MotionLevel) }, a.SaveMotionLevel),
		a.activitySetting(),
		numberSetting("uiZoom", "Window zoom", "Size of the whole app, in percent, by tens.", config.MinUiZoom, config.MaxUiZoom,
			func() int { return config.ClampUiZoom(cfg().UiZoom) },
			func(n int) error { return a.editConfig(func(c *config.AppConfig) { c.UiZoom = config.ClampUiZoom(n) }) }),
		numberSetting("fontSize", "Code font size", "Font size of terminals, the file viewer and diffs, in px.", config.MinFontSize, config.MaxFontSize,
			func() int { return cfg().FontSize }, a.SaveFontSize),
		choiceSetting("sidebarGroupBy", "Group sessions by", "What the sidebar groups sessions by.",
			[]string{config.SidebarGroupByProject, config.SidebarGroupByStatus, config.SidebarGroupByRecent},
			map[string]string{config.SidebarGroupByProject: "Project", config.SidebarGroupByStatus: "Status", config.SidebarGroupByRecent: "Recent"},
			func() string { return config.NormalizeSidebarGroupBy(cfg().SidebarGroupBy) },
			func(v string) error { return a.editConfig(func(c *config.AppConfig) { c.SidebarGroupBy = v }) }),
		choiceSetting("sidebarLayout", "Sidebar layout", "The sidebar: every project in one list, or a project switcher beside one project's sessions.",
			[]string{config.SidebarLayoutGrouped, config.SidebarLayoutProject},
			map[string]string{config.SidebarLayoutGrouped: "All projects", config.SidebarLayoutProject: "One project"},
			func() string { return config.NormalizeSidebarLayout(cfg().SidebarLayout) },
			func(v string) error { return a.editConfig(func(c *config.AppConfig) { c.SidebarLayout = v }) }),
		switchSetting("composerGlow", "Chat box glow", "Light the chat box while the agent works.",
			func() bool { return config.BoolOr(cfg().ComposerGlow, config.DefaultComposerGlow) }, a.SaveComposerGlow),
		switchSetting("showLiveUsage", "Live usage", "How close each agent is to its limits, in the title bar.",
			func() bool { return config.BoolOr(cfg().ShowLiveUsage, config.DefaultShowLiveUsage) }, a.SaveShowLiveUsage),
	}
}

func (a *App) behaviourSettings() []control.Setting {
	cfg := a.store.Get
	notify := func(edit func(agent, command *bool, minSec *int)) error {
		c := cfg()
		agent, command, minSec := config.NotifyAgentEnabled(c), config.NotifyCommandEnabled(c), c.NotifyCommandMinSec
		edit(&agent, &command, &minSec)
		return a.SaveNotifyPrefs(agent, command, minSec)
	}
	out := []control.Setting{
		choiceSetting("defaultSessionView", "New sessions open as", "How new sessions open: chat, or the agent's CLI in a terminal.",
			[]string{sessionlaunch.ViewChat, sessionlaunch.ViewCLI},
			map[string]string{sessionlaunch.ViewChat: "Chat", sessionlaunch.ViewCLI: "Terminal"},
			a.defaultSessionView, a.SaveDefaultSessionView),
		switchSetting("confirmQuitWhileWorking", "Ask before quitting while agents work", "Ask before quitting while an agent works.",
			a.confirmQuitEnabled, a.SaveConfirmQuitWhileWorking),
		switchSetting("notifyAgent", "Agent alerts", "Notify when an agent finishes or needs input in the background.",
			func() bool { return config.NotifyAgentEnabled(cfg()) },
			func(on bool) error { return notify(func(agent, _ *bool, _ *int) { *agent = on }) }),
		switchSetting("notifyCommand", "Command finished", "Notify when a long terminal command finishes in the background.",
			func() bool { return config.NotifyCommandEnabled(cfg()) },
			func(on bool) error { return notify(func(_, command *bool, _ *int) { *command = on }) }),
		numberSetting("notifyCommandMinSec", "Long command", "Seconds a command must run before it notifies.",
			config.MinNotifyCommandMinSec, config.MaxNotifyCommandMinSec,
			func() int { return config.ClampNotifyCommandMinSec(cfg().NotifyCommandMinSec) },
			func(n int) error { return notify(func(_, _ *bool, minSec *int) { *minSec = n }) }),
	}
	if _, ok := a.windowSettings.get(windowAutoSave); ok {
		out = append(out, switchSetting(windowAutoSave, "Auto save", "Save file edits after a short pause.",
			func() bool { on, _ := a.windowSettings.get(windowAutoSave); return on },
			func(on bool) error {
				a.windowSettings.set(windowAutoSave, on)
				a.emit("app:window-setting", map[string]any{"key": windowAutoSave, "on": on})
				return nil
			}))
	}
	return out
}

func (a *App) askedSettings() []control.Setting {
	cfg := a.store.Get
	var out []control.Setting
	// Who may drive this computer's sessions.
	out = append(out, switchSetting("openToMachines", "Use this Mac from your other computers", "The user's other computers can see and run the sessions here, over SSH.",
		a.OpenToMachines, a.SaveOpenToMachines))
	if a.GetOpenAtLogin().Supported {
		out = append(out, switchSetting("openAtLogin", "Launch at login", "Start the app when the user signs in to the Mac.",
			func() bool { return a.GetOpenAtLogin().Enabled },
			func(on bool) error {
				if a.SetOpenAtLogin(on).Enabled != on {
					return fmt.Errorf("macOS didn't take that. The user can change it in System Settings, Login Items.")
				}
				return nil
			}))
	}
	out = append(out,
		choiceSetting("keepAwakeMode", "Keep awake", "Keep the Mac awake: always, only while an agent works, or never.",
			[]string{config.KeepAwakeOff, config.KeepAwakeAgents, config.KeepAwakeAlways},
			map[string]string{config.KeepAwakeOff: "Off", config.KeepAwakeAgents: "While agents work", config.KeepAwakeAlways: "Always"},
			a.keepAwakeMode, func(mode string) error { _, err := a.SetKeepAwakeMode(mode); return err }))
	if keepawake.LidClosedState() == "granted" {
		out = append(out, switchSetting("keepAwakeLid", "Stay awake with the lid closed", "Keep awake also holds with the lid closed.",
			func() bool { return cfg().KeepAwakeLid }, func(on bool) error { _, err := a.SetKeepAwakeLid(on); return err }))
	}
	out = append(out, switchSetting("resumeAfterLimit", "Continue after usage limits", "Chats a usage limit stopped carry on by themselves when it resets.",
		func() bool { return cfg().ResumeAfterLimit }, a.SaveResumeAfterLimit))
	if a.computerUseAvailable() {
		out = append(out, switchSetting("computerUse", "Let agents use other apps on this Mac", "Let agents see and operate other apps on this Mac.",
			a.GetComputerUse, a.SaveComputerUse))
	}
	return append(out, textSetting("shell", "Default shell", "The shell new terminals run; empty for the system's.",
		func() string { return cfg().Shell }, a.SaveShell))
}

// modeNames are the permission modes as the chat's own menu names them.
var modeNames = map[string]string{
	chat.ModeAsk: "Ask first", chat.ModeAcceptEdits: "Auto-edit", chat.ModeAuto: "Auto",
	chat.ModeFullAccess: "Full access", chat.ModePlan: "Plan only",
}

// providerSettings is per agent on this Mac: whether it is on, how freely its
// new chats act, and what it is told; and before them what they all share.
func (a *App) providerSettings() []control.Setting {
	var agents []agentcli.Adapter
	for _, ad := range agentcli.AgentAdapters() {
		if _, ok := ad.Available(); ok || ad.Installed() {
			agents = append(agents, ad)
		}
	}
	var on []string
	names := map[string]string{}
	for _, ad := range agents {
		names[ad.ID()] = ad.Name()
		if !a.isProviderDisabled(ad.ID()) {
			on = append(on, ad.ID())
		}
	}
	instruct := func(adapterID string) func(string) error {
		return func(text string) error {
			return a.editInstructions(func(s *instructions.Spec) { s.Set(adapterID, text) })
		}
	}
	out := []control.Setting{
		choiceSetting("newChatMode", "Permissions for new chats", "How freely every new chat acts without asking. Empty starts each agent's as last picked.",
			append([]string{""}, chat.ModeOrder...), modeNames, func() string { return a.store.Get().NewChatMode }, a.SaveNewChatMode),
		choiceSetting("commitMessageAgent", "Commit messages", "The agent that writes commit messages. Empty is the default agent.",
			append([]string{""}, commitmsg.Agents()...), names,
			func() string {
				if c := a.store.Get().CommitMessages; c != nil {
					return c.AdapterID
				}
				return ""
			},
			func(id string) error { return a.SaveCommitMessageAgent(config.CommitMessageAgent{AdapterID: id}) }),
		choiceSetting("defaultAgent", "Default agent", "The agent new sessions start on.", on, names, a.defaultAdapterID, a.SaveDefaultAdapterID),
		textSetting("instructions", "Instructions for every agent", "What every agent is always told.",
			func() string { return a.GetAgentInstructions().Shared },
			instruct("")),
	}
	for _, ad := range agents {
		id, name := ad.ID(), ad.Name()
		enabled := switchSetting("agents."+id+".enabled", name, "Whether "+name+" can be used.",
			func() bool { return !a.isProviderDisabled(id) },
			func(use bool) error { _, err := a.SetProviderEnabled(id, use); return err })
		enabled.Refuse = func(v any) string {
			if v == false && slices.Equal(on, []string{id}) {
				return name + " is the only agent that is on, so it stays on."
			}
			return ""
		}
		out = append(out, enabled)
		if accounts := a.store.Get().AccountsOf(id); len(accounts) > 0 {
			ids, labels := []string{config.OwnAccount}, map[string]string{config.OwnAccount: a.accountLabel(id, "")}
			for _, acc := range accounts {
				ids, labels[acc.ID] = append(ids, acc.ID), a.accountLabel(id, acc.ID)
			}
			out = append(out, choiceSetting("agents."+id+".account", name+" account",
				"Which of its accounts new "+name+" sessions run on. Those open stay on theirs.", ids, labels,
				func() string { return cmp.Or(a.store.Get().AccountInUse(id), config.OwnAccount) },
				func(account string) error { return a.AgentAccountUse(id, account) }))
		}
		if provider, ok := a.chatProvider(id); ok {
			modes := chat.AgentModes(core.ProviderModes(provider))
			out = append(out, choiceSetting("agents."+id+".permissionMode", name+" permission mode",
				"How freely new "+name+" chats act without asking.", modes, modeNames,
				func() string {
					return chat.NormalizePermissionMode(a.store.Get().ChatDefaults[id].PermissionMode)
				},
				func(mode string) error {
					a.setChatDefaults(id, func(next *config.ChatChoices) { setDefaultMode(next, mode) })
					return nil
				}))
		}
		out = append(out, textSetting("agents."+id+".instructions", "Instructions for "+name,
			"What "+name+" is always told, after what every agent is.",
			func() string { return a.GetAgentInstructions().ByAgent[id] },
			instruct(id)))
	}
	return out
}

func (a *App) updateSettings() []control.Setting {
	providers := func(edit func(*ProviderUpdateSettings)) error {
		s := a.providerUpdateSettings()
		edit(&s)
		_, err := a.SaveProviderUpdateSettings(s)
		return err
	}
	plugins := func(edit func(*PluginAutoUpdateSettings)) error {
		s := a.pluginAutoUpdateSettings()
		edit(&s)
		_, err := a.SavePluginAutoUpdate(s)
		return err
	}
	out := []control.Setting{
		switchSetting("updates.installWhenIdle", "Install app updates when idle", "Restart into app updates once nothing has run for a while.",
			a.InstallUpdatesWhenIdle, a.SaveInstallUpdatesWhenIdle),
		choiceSetting("updates.releaseChannel", "Release channel", "Which releases of the app to follow.",
			[]string{update.ChannelStable, update.ChannelPre}, map[string]string{update.ChannelStable: "Stable", update.ChannelPre: "Pre-release"},
			a.releaseChannel, a.SaveReleaseChannel),
		switchSetting("updates.checkProviders", "Check for provider updates", "Look for newer releases of agents' CLIs.",
			func() bool { return a.providerUpdateSettings().CheckProviders },
			func(on bool) error { return providers(func(s *ProviderUpdateSettings) { s.CheckProviders = on }) }),
		switchSetting("updates.autoUpdateProviders", "Update providers in the background", "Install agents' CLI updates by themselves. Turns the check on too.",
			func() bool { return a.providerUpdateSettings().AutoUpdateProviders },
			func(on bool) error {
				return providers(func(s *ProviderUpdateSettings) {
					s.CheckProviders, s.AutoUpdateProviders = s.CheckProviders || on, on
				})
			}),
	}
	if channel, ok := a.providerChannel(); ok {
		out = append(out, choiceSetting("updates.providerChannel", "CLI release channel", "Which releases agents' CLIs follow, for those with a choice.",
			[]string{"stable", "latest"}, map[string]string{"stable": "Stable", "latest": "Latest"},
			func() string { return channel }, a.setProviderChannels))
	}
	return append(out,
		switchSetting("plugins.refreshMarketplaces", "Refresh marketplaces automatically", "Refresh agents' plugin marketplaces by themselves.",
			func() bool { return a.pluginAutoUpdateSettings().RefreshMarketplaces },
			func(on bool) error { return plugins(func(s *PluginAutoUpdateSettings) { s.RefreshMarketplaces = on }) }),
		switchSetting("plugins.updatePlugins", "Update plugins automatically", "Install updates of agents' plugins by themselves.",
			func() bool { return a.pluginAutoUpdateSettings().UpdatePlugins },
			func(on bool) error { return plugins(func(s *PluginAutoUpdateSettings) { s.UpdatePlugins = on }) }),
	)
}

// providersWithChannel are the installed agent CLIs whose own updater has a
// release channel to pick.
func (a *App) providersWithChannel() []ProviderUpdate {
	return slices.DeleteFunc(a.providerUpdates().State(), func(p ProviderUpdate) bool { return !p.Installed || p.ReleaseChannel == "" })
}

// providerChannel is the one they all follow: "latest" once every one does.
func (a *App) providerChannel() (string, bool) {
	with := a.providersWithChannel()
	if len(with) == 0 {
		return "", false
	}
	if slices.ContainsFunc(with, func(p ProviderUpdate) bool { return p.ReleaseChannel != "latest" }) {
		return "stable", true
	}
	return "latest", true
}

func (a *App) setProviderChannels(channel string) error {
	for _, p := range a.providersWithChannel() {
		if p.ReleaseChannel == channel {
			continue
		}
		if _, err := a.SetProviderReleaseChannel(p.AdapterID, channel); err != nil {
			return err
		}
	}
	return nil
}

// windowAutoSave is the editor's auto-save, which the main window keeps.
const windowAutoSave = "editorAutoSave"

// windowSettings are the switches the main window keeps itself, as it last
// reported them.
type windowSettings struct {
	mu sync.Mutex
	on map[string]bool
}

func (w *windowSettings) get(key string) (on, known bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	on, known = w.on[key]
	return on, known
}

func (w *windowSettings) set(key string, on bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.on == nil {
		w.on = map[string]bool{}
	}
	w.on[key] = on
}

// ReportWindowSetting is the main window saying how one of its own switches
// stands, so an agent can be told and can change it.
func (a *App) ReportWindowSetting(key string, on bool) {
	if key == windowAutoSave {
		a.windowSettings.set(key, on)
	}
}

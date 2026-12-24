import { useCallback, useEffect, useState } from "react";
import { setLiveUsageShown } from "@/features/usage/liveUsagePref";
import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import {
  applyTheme,
  saveComposerGlow,
  setUiZoom,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  uiStore,
  useUI,
  type ThemeMode,
} from "@/store/ui";
import {
  applyExtensionTheme,
  listExtensionThemes,
  useAppExtensions,
} from "@/features/extensions";
import { useActiveExtensionThemeKey } from "@/features/extensions/themes";
import {
  BotBubbleVisible,
  GetOpenAtLogin,
  ListBots,
  SaveConfirmQuitWhileWorking,
  SaveMenuBarIcon,
  SaveTheme,
  SetOpenAtLogin,
  ToggleBotBubbles,
} from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { PillSelect } from "../ui/PillSelect";
import { NotchRow } from "./NotchRow";
import { SidebarListSettings } from "../ui/SidebarListSettings";
import { Input } from "@/components/ui/input";
import { saveMotionLevel, useMotionLevel, type MotionLevel } from "@/lib/motion";
import { Switch } from "@/components/ui/switch";

const EDITOR_AUTO_SAVE_KEY = "qterm.editorAutoSave";
export const EDITOR_AUTO_SAVE_EVENT = "qterm:editor-autosave-changed";

function readEditorAutoSave(): boolean {
  try {
    return window.localStorage.getItem(EDITOR_AUTO_SAVE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeEditorAutoSave(enabled: boolean) {
  try {
    window.localStorage.setItem(EDITOR_AUTO_SAVE_KEY, enabled ? "true" : "false");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EDITOR_AUTO_SAVE_EVENT, { detail: { enabled } }));
}

async function queryBotBubblesVisible(): Promise<{ visible: boolean; optedInCount: number }> {
  try {
    const direct = await Call.ByName("main.App.BotBubblesVisible");
    if (typeof direct === "boolean") return { visible: direct, optedInCount: 1 };
  } catch {
    // Fall back to checking individual bot bubble visibility.
  }
  const bots = (await ListBots().catch(() => null)) ?? [];
  const optedIn = bots.filter((b) => Boolean(b.showBubble));
  if (optedIn.length === 0) return { visible: false, optedInCount: 0 };
  const states = await Promise.all(
    optedIn.map((b) => BotBubbleVisible(b.id).catch(() => false))
  );
  return { visible: states.some(Boolean), optedInCount: optedIn.length };
}

export function AppearancePage() {
  const theme = useUI((s) => s.theme);
  const uiZoom = useUI((s) => s.uiZoom);
  const motion = useMotionLevel();
  const composerGlow = useUI((s) => s.composerGlow);
  const menuBarIcon = useUI((s) => s.menuBarIcon);
  const showLiveUsage = useUI((s) => s.showLiveUsage);
  const confirmQuitWhileWorking = useUI((s) => s.confirmQuitWhileWorking);
  const extensions = useAppExtensions();
  const extThemes = listExtensionThemes(extensions);
  const extThemeKey = useActiveExtensionThemeKey() || "";
  const [zoomDraft, setZoomDraft] = useState(String(uiZoom));
  const [login, setLogin] = useState<{ supported: boolean; enabled: boolean } | null>(null);
  const [botBubbles, setBotBubbles] = useState(false);
  const [botBubblesOptedIn, setBotBubblesOptedIn] = useState(0);
  const [busyBubbles, setBusyBubbles] = useState(false);
  const [editorAutoSave, setEditorAutoSave] = useState(readEditorAutoSave);

  const refreshBotBubbles = useCallback(async () => {
    const status = await queryBotBubblesVisible().catch(() => ({ visible: false, optedInCount: 0 }));
    setBotBubbles(status.visible);
    setBotBubblesOptedIn(status.optedInCount);
  }, []);

  useEffect(() => {
    setZoomDraft(String(uiZoom));
  }, [uiZoom]);

  useEffect(() => {
    void GetOpenAtLogin().then((s) => setLogin(s)).catch(() => setLogin(null));
    void refreshBotBubbles();
  }, [refreshBotBubbles]);

  useEffect(() => {
    const syncAutoSave = () => setEditorAutoSave(readEditorAutoSave());
    const onStorage = (e: StorageEvent) => {
      if (e.key === EDITOR_AUTO_SAVE_KEY) syncAutoSave();
    };
    window.addEventListener(EDITOR_AUTO_SAVE_EVENT, syncAutoSave);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EDITOR_AUTO_SAVE_EVENT, syncAutoSave);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const handleToggleBotBubbles = async (next: boolean) => {
    setBusyBubbles(true);
    setBotBubbles(next);
    try {
      await ToggleBotBubbles();
      const status = await queryBotBubblesVisible();
      setBotBubbles(status.visible);
      setBotBubblesOptedIn(status.optedInCount);
      if (next && !status.visible && status.optedInCount === 0) {
        toast.message("No bots have floating faces enabled yet.");
      }
    } catch (e) {
      setBotBubbles(!next);
      toast.error(
        String((e as { message?: string })?.message || e || "Could not toggle bot bubbles"),
      );
    } finally {
      setBusyBubbles(false);
    }
  };

  const commitZoom = () => {
    const n = Number(zoomDraft);
    if (!zoomDraft.trim() || !Number.isFinite(n)) {
      setZoomDraft(String(uiZoom));
      return;
    }
    const clamped = Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, Math.round(n)));
    setZoomDraft(String(clamped));
    if (clamped !== uiZoom) void setUiZoom(clamped);
  };

  return (
    <div>
      <PageTitle>Appearance</PageTitle>
      <SectionLabel>Theme</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Color theme"
          description="Choose light, dark, Modern Dark, or follow the system appearance."
          control={
            <PillSelect
              value={theme}
              options={[
                { value: "system", label: "System" },
                { value: "dark", label: "Dark" },
                { value: "modern-dark", label: "Modern Dark" },
                { value: "light", label: "Light" },
              ]}
              onChange={async (v) => {
                const t = v as ThemeMode;
                uiStore.set({ theme: t });
                applyTheme(t);
                applyExtensionTheme(null);
                await SaveTheme(t);
              }}
            />
          }
        />
        {extThemes.length ? (
          <SettingRow
            title="Extension theme"
            description="Colors, fonts and code colors from an installed extension."
            control={
              <PillSelect
                value={extThemes.some((t) => t.key === extThemeKey) ? extThemeKey : ""}
                options={[
                  { value: "", label: "None" },
                  ...extThemes.map((t) => ({ value: t.key, label: t.label })),
                ]}
                onChange={(v) => {
                  const next = extThemes.find((t) => t.key === v) || null;
                  applyExtensionTheme(next);
                }}
              />
            }
          />
        ) : null}
      </SettingCard>

      <div className="mt-6">
        <SectionLabel>Interface</SectionLabel>
        <SettingCard>
          <SettingRow
            title="UI scale"
            description={`Scales the whole app (${UI_ZOOM_MIN}–${UI_ZOOM_MAX}%). Remap zoom shortcuts under Shortcuts.`}
            control={
              <Input
                inputMode="numeric"
                className="h-8 w-20 rounded-lg border-border/60 bg-secondary/50 text-center text-[12.5px] shadow-none"
                value={zoomDraft}
                onChange={(e) => setZoomDraft(e.target.value)}
                onBlur={commitZoom}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                aria-label="UI scale percentage"
              />
            }
          />
          <SettingRow
            title="Motion"
            description="How much the interface animates."
            control={
              <PillSelect
                value={motion}
                options={[
                  { value: "full", label: "Full" },
                  { value: "reduced", label: "Reduced" },
                  { value: "off", label: "Off" },
                ]}
                onChange={(v) => {
                  void saveMotionLevel(v as MotionLevel).catch((e) =>
                    toast.error(String((e as { message?: string })?.message || e || "Could not save motion"))
                  );
                }}
              />
            }
          />
          <SettingRow
            title="Chat box glow"
            description="Lights the chat box while the agent works."
            control={
              <Switch
                checked={composerGlow}
                onCheckedChange={(on) => void saveComposerGlow(on)}
                aria-label="Chat box glow"
              />
            }
          />
          <SettingRow
            title="Show bot bubbles"
            description={
              botBubblesOptedIn > 0
                ? "Show floating bot faces on screen."
                : "Show floating bot faces on screen for bots with bubbles enabled."
            }
            control={
              <Switch
                checked={botBubbles}
                disabled={busyBubbles}
                onCheckedChange={(on) => void handleToggleBotBubbles(on)}
                aria-label="Show bot bubbles"
              />
            }
          />
          <SettingRow
            title="Editor auto-save"
            description="Automatically save file edits after a short pause."
            control={
              <Switch
                checked={editorAutoSave}
                onCheckedChange={(on) => {
                  setEditorAutoSave(on);
                  writeEditorAutoSave(on);
                }}
                aria-label="Editor auto-save"
              />
            }
          />
          <SettingRow
            title="Live usage"
            description="Show how much of your plan is used in the title bar."
            control={
              <Switch
                checked={showLiveUsage}
                onCheckedChange={(on) => void setLiveUsageShown(on)}
                aria-label="Live usage in the title bar"
              />
            }
          />
          <SettingRow
            title="Menu bar icon"
            description="Show live agent activity and quick jump links in the macOS menu bar."
            control={
              <Switch
                checked={menuBarIcon}
                onCheckedChange={(on) => {
                  uiStore.set({ menuBarIcon: on });
                  void SaveMenuBarIcon(on).catch((e) => {
                    uiStore.set({ menuBarIcon: !on });
                    toast.error(
                      String((e as { message?: string })?.message || e || "Could not update menu bar icon"),
                    );
                  });
                }}
              />
            }
          />
          <NotchRow />
          <SettingRow
            title="Confirm before quitting"
            description="Ask before quitting while an agent is working or waiting on you."
            control={
              <Switch
                checked={confirmQuitWhileWorking}
                onCheckedChange={(on) => {
                  uiStore.set({ confirmQuitWhileWorking: on });
                  void SaveConfirmQuitWhileWorking(on).catch((e) => {
                    uiStore.set({ confirmQuitWhileWorking: !on });
                    toast.error(
                      String((e as { message?: string })?.message || e || "Could not save quit preference"),
                    );
                  });
                }}
              />
            }
          />
        </SettingCard>
      </div>

      <SidebarListSettings />

      {login?.supported ? (
        <div className="mt-6">
          <SectionLabel>Startup</SectionLabel>
          <SettingCard>
            <SettingRow
              title="Launch at login"
              description="Start Qterm quietly when you sign in to this computer."
              control={
                <Switch
                  checked={login.enabled}
                  onCheckedChange={(on) => {
                    void SetOpenAtLogin(on)
                      .then((s) => setLogin(s))
                      .catch((e) =>
                        toast.error(
                          String((e as { message?: string })?.message || e || "Could not update login item")
                        )
                      );
                  }}
                />
              }
            />
          </SettingCard>
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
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
import {
  GetOpenAtLogin,
  SaveConfirmQuitWhileWorking,
  SaveMenuBarIcon,
  SaveTheme,
  SetOpenAtLogin,
} from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { PillSelect } from "../ui/PillSelect";
import { Input } from "@/components/ui/input";
import { saveMotionLevel, useMotionLevel, type MotionLevel } from "@/lib/motion";
import { Switch } from "@/components/ui/switch";

const EXT_THEME_KEY = "qterm.extThemeId";

function readExtThemeId(): string {
  try {
    return localStorage.getItem(EXT_THEME_KEY) || "";
  } catch {
    return "";
  }
}

function writeExtThemeId(id: string) {
  try {
    if (id) localStorage.setItem(EXT_THEME_KEY, id);
    else localStorage.removeItem(EXT_THEME_KEY);
  } catch {
    /* ignore */
  }
}

export function AppearancePage() {
  const theme = useUI((s) => s.theme);
  const uiZoom = useUI((s) => s.uiZoom);
  const motion = useMotionLevel();
  const composerGlow = useUI((s) => s.composerGlow);
  const menuBarIcon = useUI((s) => s.menuBarIcon);
  const confirmQuitWhileWorking = useUI((s) => s.confirmQuitWhileWorking);
  const extensions = useAppExtensions();
  const extThemes = listExtensionThemes(extensions);
  const [extThemeId, setExtThemeId] = useState(readExtThemeId);
  const [zoomDraft, setZoomDraft] = useState(String(uiZoom));
  const [login, setLogin] = useState<{ supported: boolean; enabled: boolean } | null>(null);

  useEffect(() => {
    setZoomDraft(String(uiZoom));
  }, [uiZoom]);

  useEffect(() => {
    void GetOpenAtLogin().then((s) => setLogin(s)).catch(() => setLogin(null));
  }, []);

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
                setExtThemeId("");
                writeExtThemeId("");
                await SaveTheme(t);
              }}
            />
          }
        />
        {extThemes.length ? (
          <SettingRow
            title="Extension theme"
            description="Optional palette contributed by an installed extension."
            control={
              <PillSelect
                value={extThemes.some((t) => t.id === extThemeId) ? extThemeId : ""}
                options={[
                  { value: "", label: "None" },
                  ...extThemes.map((t) => ({ value: t.id, label: t.label })),
                ]}
                onChange={(v) => {
                  setExtThemeId(v);
                  writeExtThemeId(v);
                  const next = extThemes.find((t) => t.id === v) || null;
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

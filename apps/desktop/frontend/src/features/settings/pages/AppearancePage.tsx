import { useEffect, useState } from "react";
import {
  applyTheme,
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
import { GetOpenAtLogin, SaveTheme, SetOpenAtLogin } from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { PillSelect } from "../ui/PillSelect";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SidebarFooterSettings } from "../ui/SidebarFooterSettings";

export function AppearancePage() {
  const theme = useUI((s) => s.theme);
  const uiZoom = useUI((s) => s.uiZoom);
  const extensions = useAppExtensions();
  const extThemes = listExtensionThemes(extensions);
  const [extThemeId, setExtThemeId] = useState("");
  const [login, setLogin] = useState<{ supported: boolean; enabled: boolean } | null>(null);

  useEffect(() => {
    void GetOpenAtLogin().then((s) => setLogin(s)).catch(() => setLogin(null));
  }, []);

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
                value={extThemeId}
                options={[
                  { value: "", label: "None" },
                  ...extThemes.map((t) => ({ value: t.id, label: t.label })),
                ]}
                onChange={(v) => {
                  setExtThemeId(v);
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
                type="number"
                min={UI_ZOOM_MIN}
                max={UI_ZOOM_MAX}
                step={10}
                className="h-8 w-20 rounded-lg border-border/60 bg-secondary/50 text-center text-[12.5px] shadow-none"
                value={uiZoom}
                onChange={(e) => {
                  void setUiZoom(Number(e.target.value));
                }}
              />
            }
          />
        </SettingCard>
      </div>

      <div className="mt-6">
        <SectionLabel>Sidebar footer</SectionLabel>
        <p className="mb-3 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">
          Choose icons for the sidebar footer. Turn all off to hide the footer.
        </p>
        <SidebarFooterSettings />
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
                    void SetOpenAtLogin(on).then((s) => setLogin(s));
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

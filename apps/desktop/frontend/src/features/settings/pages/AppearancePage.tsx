import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { setLiveUsageShown } from "@/features/usage/liveUsagePref";
import {
  saveBotBubbles,
  saveComposerGlow,
  saveConfirmQuitWhileWorking,
  saveResumeAfterLimit,
  saveMenuBarIcon,
  setUiZoom,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  useUI,
} from "@/store/ui";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { editorAutoSave } from "@/features/files/autoSavePref";
import { useIconThemes } from "@/features/extensions/iconThemes";
import { IconThemePicker, ThemePicker } from "@/features/themes";
import { GetOpenAtLogin, SetOpenAtLogin } from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";
import { PillSelect } from "../ui/PillSelect";
import { ActivityRow } from "./ActivityRow";
import { NotchRow } from "./NotchRow";
import { SidebarListSettings } from "../ui/SidebarListSettings";
import { Input } from "@/components/ui/input";
import { saveMotionChoice, useMotionChoice, type MotionChoice } from "@/lib/motion";

export function AppearancePage() {
  const uiZoom = useUI((s) => s.uiZoom);
  const motion = useMotionChoice();
  const hasIconThemes = useIconThemes().choices.length > 0;
  const composerGlow = useUI((s) => s.composerGlow);
  const botBubbles = useUI((s) => s.botBubbles);
  const menuBarIcon = useUI((s) => s.menuBarIcon);
  const showLiveUsage = useUI((s) => s.showLiveUsage);
  const confirmQuitWhileWorking = useUI((s) => s.confirmQuitWhileWorking);
  const resumeAfterLimit = useUI((s) => s.resumeAfterLimit);
  const [zoomDraft, setZoomDraft] = useState(String(uiZoom));
  const [login, setLogin] = useState<{ supported: boolean; enabled: boolean } | null>(null);
  const autoSave = editorAutoSave.useValue();

  useEffect(() => {
    setZoomDraft(String(uiZoom));
  }, [uiZoom]);

  const readLogin = useCallback(() => {
    void GetOpenAtLogin().then((s) => setLogin(s)).catch(() => setLogin(null));
  }, []);
  useEffect(readLogin, [readLogin]);
  useSettingsChanged(readLogin);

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
      <SectionLabel>Look</SectionLabel>
      <SettingCard>
        <SettingRow title="Color theme" control={<ThemePicker />} />
        {hasIconThemes ? <SettingRow title="File icons" control={<IconThemePicker />} /> : null}
      </SettingCard>

      <div className="mt-6">
        <SectionLabel>Interface</SectionLabel>
        <SettingCard>
          <SettingRow
            title="UI scale"
            description={`Scales the whole app, ${UI_ZOOM_MIN} to ${UI_ZOOM_MAX}%.`}
            control={
              <Input
                inputMode="numeric"
                className="h-8 w-20 rounded-lg border-border/60 bg-secondary/50 text-center text-sm shadow-none"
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
                  { value: "system", label: "System" },
                  { value: "full", label: "Full" },
                  { value: "reduced", label: "Reduced" },
                  { value: "off", label: "Off" },
                ]}
                onChange={(v) => {
                  void saveMotionChoice(v as MotionChoice).catch((e) =>
                    toast.error(String((e as { message?: string })?.message || e || "Could not save motion"))
                  );
                }}
              />
            }
          />
          <ActivityRow />
          <SettingSwitchRow
            title="Chat box glow"
            description="Lights the chat box while the agent works."
            checked={composerGlow}
            onChange={saveComposerGlow}
          />
          <SettingSwitchRow
            title="Show bot bubbles"
            description="Bots float over other apps while Qterm is in the background."
            checked={botBubbles}
            onChange={saveBotBubbles}
          />
          <SettingSwitchRow
            title="Editor auto-save"
            description="Saves file edits after a short pause."
            checked={autoSave}
            onChange={editorAutoSave.set}
          />
          <SettingSwitchRow
            title="Live usage in title bar"
            description="Shows how close each agent is to its limits."
            checked={showLiveUsage}
            onChange={setLiveUsageShown}
          />
          <SettingSwitchRow
            title="Menu bar icon"
            description="Shows agent activity in the menu bar."
            checked={menuBarIcon}
            onChange={saveMenuBarIcon}
          />
          <NotchRow />
          <SettingSwitchRow
            title="Confirm before quitting"
            description="Asks while an agent is working or waiting on you."
            checked={confirmQuitWhileWorking}
            onChange={saveConfirmQuitWhileWorking}
          />
          <SettingSwitchRow
            title="Continue after usage limits"
            description="Chats a limit stopped carry on when it resets."
            checked={resumeAfterLimit}
            onChange={saveResumeAfterLimit}
          />
        </SettingCard>
      </div>

      <SidebarListSettings />

      {login?.supported ? (
        <div className="mt-6">
          <SectionLabel>Startup</SectionLabel>
          <SettingCard>
            <SettingSwitchRow
              title="Launch at login"
              description="Starts Qterm quietly when you sign in."
              checked={login.enabled}
              onChange={async (on) => setLogin(await SetOpenAtLogin(on))}
            />
          </SettingCard>
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  clampFontSize,
  clampNotifyCommandMinSec,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  NOTIFY_COMMAND_MIN_MAX,
  NOTIFY_COMMAND_MIN_MIN,
  saveNotifyPrefs,
  uiStore,
  useUI,
} from "@/store/ui";
import { SaveFontSize, SaveShell } from "../../../../wailsjs/go/main/App";
import { OpenLinksRow } from "./OpenLinksRow";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";

export function TerminalPage() {
  const fontSize = useUI((s) => s.fontSize);
  const shell = useUI((s) => s.shell);
  const notifyCommand = useUI((s) => s.notifyCommand);
  const notifyCommandMinSec = useUI((s) => s.notifyCommandMinSec);
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [minSecDraft, setMinSecDraft] = useState(String(notifyCommandMinSec));
  const [shellDraft, setShellDraft] = useState(shell);

  useEffect(() => {
    setFontDraft(String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    setMinSecDraft(String(notifyCommandMinSec));
  }, [notifyCommandMinSec]);

  useEffect(() => {
    setShellDraft(shell);
  }, [shell]);

  const commitFontSize = async () => {
    const raw = Number(fontDraft);
    if (!fontDraft.trim() || !Number.isFinite(raw)) {
      setFontDraft(String(fontSize));
      return;
    }
    const n = clampFontSize(raw);
    setFontDraft(String(n));
    if (n !== fontSize) {
      uiStore.set({ fontSize: n });
      await SaveFontSize(n);
    }
  };

  const commitMinSec = () => {
    const raw = Number(minSecDraft);
    if (!minSecDraft.trim() || !Number.isFinite(raw)) {
      setMinSecDraft(String(notifyCommandMinSec));
      return;
    }
    const n = clampNotifyCommandMinSec(raw);
    setMinSecDraft(String(n));
    if (n !== notifyCommandMinSec) {
      const s = uiStore.get();
      void saveNotifyPrefs(s.notifyAgent, s.notifyCommand, n);
    }
  };

  return (
    <div>
      <PageTitle>Terminal</PageTitle>

      <SectionLabel>Display</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Font size"
          description={`Size of the terminal text in points (${FONT_SIZE_MIN}–${FONT_SIZE_MAX}).`}
          control={
            <Input
              inputMode="numeric"
              className="h-8 w-20 rounded-lg border-border/60 bg-secondary/50 text-center text-[12.5px] shadow-none"
              value={fontDraft}
              onChange={(e) => setFontDraft(e.target.value)}
              onBlur={() => void commitFontSize()}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              aria-label="Terminal font size"
            />
          }
        />
      </SettingCard>

      <div className="mt-6">
        <SectionLabel>Shell</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Default shell"
            description="Leave empty to use the system default shell."
            control={
              <Input
                className="h-8 w-52 rounded-lg border-border/60 bg-secondary/50 text-[12.5px] shadow-none"
                placeholder="/bin/zsh"
                value={shellDraft}
                onChange={(e) => setShellDraft(e.target.value)}
                onBlur={async () => {
                  const next = shellDraft.trim();
                  uiStore.set({ shell: next });
                  await SaveShell(next);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            }
          />
        </SettingCard>
      </div>

      <div className="mt-6">
        <SectionLabel>Notifications</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Command finished"
            description="Notify when a command longer than the threshold finishes while Qterm is in the background."
            control={
              <Switch
                checked={notifyCommand}
                onCheckedChange={(on) => {
                  const s = uiStore.get();
                  void saveNotifyPrefs(s.notifyAgent, on, s.notifyCommandMinSec);
                }}
              />
            }
          />
          <SettingRow
            title="Minimum runtime"
            description={`Seconds a command must run before Qterm notifies (${NOTIFY_COMMAND_MIN_MIN}–${NOTIFY_COMMAND_MIN_MAX}).`}
            control={
              <Input
                inputMode="numeric"
                className="h-8 w-20 rounded-lg border-border/60 bg-secondary/50 text-center text-[12.5px] shadow-none"
                value={minSecDraft}
                onChange={(e) => setMinSecDraft(e.target.value)}
                onBlur={commitMinSec}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                aria-label="Minimum runtime in seconds"
              />
            }
          />
        </SettingCard>
      </div>
      <div className="mt-6">
        <SectionLabel>Links</SectionLabel>
        <SettingCard>
          <OpenLinksRow />
        </SettingCard>
      </div>
    </div>
  );
}

import { lazy, Suspense } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { BOT_TEMPLATES } from "@/features/bots";
import { SetupRow } from "./SetupRow";

// Loads with the face renderer, when the bot kind is first picked.
const BotFacePicker = lazy(() => import("@/features/bots/BotFacePicker"));

export type BotSetupState = {
  templateId: string;
  name: string;
  purpose: string;
  /** Chosen face, or null for the one the name picks. */
  icon: string | null;
  faceColor?: string;
  showBubble: boolean;
};

export const DEFAULT_BOT_SETUP: BotSetupState = {
  templateId: "blank",
  name: "",
  purpose: "",
  icon: null,
  showBubble: true,
};

type BotSetupProps = {
  value: BotSetupState;
  onChange: (patch: Partial<BotSetupState>) => void;
  onTemplate: (templateId: string) => void;
};

/** A bot's settings; its soul is the text in the prompt box. */
export function BotSetup({ value, onChange, onTemplate }: BotSetupProps) {
  return (
    <div className="flex flex-col gap-3">
      <SetupRow label="Start">
        <NativeSelect
          wrapperClassName="max-w-xs"
          value={value.templateId}
          onChange={(e) => onTemplate(e.target.value)}
          aria-label="Start from"
        >
          {BOT_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </NativeSelect>
      </SetupRow>
      <SetupRow label="Name">
        <Input
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="Reviewer"
          aria-label="Name"
        />
      </SetupRow>
      <SetupRow label="Purpose">
        <Input
          value={value.purpose}
          onChange={(e) => onChange({ purpose: e.target.value })}
          placeholder="One line: what this bot is for"
          aria-label="Purpose"
        />
      </SetupRow>
      <SetupRow label="Face">
        <Suspense fallback={<div className="h-[88px]" />}>
          <BotFacePicker
            name={value.name}
            value={value.icon}
            onChange={(icon, faceColor) => onChange({ icon, faceColor })}
          />
        </Suspense>
      </SetupRow>
      <SetupRow label="Bubble">
        <label className="flex items-center gap-3 pt-1.5">
          <Switch
            checked={value.showBubble}
            onCheckedChange={(showBubble) => onChange({ showBubble })}
            aria-label="Show floating bubble"
          />
          <span className="text-[12.5px] text-muted-foreground">Floating face on the desktop</span>
        </label>
      </SetupRow>
    </div>
  );
}

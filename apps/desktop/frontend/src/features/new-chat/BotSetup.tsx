import { lazy, Suspense } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BotNameField, BotTemplatePicker } from "@/features/bots";
import { FormRow } from "@/components/form/FormRow";
import type { BotSetupState } from "./setupDefaults";

// Loads with the face renderer, when the bot kind is first picked.
const BotFacePicker = lazy(() => import("@/features/bots/BotFacePicker"));

type BotSetupProps = {
  value: BotSetupState;
  onChange: (patch: Partial<BotSetupState>) => void;
  onTemplate: (templateId: string) => void;
};

/** A bot's settings; its soul is the text in the prompt box. */
export function BotSetup({ value, onChange, onTemplate }: BotSetupProps) {
  return (
    <div className="flex flex-col gap-3">
      <FormRow label="Start">
        <BotTemplatePicker className="max-w-xs" value={value.templateId} onPick={onTemplate} />
      </FormRow>
      <FormRow label="Name">
        <BotNameField name={value.name} icon={value.icon} onChange={(name) => onChange({ name })} />
      </FormRow>
      <FormRow label="Purpose">
        <Input
          value={value.purpose}
          onChange={(e) => onChange({ purpose: e.target.value })}
          placeholder="One line: what this bot is for"
          aria-label="Purpose"
        />
      </FormRow>
      <FormRow label="Face">
        <Suspense fallback={<div className="h-[88px]" />}>
          <BotFacePicker
            name={value.name}
            value={value.icon}
            onChange={(icon, faceColor) => onChange({ icon, faceColor })}
          />
        </Suspense>
      </FormRow>
      <FormRow label="Bubble">
        <label className="flex items-center gap-3 pt-1.5">
          <Switch
            checked={value.showBubble}
            onCheckedChange={(showBubble) => onChange({ showBubble })}
            aria-label="Show floating bubble"
          />
          <span className="text-sm text-muted-foreground">Floating face on the desktop</span>
        </label>
      </FormRow>
    </div>
  );
}

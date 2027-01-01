import { lazy, Suspense } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BotNameField, BotTemplatePicker } from "@/features/bots";
import { FormGrid } from "@/components/form/FormGrid";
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
    <FormGrid>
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
        <Suspense fallback={<div className="h-8 max-w-xs rounded-md border border-input" />}>
          <BotFacePicker
            className="max-w-xs"
            name={value.name}
            value={value.icon}
            onChange={(icon, faceColor) => onChange({ icon, faceColor })}
          />
        </Suspense>
      </FormRow>
      <FormRow label="Bubble" compact>
        <label className="flex h-7 w-fit cursor-pointer items-center gap-2.5">
          <Switch
            checked={value.showBubble}
            onCheckedChange={(showBubble) => onChange({ showBubble })}
            aria-label="Show floating bubble"
          />
          <span className="text-xs text-muted-foreground">Floating face on the desktop</span>
        </label>
      </FormRow>
    </FormGrid>
  );
}

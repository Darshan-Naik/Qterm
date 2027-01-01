import { useCallback } from "react";
import { DocumentNotice } from "@/components/DocumentNotice";
import { useEditedText } from "@/hooks/useEditedText";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { instructionsIo } from "@/lib/textSources";

type InstructionBoxProps = {
  /** The agent they are for, or empty for every agent. */
  adapterId: string;
  label: string;
  placeholder: string;
};

/** Instructions that save themselves, and never over what an agent wrote there meanwhile. */
export function InstructionBox({ adapterId, label, placeholder }: InstructionBoxProps) {
  const { doc, state } = useEditedText(() => instructionsIo(adapterId), {
    key: `instructions:${adapterId}`,
    path: label,
    keeps: true,
    selfSaving: true,
  });
  useSettingsChanged(useCallback(() => void doc.refresh(), [doc]));

  return (
    <div>
      <DocumentNotice
        inApp
        disk={state.disk}
        onKeepMine={() => void doc.save("mine")}
        onUseTheirs={doc.useTheirs}
      />
      <textarea
        value={state.text}
        readOnly={!state.loaded}
        aria-label={label}
        placeholder={state.loaded ? placeholder : undefined}
        spellCheck={false}
        onChange={(e) => doc.edit(e.target.value)}
        onBlur={() => void doc.save("auto")}
        className="block min-h-28 w-full resize-y rounded-lg border-0 bg-transparent px-5 py-3.5 text-sm leading-relaxed placeholder:text-muted-foreground/70 focus-ring-inset"
      />
      {state.error ? <p className="px-5 pb-3 text-meta text-destructive">{state.error}</p> : null}
    </div>
  );
}

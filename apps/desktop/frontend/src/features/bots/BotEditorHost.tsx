import { useEffect, useState } from "react";
import { invalidateBots } from "@/queries";
import { BotEditorDialog, type BotEditorTarget } from "./BotEditorDialog";

const BOT_EDITOR_EVENT = "qterm:bot-editor";

export function openBotEditor(target: BotEditorTarget) {
  window.dispatchEvent(new CustomEvent(BOT_EDITOR_EVENT, { detail: target }));
}

export function openNewBot() {
  openBotEditor({ mode: "new" });
}

/** Editor for palette, project menu, and the bots rail. Stays mounted when the rail is hidden. */
export function BotEditorHost() {
  const [target, setTarget] = useState<BotEditorTarget | null>(null);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<BotEditorTarget>).detail;
      if (detail?.mode === "new" || detail?.mode === "edit") setTarget(detail);
    };
    window.addEventListener(BOT_EDITOR_EVENT, onOpen);
    return () => window.removeEventListener(BOT_EDITOR_EVENT, onOpen);
  }, []);

  return (
    <BotEditorDialog
      target={target}
      onClose={() => setTarget(null)}
      onSaved={() => invalidateBots()}
    />
  );
}

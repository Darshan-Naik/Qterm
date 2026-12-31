import { useState } from "react";
import type { BotRowData } from "@/features/bots";
import { botSoulKey, hasBotDraft } from "@/lib/botTexts";
import { botSoulIo } from "@/lib/textSources";
import { invalidateBots } from "@/queries";
import { BotTextEditor } from "./BotTextEditor";
import { textButton } from "./styles";

type Editing = "no" | "asked" | "kept";

/**
 * Who the bot is and how it works, as the user wrote it. The app's own rules
 * for bots, which go around it, are never shown.
 */
export function BotSoulSection({ bot }: { bot: BotRowData }) {
  const key = botSoulKey(bot.id);
  const [editing, setEditing] = useState<Editing>(() => (hasBotDraft(key) ? "kept" : "no"));

  if (editing !== "no") {
    return (
      <BotTextEditor
        textKey={key}
        path={`${bot.name}’s soul`}
        io={() => botSoulIo(bot.id)}
        label="Soul"
        placeholder="Who it is and how it works."
        hint="Restarts the bot"
        autoFocus={editing === "asked"}
        onDone={() => {
          setEditing("no");
          invalidateBots();
        }}
      />
    );
  }

  const text = (bot.soul ?? "").trim();
  return (
    <div className="flex flex-col gap-1">
      {text ? (
        <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/85">
          {text}
        </p>
      ) : (
        <p className="py-1 text-xs text-muted-foreground">Nothing written yet.</p>
      )}
      <button type="button" className={`${textButton} -mx-1.5 self-start`} onClick={() => setEditing("asked")}>
        Edit
      </button>
    </div>
  );
}

import type { BotRowData } from "@/features/bots";
import { botSoulKey } from "@/lib/botTexts";
import { botSoulIo } from "@/lib/textSources";
import { invalidateBots } from "@/queries";
import { BotTextEditor } from "./BotTextEditor";
import { BotTextView } from "./BotTextView";
import { InspectorSection } from "./InspectorSection";
import { textButton } from "./styles";
import { linesOf, useBotDraft } from "./useBotDraft";

/**
 * Who the bot is and how it works, as the user wrote it. The app's own rules
 * for bots, which go around it, are never shown.
 */
export function BotSoulSection({ bot }: { bot: BotRowData }) {
  const key = botSoulKey(bot.id);
  const draft = useBotDraft(key);
  const text = (bot.soul ?? "").trim();

  return (
    <InspectorSection id="bot-soul" summary={draft.unsaved ? "Unsaved" : linesOf(text)}>
      {draft.editing ? (
        <BotTextEditor
          textKey={key}
          path={`${bot.name}’s soul`}
          io={() => botSoulIo(bot.id)}
          label="Soul"
          placeholder="Who it is and how it works."
          hint="Restarts the bot"
          autoFocus={draft.autoFocus}
          onDone={() => {
            draft.done();
            invalidateBots();
          }}
          onLeft={draft.settle}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <BotTextView text={text} empty="Nothing written yet." />
          <button type="button" className={`${textButton} -mx-1.5 self-start`} onClick={draft.edit}>
            Edit
          </button>
        </div>
      )}
    </InspectorSection>
  );
}

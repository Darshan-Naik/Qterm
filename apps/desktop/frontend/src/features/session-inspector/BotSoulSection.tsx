import { useEffect, useState } from "react";
import { toast } from "sonner";
import { UpdateBot } from "../../../wailsjs/go/main/App";
import type { BotRowData } from "@/features/bots";
import { errorMessage } from "@/lib/errorMessage";
import { invalidateBots } from "@/queries";
import { textButton } from "./styles";

/**
 * Who the bot is and how it works, as the user wrote it. The app's own rules
 * for bots, which go around it, are never shown.
 */
export function BotSoulSection({ bot }: { bot: BotRowData }) {
  const text = (bot.soul ?? "").trim();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(null), [bot.id]);

  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    try {
      await UpdateBot(bot.id, {
        name: bot.name,
        purpose: bot.purpose ?? "",
        soul: draft,
        adapterId: bot.adapterId ?? "",
      });
      invalidateBots();
      setDraft(null);
    } catch (e) {
      toast.error(errorMessage(e, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-1.5">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={10}
          autoFocus
          aria-label="Soul"
          placeholder="Who it is and how it works."
          className="min-h-[96px] resize-y rounded-md border border-input bg-background px-2 py-1.5 text-[11.5px] leading-relaxed text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <div className="flex items-center gap-1">
          <button type="button" disabled={saving} className={textButton} onClick={() => void save()}>
            Save
          </button>
          <button type="button" disabled={saving} className={textButton} onClick={() => setDraft(null)}>
            Cancel
          </button>
          <span className="ml-auto text-[11px] text-muted-foreground">Restarts the bot</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {text ? (
        <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-foreground/85">
          {text}
        </p>
      ) : (
        <p className="py-1 text-[11.5px] text-muted-foreground">Nothing written yet.</p>
      )}
      <button
        type="button"
        className={`${textButton} -mx-1.5 self-start`}
        onClick={() => setDraft(bot.soul ?? "")}
      >
        Edit
      </button>
    </div>
  );
}

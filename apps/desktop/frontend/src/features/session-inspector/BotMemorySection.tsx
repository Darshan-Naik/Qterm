import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { BotMemoryRead, BotMemoryWrite } from "../../../wailsjs/go/main/App";
import { useUI } from "@/store/ui";

const textButton =
  "rounded px-1.5 py-0.5 text-[11px] text-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-foreground disabled:opacity-50";

/** What the bot remembers, editable; read again whenever its turn ends. */
export function BotMemorySection({ botId, botSessionId }: { botId: string; botSessionId: string }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The bot writes its memory during a turn: re-read when its activity changes.
  const anim = useUI((s) => s.paneAnimations[botSessionId] || "none");

  const load = useCallback(() => {
    void BotMemoryRead(botId)
      .then((t) => setText((t || "").trim()))
      .catch(() => undefined);
  }, [botId]);

  useEffect(() => {
    load();
  }, [load, anim]);

  const save = async () => {
    if (draft === null) return;
    setSaving(true);
    try {
      const res = await BotMemoryWrite(botId, draft);
      if (res && !res.ok) throw new Error(res.error || "Could not save");
      setText(draft.trim());
      setDraft(null);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not save"));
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
          aria-label="Memory"
          className="min-h-[96px] resize-y rounded-md border border-input bg-background px-2 py-1.5 text-[11.5px] leading-relaxed text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <div className="flex items-center gap-1">
          <button type="button" disabled={saving} className={textButton} onClick={() => void save()}>
            Save
          </button>
          <button type="button" disabled={saving} className={textButton} onClick={() => setDraft(null)}>
            Cancel
          </button>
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
        <p className="py-1 text-[11.5px] text-muted-foreground">Nothing remembered yet.</p>
      )}
      <button type="button" className={`${textButton} -mx-1.5 self-start`} onClick={() => setDraft(text)}>
        Edit
      </button>
    </div>
  );
}

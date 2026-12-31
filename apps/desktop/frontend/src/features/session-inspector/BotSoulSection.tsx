import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ListBots, SaveBotSoul } from "../../../wailsjs/go/main/App";
import { DocumentNotice } from "@/components/DocumentNotice";
import type { BotRowData } from "@/features/bots";
import { errorMessage } from "@/lib/errorMessage";
import { clearUnsavedText, setUnsavedText } from "@/lib/unsavedWork";
import { invalidateBots } from "@/queries";
import { textButton } from "./styles";

/**
 * Who the bot is and how it works, as the user wrote it. The app's own rules
 * for bots, which go around it, are never shown.
 */
export function BotSoulSection({ bot }: { bot: BotRowData }) {
  const text = (bot.soul ?? "").trim();
  const [draft, setDraft] = useState<string | null>(null);
  const [loaded, setLoaded] = useState("");
  const [clash, setClash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(null);
    setClash(null);
  }, [bot.id]);

  useEffect(() => {
    if (draft === null || text === loaded) return;
    if (draft.trim() === loaded.trim()) {
      setLoaded(text);
      setDraft(text);
      setClash(null);
    } else {
      setClash(text);
    }
  }, [text, draft, loaded]);

  const save = async (expected = loaded): Promise<boolean> => {
    if (draft === null) return true;
    setSaving(true);
    try {
      const res = await SaveBotSoul(bot.id, draft, expected);
      if (!res.ok) {
        if (res.reason) {
          const bots = await ListBots();
          setClash(bots?.find((b) => b.id === bot.id)?.soul ?? "");
          return false;
        }
        throw new Error(res.error || "Could not save");
      }
      invalidateBots();
      setDraft(null);
      setClash(null);
      return true;
    } catch (e) {
      toast.error(errorMessage(e, "Could not save"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const dirty = draft !== null && draft.trim() !== loaded.trim();
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty) return;
    const key = `bot-soul:${bot.id}`;
    setUnsavedText({
      key,
      path: `${bot.name} soul`,
      apply: async (action) => {
        if (action === "auto") return false;
        if (action === "save") return saveRef.current();
        setDraft(null);
        setClash(null);
        return true;
      },
    });
    return () => clearUnsavedText(key);
  }, [dirty, bot.id, bot.name]);

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-1.5">
        {clash !== null ? (
          <DocumentNotice
            boxed
            inApp
            disk={{ kind: "changed", text: clash, version: clash }}
            onKeepMine={() => void save(clash)}
            onUseTheirs={() => {
              setLoaded(clash);
              setDraft(clash);
              setClash(null);
            }}
          />
        ) : null}
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={10}
          autoFocus
          aria-label="Soul"
          placeholder="Who it is and how it works."
          className="min-h-[96px] resize-y rounded-md border border-input bg-background px-2 py-1.5 text-xs leading-relaxed text-foreground outline-none focus-ring"
        />
        <div className="flex items-center gap-1">
          <button type="button" disabled={saving || clash !== null} className={textButton} onClick={() => void save()}>
            Save
          </button>
          <button
            type="button"
            disabled={saving}
            className={textButton}
            onClick={() => {
              setDraft(null);
              setClash(null);
            }}
          >
            Cancel
          </button>
          <span className="ml-auto text-meta text-muted-foreground">Restarts the bot</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {text ? (
        <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/85">
          {text}
        </p>
      ) : (
        <p className="py-1 text-xs text-muted-foreground">Nothing written yet.</p>
      )}
      <button
        type="button"
        className={`${textButton} -mx-1.5 self-start`}
        onClick={() => {
          setLoaded(text);
          setDraft(bot.soul ?? "");
          setClash(null);
        }}
      >
        Edit
      </button>
    </div>
  );
}

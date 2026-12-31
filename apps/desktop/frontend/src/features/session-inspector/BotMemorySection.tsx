import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { BotFiles, BotMemoryRead, BotMemoryWrite } from "../../../wailsjs/go/main/App";
import { DocumentNotice } from "@/components/DocumentNotice";
import { openFileViewer } from "@/features/files/open";
import { clearUnsavedText, setUnsavedText } from "@/lib/unsavedWork";
import { useUI } from "@/store/ui";
import { textButton } from "./styles";

/** What the bot remembers, editable; read again whenever its turn ends. */
export function BotMemorySection({ botId, botSessionId }: { botId: string; botSessionId: string }) {
  const [loaded, setLoaded] = useState({ text: "", version: "" });
  const [draft, setDraft] = useState<string | null>(null);
  const [clash, setClash] = useState<{ text: string; version: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // The bot writes its memory during a turn: re-read when its activity changes.
  const anim = useUI((s) => s.paneAnimations[botSessionId] || "none");
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;

  const load = useCallback(() => {
    void BotMemoryRead(botId)
      .then((read) => {
        const next = { text: (read?.text || "").trim(), version: read?.version || "" };
        if (draftRef.current !== null && next.version !== loadedRef.current.version) {
          if (draftRef.current === loadedRef.current.text) {
            setLoaded(next);
            setDraft(next.text);
            setClash(null);
          } else {
            setClash(next);
          }
          return;
        }
        setLoaded(next);
      })
      .catch(() => undefined);
  }, [botId]);

  useEffect(() => {
    load();
  }, [load, anim]);

  const save = async (expected = loaded.version): Promise<boolean> => {
    if (draft === null) return true;
    setSaving(true);
    try {
      const res = await BotMemoryWrite(botId, draft, expected);
      if (res && !res.ok) {
        if (res.reason) {
          const latest = await BotMemoryRead(botId);
          setClash({ text: (latest?.text || "").trim(), version: latest?.version || "" });
          return false;
        }
        throw new Error(res.error || "Could not save");
      }
      setLoaded({ text: draft.trim(), version: res?.version || "" });
      setDraft(null);
      setClash(null);
      return true;
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not save"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const dirty = draft !== null && draft !== loaded.text;
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty) return;
    const key = `bot-memory:${botId}`;
    setUnsavedText({
      key,
      path: "MEMORY.md",
      apply: async (action) => {
        if (action === "auto") return false;
        if (action === "save") return saveRef.current();
        setDraft(null);
        setClash(null);
        return true;
      },
    });
    return () => clearUnsavedText(key);
  }, [dirty, botId]);

  const openFile = async () => {
    try {
      const { memoryPath, files } = await BotFiles(botId);
      if (!files?.some((f) => f.kind === "memory")) await BotMemoryWrite(botId, loaded.text, loaded.version);
      openFileViewer({ projectId: null, path: memoryPath });
    } catch {
      toast.error("Could not open the file");
    }
  };

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-1.5">
        {clash ? (
          <DocumentNotice
            boxed
            inApp
            disk={{ kind: "changed", text: clash.text, version: clash.version }}
            onKeepMine={() => void save(clash.version)}
            onUseTheirs={() => {
              setLoaded(clash);
              setDraft(clash.text);
              setClash(null);
            }}
          />
        ) : null}
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={10}
          autoFocus
          aria-label="Memory"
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
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {loaded.text ? (
        <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/85">
          {loaded.text}
        </p>
      ) : (
        <p className="py-1 text-xs text-muted-foreground">Nothing remembered yet.</p>
      )}
      <div className="-mx-1.5 flex items-center gap-1">
        <button type="button" className={textButton} onClick={() => setDraft(loaded.text)}>
          Edit
        </button>
        <button
          type="button"
          title="Open MEMORY.md in the editor"
          className={`${textButton} inline-flex items-center gap-1 text-muted-foreground`}
          onClick={() => void openFile()}
        >
          <ExternalLink className="size-3" /> Open file
        </button>
      </div>
    </div>
  );
}

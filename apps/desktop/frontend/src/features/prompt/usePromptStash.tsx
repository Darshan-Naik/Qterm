import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  ListStashedPrompts,
  RemoveStashedPrompt,
  StashPrompt,
  TakeStashedPrompt,
} from "../../../wailsjs/go/main/App";
import { errorMessage } from "@/lib/errorMessage";
import type { PromptBoxField } from "./PromptInput";
import { StashMenu, type StashedPrompt } from "./StashMenu";

/** What a message box holds. Comments on a diff that go with it are in the text (features/review/noteText). */
export type PromptDraft = { text: string; attachments: { name: string; mediaType: string; data: string }[] };

type PromptStashOptions = {
  inputRef: RefObject<PromptBoxField | null>;
  /** What the box holds now; null when that is nothing. */
  read: () => PromptDraft | null;
  clear: () => void;
  /** Puts a prompt back in the box, with anything already there. */
  restore: (draft: PromptDraft) => void;
  projectId?: string;
  disabled?: boolean;
};

export type PromptStash = {
  /** Call from the box's onKeyDown; true when it took the key. */
  handleKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** The button that lists what is stashed. Null while nothing is. */
  button: ReactNode;
};

const KEY = ["prompt-stash"];
const NONE: StashedPrompt[] = [];

/**
 * ⌘S in a message box puts what is written aside, attachments and all. In an
 * empty box it brings the last one back, or offers the list when there are
 * several. One stash for every box in the app.
 */
export function usePromptStash({ inputRef, read, clear, restore, projectId = "", disabled }: PromptStashOptions): PromptStash {
  const [open, setOpen] = useState(false);
  useEffect(() => EventsOn("prompt-stash:changed", (now: StashedPrompt[] | null) => setQueryData(KEY, now ?? NONE)), []);
  const { data } = useQuery<StashedPrompt[]>(KEY, {
    fetcher: async () => (await ListStashedPrompts()) ?? [],
    // Asked once; from then on the app says when it changes.
    staleTime: Infinity,
    persist: false,
  });
  const stashed = data ?? NONE;

  const put = async (draft: PromptDraft) => {
    try {
      await StashPrompt(draft, projectId);
      // Cleared only once it is safely away, and only if it wasn't typed in since.
      if (read()?.text === draft.text) clear();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't stash the prompt"));
    }
  };

  const take = async (id: string) => {
    setOpen(false);
    try {
      const draft = await TakeStashedPrompt(id);
      if (draft) restore({ text: draft.text, attachments: draft.attachments ?? [] });
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't bring that prompt back"));
    }
  };

  const remove = (id: string) => {
    if (stashed.length === 1) setOpen(false);
    void RemoveStashedPrompt(id).catch((err) => toast.error(errorMessage(err, "Couldn't delete that prompt")));
  };

  const handleKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (disabled || !event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
    if (event.key.toLowerCase() !== "s") return false;
    event.preventDefault();
    event.stopPropagation();
    // Held down, it would put a prompt away and bring it straight back.
    if (event.repeat) return true;
    const draft = read();
    if (draft) void put(draft);
    else if (stashed.length === 1) void take(stashed[0].id);
    else if (stashed.length > 1) setOpen(true);
    return true;
  };


  return {
    handleKey,
    button: stashed.length > 0 && !disabled ? (
      <StashMenu
        stashed={stashed}
        open={open}
        onOpenChange={setOpen}
        onTake={(id) => void take(id)}
        onRemove={remove}
        onClosed={() => inputRef.current?.focus()}
      />
    ) : null,
  };
}

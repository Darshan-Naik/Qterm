import { useEffect, useRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useDictating } from "@/features/dictation";
import { PromptField } from "@/features/prompt";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import { confirm } from "@/lib/confirm";
import { isKeybindingCapturing, type KeyChord } from "@/lib/shortcuts";
import { canSaveSnippet, snippetsEqual, type Snippet } from "@/lib/snippets";
import { SnippetProjectPicker } from "./SnippetProjectPicker";
import { SnippetShortcutButton } from "../shortcuts/SnippetShortcutButton";

const ESCAPE_OWNERS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-keep-escape]';

type SnippetInlineEditorProps = {
  draft: Snippet;
  initial: Snippet;
  isNew: boolean;
  saving: boolean;
  onChange: (next: Snippet) => void;
  onSave: () => void;
  onCancel: () => void;
};

/** Inline editor for adding or updating a snippet inside the Settings card. */
export function SnippetInlineEditor({
  draft,
  initial,
  isNew,
  saving,
  onChange,
  onSave,
  onCancel,
}: SnippetInlineEditorProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const confirmingRef = useRef(false);
  const dictating = useDictating();
  const dictatingRef = useRef(dictating);
  dictatingRef.current = dictating;

  const dirty = !snippetsEqual(draft, initial);
  const ready = canSaveSnippet(draft) && !saving;
  useUnsavedWork("snippet", dirty);

  // Escape closes this inline editor before the Settings page behind it, unless
  // an inner dialog, menu, chord recorder, dictation session, or prompt popup owns it.
  // When edits are unsaved, ask before discarding them.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (isKeybindingCapturing() || dictatingRef.current) return;
      if (document.querySelector(ESCAPE_OWNERS)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!dirty) {
        onCancel();
        return;
      }
      if (confirmingRef.current) return;
      confirmingRef.current = true;
      void confirm({
        title: "Discard changes?",
        description: "Your edits haven't been saved.",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
        destructive: true,
      }).then((discard) => {
        confirmingRef.current = false;
        if (discard) {
          onCancel();
          return;
        }
        window.requestAnimationFrame(() => {
          const target = lastFocusedRef.current;
          if (target && target.isConnected && formRef.current?.contains(target)) {
            target.focus();
          } else {
            formRef.current?.querySelector<HTMLElement>('input, [contenteditable="true"]')?.focus();
          }
        });
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dirty, onCancel]);

  const patch = (next: Partial<Omit<Snippet, "id">>) => {
    onChange({ ...draft, ...next });
  };

  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (ready) onSave();
  };

  return (
    <form
      ref={formRef}
      data-owns-escape=""
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement && formRef.current?.contains(event.target)) {
          lastFocusedRef.current = event.target;
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSave();
      }}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          if (document.querySelector("[data-keep-escape]")) return;
          if (!ready) return;
          event.preventDefault();
          onSave();
        }
      }}
      className="flex flex-col gap-3.5 px-4 py-4"
    >
      <label className="block space-y-1.5">
        <span className="block text-xs font-medium text-muted-foreground">Name</span>
        <Input
          aria-label="Snippet name"
          value={draft.name}
          placeholder="Git status"
          autoFocus
          onChange={(e) => patch({ name: e.target.value })}
          onKeyDown={onFieldKeyDown}
        />
      </label>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-muted-foreground">Text</span>
        <PromptField
          ariaLabel="Snippet text"
          value={draft.body}
          placeholder={draft.newTerminal ? "pnpm test" : "git status"}
          rows={4}
          className="font-mono text-sm"
          projectId={draft.projectId}
          // Run in a terminal of its own it is a command line, not a prompt.
          prompt={!draft.newTerminal}
          onChange={(body) => patch({ body })}
          onSubmit={() => {
            if (ready) onSave();
          }}
        />
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <label className="min-w-0 space-y-1.5">
          <span className="block text-xs font-medium text-muted-foreground">Keyword</span>
          <Input
            aria-label="Snippet keyword"
            value={draft.keyword ?? ""}
            placeholder="Optional"
            onChange={(e) => patch({ keyword: e.target.value })}
            onKeyDown={onFieldKeyDown}
          />
        </label>
        <div className="min-w-0 space-y-1.5">
          <span className="block text-xs font-medium text-muted-foreground">Shortcut</span>
          <SnippetShortcutButton
            snippetId={draft.id}
            chord={draft.chord}
            onChange={(chord: KeyChord | undefined) => patch({ chord })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 items-end gap-3.5">
        <div className="min-w-0 space-y-1.5">
          <span className="block text-xs font-medium text-muted-foreground">Project</span>
          <SnippetProjectPicker value={draft.projectId} onChange={(projectId) => patch({ projectId })} />
        </div>
        <label className="flex h-8 min-w-0 cursor-pointer items-center justify-between gap-3">
          <span className="text-sm font-medium text-muted-foreground">Run in a new terminal</span>
          <Switch
            aria-label="Run in a new terminal"
            checked={draft.newTerminal === true}
            onCheckedChange={(on) => patch({ newTerminal: on || undefined })}
          />
        </label>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!ready}>
          {saving ? "Saving…" : isNew ? "Add" : "Save"}
        </Button>
      </div>
    </form>
  );
}

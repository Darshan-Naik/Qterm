import { useEffect, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import type { KeyChord } from "@/lib/shortcuts";
import { canSaveSnippet, type Snippet } from "@/lib/snippets";
import { saveSnippet, uiStore } from "@/store/ui";
import { SnippetShortcutButton } from "./SnippetShortcutButton";
import { SnippetProjectPicker } from "./SnippetProjectPicker";

export function SnippetEditorDialog({
  open,
  snippet,
  isNew,
  onOpenChange,
}: {
  open: boolean;
  snippet: Snippet | null;
  isNew: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [draft, setDraft] = useState<Snippet | null>(snippet);
  const [saving, setSaving] = useState(false);
  useUnsavedWork("snippet", !!draft && draft !== snippet);

  useEffect(() => {
    setDraft(snippet);
    setSaving(false);
  }, [snippet]);

  const patch = (next: Partial<Omit<Snippet, "id">>) => {
    setDraft((cur) => (cur ? { ...cur, ...next } : cur));
  };

  const save = async () => {
    if (!draft || !canSaveSnippet(draft) || saving) return;
    setSaving(true);
    try {
      await saveSnippet(draft);
      const saved = uiStore.get().snippets.find((s) => s.id === draft.id);
      if (saved) setDraft(saved);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const onFieldKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void save();
  };

  const canSave = Boolean(draft && canSaveSnippet(draft));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose>
        <DialogHeader>
          <DialogTitle>{isNew ? "New snippet" : "Edit snippet"}</DialogTitle>
          <DialogDescription>
            {draft?.newTerminal ? "Runs in a new terminal." : "Typed into the focused terminal."}
          </DialogDescription>
        </DialogHeader>

        {draft ? (
          <div className="mt-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="block text-[12px] font-medium text-muted-foreground">Name</span>
              <Input
                aria-label="Snippet name"
                value={draft.name}
                placeholder="Git status"
                autoFocus
                onChange={(e) => patch({ name: e.target.value })}
                onKeyDown={onFieldKeyDown}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-[12px] font-medium text-muted-foreground">Text</span>
              <Textarea
                aria-label="Snippet text"
                value={draft.body}
                placeholder="git status"
                spellCheck={false}
                rows={4}
                className="font-mono text-[12.5px]"
                onChange={(e) => patch({ body: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || (!e.metaKey && !e.ctrlKey) || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void save();
                }}
              />
            </label>

            <div className="grid grid-cols-2 gap-3.5">
              <label className="min-w-0 space-y-1.5">
                <span className="block text-[12px] font-medium text-muted-foreground">Keyword</span>
                <Input
                  aria-label="Snippet keyword"
                  value={draft.keyword ?? ""}
                  placeholder="Optional"
                  onChange={(e) => patch({ keyword: e.target.value })}
                  onKeyDown={onFieldKeyDown}
                />
              </label>
              <div className="min-w-0 space-y-1.5">
                <span className="block text-[12px] font-medium text-muted-foreground">Shortcut</span>
                <SnippetShortcutButton
                  snippetId={draft.id}
                  chord={draft.chord}
                  onChange={(chord: KeyChord | undefined) => patch({ chord })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 items-end gap-3.5">
              <div className="min-w-0 space-y-1.5">
                <span className="block text-[12px] font-medium text-muted-foreground">Project</span>
                <SnippetProjectPicker value={draft.projectId} onChange={(projectId) => patch({ projectId })} />
              </div>
              <label className="flex h-9 min-w-0 cursor-pointer items-center justify-between gap-3">
                <span className="text-[12.5px] font-medium text-muted-foreground">Run in a new terminal</span>
                <Switch
                  aria-label="Run in a new terminal"
                  checked={draft.newTerminal === true}
                  onCheckedChange={(on) => patch({ newTerminal: on || undefined })}
                />
              </label>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={!canSave || saving} onClick={() => void save()}>
                {saving ? "Saving…" : isNew ? "Add" : "Save"}
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

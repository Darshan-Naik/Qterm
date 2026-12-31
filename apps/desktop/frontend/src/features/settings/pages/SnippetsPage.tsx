import { useCallback, useRef, useState } from "react";
import { Plus, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { confirm } from "@/lib/confirm";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { canSaveSnippet, MAX_SNIPPETS, snippetCardTitle, type Snippet } from "@/lib/snippets";
import { newSnippet, removeSnippet, saveSnippet, useUI } from "@/store/ui";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SnippetCard } from "./SnippetCard";
import { SnippetInlineEditor } from "./SnippetInlineEditor";

type EditorState = {
  draft: Snippet;
  initial: Snippet;
  isNew: boolean;
};

export function SnippetsPage() {
  const snippets = useUI((s) => s.snippets);
  const keybindings = useUI((s) => s.keybindings);
  const paletteLabel = shortcutLabelFor("snippetPalette", keybindings);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const returnFocusRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const atCap = snippets.length >= MAX_SNIPPETS;

  const restoreFocus = useCallback(() => {
    const key = returnFocusRef.current;
    returnFocusRef.current = null;
    window.requestAnimationFrame(() => {
      const root = sectionRef.current;
      if (!root) return;
      const target =
        (key ? root.querySelector<HTMLElement>(`[data-snippet-trigger="${key}"]`) : null) ??
        root.querySelector<HTMLElement>('[data-snippet-trigger="add"], [data-snippet-empty] button');
      target?.focus();
    });
  }, []);

  const closeEditor = useCallback(() => {
    setEditor(null);
    setSaving(false);
    restoreFocus();
  }, [restoreFocus]);

  const startNew = () => {
    if (atCap || editor) return;
    returnFocusRef.current = "add";
    const fresh = newSnippet();
    setEditor({ draft: fresh, initial: fresh, isNew: true });
  };

  const startEdit = (snippet: Snippet) => {
    if (editor) return;
    returnFocusRef.current = snippet.id;
    setEditor({ draft: { ...snippet }, initial: snippet, isNew: false });
  };

  const save = async () => {
    if (!editor || !canSaveSnippet(editor.draft) || saving) return;
    setSaving(true);
    try {
      await saveSnippet(editor.draft);
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (snippet: Snippet) => {
    const ok = await confirm({
      title: `Delete “${snippetCardTitle(snippet)}”?`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    if (editor?.draft.id === snippet.id) closeEditor();
    await removeSnippet(snippet.id);
  };

  const showHeaderAdd = snippets.length > 0 || editor !== null;

  return (
    <div ref={sectionRef} className="flex flex-col gap-6">
      {showHeaderAdd ? (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">Pick one from anywhere with {paletteLabel}.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-snippet-trigger="add"
            className="shrink-0"
            disabled={atCap || editor !== null}
            title={atCap ? "Snippet limit reached" : "Add snippet"}
            onClick={startNew}
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </div>
      ) : null}

      {snippets.length === 0 && !editor ? (
        <div data-snippet-empty="">
          <EmptyState
            look="inline"
            icon={SquareTerminal}
            title="No snippets yet"
            description="Commands and prompts you reuse, one click away."
            actions={[{ id: "add", label: "Add", primary: true, onClick: startNew }]}
          />
        </div>
      ) : (
        <SettingsGroup>
          {snippets.map((snippet) => {
            if (editor && !editor.isNew && editor.draft.id === snippet.id) {
              return (
                <SnippetInlineEditor
                  key={snippet.id}
                  draft={editor.draft}
                  initial={editor.initial}
                  isNew={false}
                  saving={saving}
                  onChange={(draft) => setEditor((cur) => (cur ? { ...cur, draft } : cur))}
                  onSave={() => void save()}
                  onCancel={closeEditor}
                />
              );
            }
            return (
              <SnippetCard
                key={snippet.id}
                snippet={snippet}
                disabled={editor !== null}
                onEdit={() => startEdit(snippet)}
                onDelete={() => void remove(snippet)}
              />
            );
          })}

          {editor && editor.isNew ? (
            <SnippetInlineEditor
              draft={editor.draft}
              initial={editor.initial}
              isNew
              saving={saving}
              onChange={(draft) => setEditor((cur) => (cur ? { ...cur, draft } : cur))}
              onSave={() => void save()}
              onCancel={closeEditor}
            />
          ) : null}
        </SettingsGroup>
      )}
    </div>
  );
}

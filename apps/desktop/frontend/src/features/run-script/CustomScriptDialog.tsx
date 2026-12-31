import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { uiStore } from "@/store/ui";
import { closeCustomScript, saveCustomScript, useScriptDraft, type ScriptDraft } from "./customScripts";

/** Add one of the user's own scripts to a project, or change it. */
export function CustomScriptDialog() {
  const draft = useScriptDraft();
  // Kept while it closes, so its words don't change on the way out.
  const last = useRef<ScriptDraft | null>(null);
  if (draft) last.current = draft;
  const shown = draft ?? last.current;
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [saving, setSaving] = useState(false);
  const commandRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!draft) return;
    setName(draft.name);
    setCommand(draft.command);
    setSaving(false);
  }, [draft]);

  if (!shown) return null;
  const project = uiStore.get().projects.find((p) => p.id === shown.projectId);
  const taken = shown.taken.includes(name.trim());
  const ready = !saving && !!name.trim() && !!command.trim() && !taken;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setSaving(true);
    if (await saveCustomScript({ ...shown, name: name.trim(), command: command.trim() })) closeCustomScript();
    else setSaving(false);
  };

  return (
    <Dialog open={!!draft} onOpenChange={(open) => !open && closeCustomScript()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{shown.id ? "Edit script" : "Add script"}</DialogTitle>
          <DialogDescription>
            {project ? `For ${project.name} and its worktrees.` : "For this project and its worktrees."}
          </DialogDescription>
        </DialogHeader>
        <form className="contents" onSubmit={(event) => void submit(event)}>
          <DialogBody className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium">Name</span>
              <Input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || command.trim()) return;
                  event.preventDefault();
                  commandRef.current?.focus();
                }}
                placeholder="dev:staging"
                spellCheck={false}
              />
              {taken ? <span className="block text-meta text-destructive">A script of yours has this name.</span> : null}
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Command</span>
              <Input
                ref={commandRef}
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder="pnpm dev --port 3001"
                spellCheck={false}
                className="font-mono text-xs"
              />
            </label>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={closeCustomScript}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ready}>
              {shown.id ? "Save" : "Add script"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

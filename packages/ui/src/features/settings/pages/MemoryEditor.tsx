import { toast } from "sonner";
import { DocumentNotice } from "@/components/DocumentNotice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEditedText } from "@/hooks/useEditedText";
import { isDirty, type SaveIntent } from "@/lib/textDocument";
import { agentMemoryIo, botMemoryIo } from "@/lib/textSources";

export type MemoryOf = { kind: "agent" | "bot"; id: string; name: string; where: string };

/** An agent's or a bot's memory file, as the plain text it is. */
export function MemoryEditor({ of, onClose, onSaved }: { of: MemoryOf; onClose: () => void; onSaved: () => void }) {
  const { doc, state } = useEditedText(
    () => (of.kind === "bot" ? botMemoryIo(of.id) : agentMemoryIo(of.id)),
    { key: `memory:${of.kind}:${of.id}`, path: `${of.name}'s memory` },
  );
  const dirty = isDirty(state);

  const save = async (intent: SaveIntent = "save") => {
    if (!state.loaded) return;
    if (!dirty && state.disk.kind === "same") {
      onClose();
      return;
    }
    const ok = await doc.save(intent);
    if (!ok) return;
    toast.success(`Saved ${of.name}'s memory`, { description: "It is read when the next session starts." });
    onSaved();
    onClose();
  };

  return (
    <Dialog open dirty={dirty} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="xl" showClose>
        <DialogHeader>
          <DialogTitle>{of.name}'s memory</DialogTitle>
          <DialogDescription className="select-text break-all font-mono text-meta">{of.where}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <DocumentNotice
            boxed
            disk={state.disk}
            onKeepMine={() => void save("mine")}
            onUseTheirs={doc.useTheirs}
            onSave={() => void save("save")}
            onDiscard={doc.revert}
          />
          {!state.loaded ? (
            state.error ? null : <p className="py-6 text-xs text-muted-foreground">Reading…</p>
          ) : (
            <textarea
              autoFocus
              value={state.text}
              spellCheck={false}
              onChange={(e) => doc.edit(e.target.value)}
              aria-label={`${of.name}'s memory`}
              className="min-h-[50vh] w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs leading-relaxed focus-ring"
            />
          )}
          {state.error ? <p className="text-meta text-destructive">{state.error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" disabled={!state.loaded || state.saving} onClick={() => void save("save")}>
            {state.saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

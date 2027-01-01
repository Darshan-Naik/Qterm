import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errorMessage";
import { checkServer } from "./manageServers";
import { ServerFields, type ServerDraft } from "./ServerFields";
import { configToSave, whatIsMissing } from "./serverLines";
import { saveSharedServer, type SharedServer } from "./sharedServers";
import { patchSharedServer } from "./useSharedServers";

type EditServerDialogProps = {
  server: SharedServer;
  machineId: string;
  /** Names the others go by. */
  taken: readonly string[];
  onClose: () => void;
};

/** Changes how a server is started or reached. */
export function EditServerDialog({ server, machineId, taken, onClose }: EditServerDialogProps) {
  const [draft, setDraft] = useState<ServerDraft>(() => ({
    name: server.name,
    config: { type: server.type, command: server.command, args: server.args, env: server.env, url: server.url, headers: server.headers, clientId: server.clientId },
  }));
  // As it was opened: the server may be checked meanwhile.
  const [saved] = useState(() => Object.keys({ ...server.env, ...server.headers }));
  const [keys] = useState(saved.length);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const missing = whatIsMissing(draft.name, draft.config, taken);
  const count = Object.keys({ ...draft.config.env, ...draft.config.headers }).length;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (missing || saving) return;
    setSaving(true);
    setError("");
    try {
      const now = await saveSharedServer(machineId, server.id, draft.name.trim(), configToSave(draft.config));
      patchSharedServer(machineId, server.id, () => now);
      onClose();
      void checkServer(machineId, server.id);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the server"));
      setSaving(false);
    }
  };

  return (
    <Dialog open dirty={draft.config.type !== server.type || count !== keys || !!draft.config.clientSecret} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Edit {server.name}</DialogTitle>
          <DialogDescription>Changes apply to new sessions.</DialogDescription>
        </DialogHeader>
        <form className="contents" onSubmit={(e) => void save(e)}>
          <DialogBody>
            <ServerFields value={draft} onChange={setDraft} saved={saved} />
          </DialogBody>
          <DialogFooter>
            <p className={error ? "mr-auto text-xs text-destructive" : "mr-auto text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
              {error || missing}
            </p>
            <Button size="sm" type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={!!missing || saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { McpDirectorySearch, type DirectoryEntry } from "@/features/mcp";
import { normalizeServerConfig } from "@/features/settings/ui/agentToolsModel";
import { errorMessage } from "@/lib/errorMessage";
import { AddedServerRow } from "./AddedServerRow";
import { CustomServer, NO_INPUT, type CustomInput } from "./CustomServer";
import { draftProblem, toDraft, type Draft } from "./drafts";
import { checkServer } from "./manageServers";
import { ServerFields } from "./ServerFields";
import { configToSave } from "./serverLines";
import { saveSharedServer, type SharedServer } from "./sharedServers";
import { addSharedServer } from "./useSharedServers";

const WAYS = [
  { value: "directory", label: "Directory" },
  { value: "custom", label: "Custom server" },
] as const;
type Way = (typeof WAYS)[number]["value"];

type AddServerDialogProps = {
  machineId: string;
  /** The ones there are, the new ones too once they are added. */
  servers: readonly SharedServer[];
  onClose: () => void;
};

/** Adds servers for every agent: one out of the public directory, or whatever is pasted. */
export function AddServerDialog({ machineId, servers, onClose }: AddServerDialogProps) {
  const [way, setWay] = useState<Way>("directory");
  const [picked, setPicked] = useState<{ draft: Draft; about: string } | null>(null);
  const [custom, setCustom] = useState<CustomInput>(NO_INPUT);
  const [added, setAdded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const done = added.length > 0 && !picked && custom.drafts.length === 0;
  const all = picked ? [picked.draft] : way === "custom" ? custom.drafts : [];
  const chosen = all.filter((d) => d.on || all.length === 1);
  const taken = servers.map((s) => s.name);
  const problem = chosen.map((d) => draftProblem(d, all, taken)).find(Boolean) ?? "";

  const pick = (entry: DirectoryEntry) => {
    setError("");
    setPicked({
      draft: toDraft({ name: entry.name, config: normalizeServerConfig(entry.config), required: entry.required ?? [] }),
      about: [entry.title, entry.description].filter((t) => t && t !== entry.name).join(". "),
    });
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || problem || chosen.length === 0) return;
    setSaving(true);
    setError("");
    const saved = new Set<number>();
    let why = "";
    for (const draft of chosen) {
      try {
        const server = await saveSharedServer(machineId, "", draft.name.trim(), configToSave(draft.config));
        addSharedServer(machineId, server);
        setAdded((ids) => [...ids, server.id]);
        saved.add(draft.key);
        if (server.status === "unknown") void checkServer(machineId, server.id);
      } catch (err) {
        why ||= errorMessage(err, `Couldn't add ${draft.name}`);
      }
    }
    // What wasn't added stays, to be put right or left.
    if (!why) {
      setPicked(null);
      setCustom(NO_INPUT);
    } else if (!picked) setCustom((c) => ({ ...c, drafts: c.drafts.filter((d) => !saved.has(d.key)) }));
    setError(why && saved.size > 0 ? `${saved.size} added. ${why}` : why);
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* A set height, or the box grows and shrinks with every step. */}
      <DialogContent size="lg" guarded={!done} className="h-[min(75vh,600px)]">
        <DialogHeader>
          <DialogTitle>{done ? (added.length === 1 ? "Server added" : `${added.length} servers added`) : "Add MCP server"}</DialogTitle>
          <DialogDescription>
            {done ? "New sessions get it, whichever agent they run on." : "Every agent can use it, with one sign-in for all of them."}
          </DialogDescription>
        </DialogHeader>

        {done || picked ? null : (
          <div className="shrink-0 px-5 pt-3">
            <Segmented label="How to add it" size="md" value={way} options={WAYS} onChange={setWay} />
          </div>
        )}
        {done || way !== "directory" ? null : (
          // Out of sight while one is set up, so going back finds the search as it was.
          <div className={picked ? "hidden" : "contents"}>
            <McpDirectorySearch onAdd={pick} />
          </div>
        )}

        {done ? (
          <>
            <DialogBody>
              <ul className="divide-y divide-border/40 rounded-lg border border-border/60 bg-card/40">
                {servers
                  .filter((s) => added.includes(s.id))
                  .map((s) => (
                    <AddedServerRow key={s.id} server={s} machineId={machineId} />
                  ))}
              </ul>
            </DialogBody>
            <DialogFooter>
              <Button size="sm" autoFocus onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : picked || way === "custom" ? (
          <form className="contents" onSubmit={(e) => void add(e)}>
            <DialogBody className="space-y-4">
              {picked ? (
                <>
                  {picked.about ? <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">{picked.about}</p> : null}
                  <ServerFields
                    key={picked.draft.key}
                    value={picked.draft}
                    required={picked.draft.required}
                    onChange={(next) => setPicked({ ...picked, draft: { ...picked.draft, ...next } })}
                    autoFocus
                  />
                </>
              ) : (
                <CustomServer value={custom} onChange={setCustom} taken={taken} />
              )}
            </DialogBody>
            <DialogFooter>
              <p
                className={error ? "mr-auto min-w-0 text-xs text-destructive" : "mr-auto min-w-0 text-xs text-muted-foreground"}
                role={error ? "alert" : undefined}
              >
                {error || (chosen.length === 1 ? problem : "")}
              </p>
              {picked ? (
                <Button size="sm" type="button" variant="ghost" onClick={() => setPicked(null)}>
                  <ArrowLeft />
                  Back
                </Button>
              ) : (
                <Button size="sm" type="button" variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
              )}
              <Button size="sm" type="submit" disabled={saving || !!problem || chosen.length === 0}>
                {saving ? "Adding…" : chosen.length > 1 ? `Add ${chosen.length} servers` : "Add server"}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

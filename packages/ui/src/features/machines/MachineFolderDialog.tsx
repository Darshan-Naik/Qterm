import { useEffect, useRef, useState } from "react";
import { CornerLeftUp, Folder, FolderGit2 } from "lucide-react";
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
import { addProjects } from "@/lib/addProjects";
import { errorMessage } from "@/lib/errorMessage";
import { useMachine } from "@/lib/machines";
import { pathOnMachine } from "@/lib/machineNames";
import { cn } from "@/lib/utils";
import { uiStore } from "@/store/ui";
import { HostFolders, MachineFolders } from "../../../wailsjs/go/main/App";

type Folders = Awaited<ReturnType<typeof MachineFolders>>;

const ROW =
  "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-hover focus-ring-inset";

/**
 * A computer's folders, to pick one as a project: a machine's, which the system's
 * own picker doesn't know, or with no `machineId` the one the engine is on, for
 * a page in a browser, which has no such picker.
 */
export function MachineFolderDialog({
  machineId,
  onAdded,
  onClose,
}: {
  machineId: string;
  onAdded?: (projectId: string) => void;
  onClose: () => void;
}) {
  const machine = useMachine(machineId);
  const [at, setAt] = useState<Folders | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const asked = useRef(0);

  const go = async (path: string) => {
    const turn = ++asked.current;
    try {
      const next = await (machineId ? MachineFolders(machineId, path) : HostFolders(path));
      // A later click has gone somewhere else.
      if (turn !== asked.current) return;
      setAt(next);
      setTyped(pathOnMachine(next.path));
      setError("");
    } catch (e) {
      if (turn === asked.current) setError(errorMessage(e, "That folder can't be opened."));
    }
  };

  useEffect(() => {
    void go("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machineId]);

  const add = async () => {
    if (!at) return;
    setAdding(true);
    const added = await addProjects([at.path]);
    setAdding(false);
    if (!added) return;
    onAdded?.(added.last.id);
    // It may have been asked for in Settings, in front of the workspace.
    uiStore.set({ appMode: "workspace" });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{machineId ? `Add project on ${machine?.name ?? "machine"}` : "Add project"}</DialogTitle>
          <DialogDescription>Open the folder to work in, then add it.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void go(typed);
            }}
          >
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label="Folder"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
            />
          </form>
          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="h-64 overflow-y-auto rounded-lg border border-border/60 bg-card/40 p-1">
            {at?.parent ? (
              <button type="button" className={cn(ROW, "text-muted-foreground")} onClick={() => void go(at.parent!)}>
                <CornerLeftUp className="size-3.5 shrink-0" />
                Up
              </button>
            ) : null}
            {at?.folders?.map((f) => (
              <button key={f.path} type="button" className={ROW} onClick={() => void go(f.path)}>
                {f.repo ? <FolderGit2 className="size-3.5 shrink-0" /> : <Folder className="size-3.5 shrink-0 text-muted-foreground" />}
                <span className="truncate">{f.name}</span>
              </button>
            ))}
            {at && !at.folders?.length ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No folders in here.</p> : null}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" disabled={!at || adding} onClick={() => void add()}>
            Add this folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

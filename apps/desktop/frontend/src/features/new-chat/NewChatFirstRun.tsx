import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

/** For someone with no project yet: the one thing to do before asking. */
export function NewChatFirstRun({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <Button size="sm" onClick={onAdd}>
        <FolderPlus className="size-3.5" />
        Add project
      </Button>
      <p className="text-xs text-muted-foreground">Choose a folder or drop one anywhere, then ask below.</p>
    </div>
  );
}

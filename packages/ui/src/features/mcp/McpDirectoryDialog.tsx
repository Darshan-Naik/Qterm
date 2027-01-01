import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { McpDirectorySearch } from "./McpDirectorySearch";
import type { DirectoryEntry } from "./types";

export function McpDirectoryDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (entry: DirectoryEntry) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A set height, or the box grows and shrinks as results land. */}
      <DialogContent showClose size="lg" className="h-[min(60vh,560px)]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>MCP directory</DialogTitle>
          <DialogDescription>Search the public registry and review the config before saving.</DialogDescription>
        </DialogHeader>
        <McpDirectorySearch onAdd={onAdd} />
      </DialogContent>
    </Dialog>
  );
}

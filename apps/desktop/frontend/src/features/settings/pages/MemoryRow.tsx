import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Whose memory it is, where it is kept, and the way to edit it. */
export function MemoryRow({
  mark,
  name,
  where,
  written,
  onEdit,
}: {
  mark: ReactNode;
  name: string;
  where: string;
  written: boolean;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      {mark}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{name}</div>
        <div className="select-text truncate font-mono text-meta text-muted-foreground">
          {written ? where : `${where} · not written yet`}
        </div>
      </div>
      <Button size="sm" variant="outline" className="shrink-0" onClick={onEdit}>
        {written ? "Edit" : "Write"}
      </Button>
    </div>
  );
}

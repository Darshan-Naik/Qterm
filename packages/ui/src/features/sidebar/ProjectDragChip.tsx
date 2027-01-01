import { DragChip } from "@/components/DragChip";
import { projectAccent } from "@/lib/projectColors";
import { useUI } from "@/store/ui";
import { followProjectDrag, useDraggedProject } from "./projectDrag";

/** The project being dragged, lifted out of the list as a card beside the pointer. */
export function ProjectDragChip() {
  const id = useDraggedProject();
  const project = useUI((s) => (id ? s.projects.find((p) => p.id === id) : undefined));
  if (!project) return null;
  return (
    <DragChip follow={followProjectDrag} className="h-8 gap-2 pl-2.5 pr-3 text-read font-medium ring-1 ring-primary/40">
      <span aria-hidden className="size-3 shrink-0 rounded-[4px]" style={{ backgroundColor: projectAccent(project.color) }} />
      <span className="max-w-64 truncate">{project.name}</span>
    </DragChip>
  );
}

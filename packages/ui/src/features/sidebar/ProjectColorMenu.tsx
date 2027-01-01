import { Check, Palette } from "lucide-react";
import {
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { PROJECT_COLORS, projectAccent } from "@/lib/projectColors";
import { uiStore } from "@/store/ui";
import { SetProjectColor } from "../../../wailsjs/go/main/App";

/** The submenu stays open as colours are tried. */
export function ProjectColorMenu({ projectId, color }: { projectId: string; color?: string }) {
  const accent = projectAccent(color).toLowerCase();
  const pick = async (next: string) => {
    await SetProjectColor(projectId, next);
    uiStore.set((s) => ({ projects: s.projects.map((p) => (p.id === projectId ? { ...p, color: next } : p)) }));
  };
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Palette className="size-3.5" />
        <span className="flex-1">Change color</span>
        <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: accent }} />
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-0">
        <div className="grid grid-cols-5 gap-1 p-1">
          {PROJECT_COLORS.map((swatch) => {
            const picked = swatch.toLowerCase() === accent;
            return (
              <button
                key={swatch}
                type="button"
                aria-label={`Set color ${swatch}`}
                title={`Set color ${swatch}`}
                aria-pressed={picked}
                className="flex size-6 cursor-pointer items-center justify-center rounded-md transition-transform focus-ring hover:scale-110"
                style={{ backgroundColor: swatch }}
                onClick={() => void pick(swatch)}
              >
                {picked ? <Check className="size-3.5 text-black/80" /> : null}
              </button>
            );
          })}
        </div>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

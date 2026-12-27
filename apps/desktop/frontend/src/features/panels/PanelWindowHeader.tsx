import type { ReactNode } from "react";
import { X } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { handleTitlebarDoubleClick } from "@/lib/window";

/** A secondary window's title bar: its project's colour, its name, and closing it. */
export function PanelWindowHeader({
  title,
  color,
  onClose,
  children,
}: {
  title: string;
  color?: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <header
      className="flex h-[var(--titlebar-height)] shrink-0 items-center gap-2 border-b border-border/60 pr-2 transition-[padding] duration-200 ease-out titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      <div className="flex min-w-0 flex-1 select-none items-center gap-1.5 text-[12px] font-medium text-foreground/90">
        {color ? <ProjectDot color={color} /> : null}
        <span className="truncate">{title}</span>
      </div>
      {children}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 text-muted-foreground titlebar-no-drag"
        title="Close window"
        aria-label="Close window"
        onClick={onClose}
      >
        <X className="size-3.5" />
      </Button>
    </header>
  );
}

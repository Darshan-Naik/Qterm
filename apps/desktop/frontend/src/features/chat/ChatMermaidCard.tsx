import { useId, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { renderMermaidSvg } from "./mermaidLite";
import type { ChatItem } from "./types";

export function ChatMermaidCard({ item }: { item: ChatItem }) {
  const [open, setOpen] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const source = item.code || item.text || "";
  const svg = useMemo(() => renderMermaidSvg(source, `arrow-${uid}`), [source, uid]);

  return (
    <div className="overflow-hidden rounded-lg border border-border/60 bg-card/70 text-[12.5px]">
      {svg ? (
        <button
          type="button"
          className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/30"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="font-medium text-foreground">{item.name || "Diagram"}</span>
          <span className="text-[11px] text-muted-foreground">mermaid</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="font-medium text-foreground">{item.name || "Diagram"}</span>
          <span className="text-[11px] text-muted-foreground">mermaid</span>
        </div>
      )}
      <div className="border-t border-border/50 px-3 py-3">
        {svg ? (
          <div
            className={cn("overflow-auto text-foreground [&_svg]:mx-auto [&_svg]:max-w-full")}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-muted-foreground">
            {source}
          </pre>
        )}
      </div>
      {open && svg ? (
        <pre className="overflow-auto whitespace-pre-wrap break-words border-t border-border/50 px-3 py-2 font-mono text-[11px] text-muted-foreground">
          {source}
        </pre>
      ) : null}
    </div>
  );
}

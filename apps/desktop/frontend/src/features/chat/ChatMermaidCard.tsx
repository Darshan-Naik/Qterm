import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { renderMermaidSvg } from "./mermaidLite";
import type { ChatItem } from "./types";

export function ChatMermaidCard({ item }: { item: ChatItem }) {
  const [open, setOpen] = useState(false);
  const source = item.code || item.text || "";
  const svg = useMemo(() => renderMermaidSvg(source), [source]);

  return (
    <div className="overflow-hidden rounded-lg border border-border/50 bg-muted/10 text-[12.5px]">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/25"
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
      <div className="border-t border-border/40 px-3 py-3">
        {svg ? (
          <div
            className={cn("overflow-auto text-foreground [&_svg]:mx-auto [&_svg]:max-w-full")}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <pre className="overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
            {source}
          </pre>
        )}
      </div>
      {open && svg ? (
        <pre className="border-t border-border/40 px-3 py-2 font-mono text-[11px] text-muted-foreground">
          {source}
        </pre>
      ) : null}
    </div>
  );
}

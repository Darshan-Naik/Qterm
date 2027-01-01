import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { toolsLine } from "./serverLines";
import type { SharedServer } from "./sharedServers";

/** What a server offers the agents: how much, and on a click what. */
export function ServerTools({ tools }: { tools: SharedServer["tools"] }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsGroup title="Tools">
      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className="flex w-full cursor-pointer items-center gap-2 px-5 py-3 text-left text-sm font-medium transition-colors hover:bg-hover focus-ring-inset"
        >
          <span className="min-w-0 flex-1">{toolsLine(tools.length)}</span>
          <ChevronRight aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground", CHEVRON_TURN, open && "rotate-90")} />
        </button>
        <Reveal open={open}>
          <ul className="select-text divide-y divide-border/40 border-t border-border/40">
            {tools.map((tool) => (
              <li key={tool.name} className="px-5 py-2.5">
                <p className="break-words font-mono text-xs">{tool.name}</p>
                {tool.description ? (
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{tool.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </SettingsGroup>
  );
}

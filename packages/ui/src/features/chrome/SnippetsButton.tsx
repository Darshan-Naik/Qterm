import { Settings2, SquareTerminal, TextQuote, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { BarMenuTrigger, useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { focusedProjectId, insertSnippet, snippetsFor } from "@/lib/snippets";
import { cn } from "@/lib/utils";
import { openSettings, useUI } from "@/store/ui";

/** Saved snippets one click away. Absent until the user has one. */
export function SnippetsButton() {
  const all = useUI((s) => s.snippets);
  const [open, setOpen] = useExclusiveMenu("bar-snippets");
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = useShortcutLabel("snippetPalette");
  const { side, align } = useBarPlacement();
  if (all.length === 0) return null;
  const snippets = open ? snippetsFor(all, focusedProjectId()) : [];

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) suppressTipAfterMenuClose();
  };

  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={onOpenChange}
    >
      <WithTooltip label="Snippets" shortcut={shortcut} side={side} disabled={open || suppressTip}>
        <BarMenuTrigger open={open} onOpenChange={onOpenChange} asChild>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Snippets"
            className={cn(
              "size-7 shrink-0 rounded-md titlebar-no-drag",
              open ? "bg-accent text-accent-foreground" : "text-foreground/80"
            )}
            {...tipTriggerProps}
          >
            <Zap className="size-4" />
          </Button>
        </BarMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        side={side}
        align={align}
        className="w-72"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuLabel>Snippets</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {snippets.length === 0 ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">None for this project</div>
        ) : null}
        {snippets.map((snippet) => {
          const Icon = snippet.newTerminal || snippet.send ? SquareTerminal : TextQuote;
          const preview = snippet.body.trim().split("\n")[0] || "Empty";
          return (
            <DropdownMenuItem
              key={snippet.id}
              className="items-start py-1.5"
              onSelect={() => void insertSnippet(snippet)}
            >
              <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate">{snippet.name}</span>
                <span
                  className="truncate font-mono text-micro text-muted-foreground/80"
                  title={snippet.body}
                >
                  {preview}
                </span>
              </span>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => openSettings("snippets")}>
          <Settings2 className="size-3.5 text-muted-foreground" />
          Manage
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

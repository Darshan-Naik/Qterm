import { Fragment } from "react";
import { Check, MoreVertical } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { cn } from "@/lib/utils";
import { useAppMenuEntries, type AppMenuLeaf } from "./useAppMenuEntries";

function Leaf({ item }: { item: AppMenuLeaf }) {
  const Icon = item.icon;
  return (
    <DropdownMenuItem
      onSelect={(event) => {
        if (item.keepOpen) event.preventDefault();
        item.onSelect();
      }}
    >
      {Icon ? <Icon className="size-3.5 opacity-70" /> : null}
      <span className="flex-1">{item.label}</span>
      {item.checked ? <Check className="size-3.5 opacity-70" /> : null}
    </DropdownMenuItem>
  );
}

/** The same app menu as the sidebar's right-click, behind a button. */
export function AppMenuButton() {
  const entries = useAppMenuEntries();
  const [open, setOpen] = useExclusiveMenu("sidebar-app-menu");
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Menu"
          title="Menu"
          className={cn(
            "flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:bg-muted/40 focus-visible:outline-none",
            open && "bg-muted/40 text-foreground"
          )}
        >
          <MoreVertical className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[13rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
        {entries.map((entry) => {
          if (entry.kind === "separator") return <DropdownMenuSeparator key={entry.id} />;
          if (entry.kind === "item") return <Leaf key={entry.id} item={entry} />;
          const Icon = entry.icon;
          return (
            <DropdownMenuSub key={entry.id}>
              <DropdownMenuSubTrigger>
                <Icon className="size-3.5 opacity-70" />
                {entry.label}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-[10rem]">
                {entry.items.map((item) => (
                  <Fragment key={item.id}>
                    {item.separatorBefore ? <DropdownMenuSeparator /> : null}
                    <Leaf item={item} />
                  </Fragment>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import { useState, type ReactNode } from "react";
import { FileSearch } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The list of changed files in a popover, for where there is no room for it beside the diff. */
export function FileJumpMenu({
  className,
  children,
}: {
  className?: string;
  /** The list, given what shuts the menu once a file is picked. */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton size="md" label="Jump to a changed file" className={className}>
          <FileSearch />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex h-[24rem] w-[22rem] flex-col p-0">
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

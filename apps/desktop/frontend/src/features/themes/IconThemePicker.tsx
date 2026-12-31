import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { applyIconTheme, useIconThemes } from "@/features/extensions/iconThemes";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";

/** The app's own file icons, and the sets extensions that are on bring; with none, the way to some. */
export function IconThemePicker() {
  const { current, choices } = useIconThemes();
  const all = [{ key: "", label: "Default" }, ...choices];
  const picked = all.find((t) => t.key === current) ?? all[0];
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`File icons: ${picked.label}`}>
          {picked.label}
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {all.map((t) => (
          <DropdownMenuItem
            key={t.key}
            role="menuitemradio"
            aria-checked={t === picked}
            onSelect={() => applyIconTheme(t.key)}
          >
            <span className="min-w-0 flex-1 truncate">{t.label}</span>
            <Check aria-hidden className={cn("size-3.5 shrink-0 text-primary", t !== picked && "invisible")} />
          </DropdownMenuItem>
        ))}
        {choices.length === 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings("extensions")}>Browse icon themes</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

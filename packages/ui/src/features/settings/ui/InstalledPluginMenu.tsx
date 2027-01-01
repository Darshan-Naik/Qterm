import { ArrowUp, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type InstalledPluginMenuProps = {
  name: string;
  /** A newer version the marketplace offers. */
  latestVersion?: string;
  busy: boolean;
  /** Left out where the agent can't. */
  onUpdate?: () => void;
  onUninstall?: () => void;
};

/** Says a marketplace's plugin is installed, or has an update, and does what can be done to it. */
export function InstalledPluginMenu({ name, latestVersion, busy, onUpdate, onUninstall }: InstalledPluginMenuProps) {
  const behind = !!latestVersion;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild disabled={!onUpdate && !onUninstall}>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          aria-label={`${name}: ${behind ? "update available" : "installed"}`}
          className={cn(behind ? "text-status-waiting" : "text-status-success")}
        >
          {behind ? <ArrowUp /> : <Check />}
          {behind ? "Update" : "Installed"}
          <ChevronDown className="opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[9.5rem]">
        {onUpdate ? (
          <DropdownMenuItem onSelect={onUpdate}>
            {behind ? `Update to v${latestVersion.replace(/^v/i, "")}` : "Update"}
          </DropdownMenuItem>
        ) : null}
        {onUpdate && onUninstall ? <DropdownMenuSeparator /> : null}
        {onUninstall ? (
          <DropdownMenuItem tone="danger" onSelect={onUninstall}>
            Uninstall
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

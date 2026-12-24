import { Mic, Video, X } from "lucide-react";
import { BrowserAnswerPermission } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { displayUrl } from "./address";
import { usePermissionRequests } from "./permissionsStore";
import { permissionQuestion } from "./sitePermissions";

/** Asks whether the page in a tab may use the camera or microphone. */
export function PermissionBar({ tabId }: { tabId: string }) {
  const [request] = usePermissionRequests(tabId);
  if (!request) return null;

  const answer = (allow: boolean, remember: boolean) =>
    void BrowserAnswerPermission(request.id, allow, remember);
  const Icon = request.permissions.includes("camera") ? Video : Mic;

  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-t border-border/40 px-3 text-[12px]">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{displayUrl(request.origin)}</span> {permissionQuestion(request)}
      </span>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 px-2 text-[11.5px] text-muted-foreground"
        onClick={() => answer(false, true)}
      >
        Block
      </Button>
      <Button size="sm" variant="outline" className="h-6 px-2 text-[11.5px]" onClick={() => answer(true, false)}>
        Allow once
      </Button>
      <Button size="sm" className="h-6 px-2.5 text-[11.5px]" onClick={() => answer(true, true)}>
        Always allow
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="size-6"
        aria-label="Not now"
        onClick={() => answer(false, false)}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}

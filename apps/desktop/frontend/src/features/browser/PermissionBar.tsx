import { Mic, Video } from "lucide-react";
import { BrowserAnswerPermission } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { displayUrl } from "./address";
import { PageAskBar } from "./PageAskBar";
import { usePermissionRequests } from "./permissionsStore";
import { permissionQuestion } from "./sitePermissions";

/** Asks whether the page in a tab may use the camera or microphone. */
export function PermissionBar({ tabId }: { tabId: string }) {
  const [request] = usePermissionRequests(tabId);
  if (!request) return null;

  const answer = (allow: boolean, remember: boolean) =>
    void BrowserAnswerPermission(request.id, allow, remember);

  return (
    <PageAskBar
      icon={request.permissions.includes("camera") ? Video : Mic}
      question={
        <>
          <span className="font-medium">{displayUrl(request.origin)}</span> {permissionQuestion(request)}
        </>
      }
    >
      <Button size="sm" variant="ghost" onClick={() => answer(false, false)}>
        Not now
      </Button>
      <Button size="sm" variant="ghost" onClick={() => answer(false, true)}>
        Block
      </Button>
      <Button size="sm" variant="outline" onClick={() => answer(true, false)}>
        Allow once
      </Button>
      <Button size="sm" onClick={() => answer(true, true)}>
        Always allow
      </Button>
    </PageAskBar>
  );
}

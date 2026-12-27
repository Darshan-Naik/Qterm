import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { SessionInfo } from "@/store/ui";
import { ChatRespondApproval } from "../../../../wailsjs/go/main/App";
import { ChatApprovalBanner } from "../ChatApprovalBanner";
import { useFollowedChat } from "../useChatSession";

/** What a delegated task asks the user, asked where they are. */
export function DelegateApprovals({ session }: { session: SessionInfo }) {
  const chat = useFollowedChat(session.id, session.delegated?.status === "working");
  if (!chat?.approvals?.length) return null;
  return (
    <div className="mb-2 flex flex-col gap-1">
      <span className="flex items-center gap-1.5 px-1 text-[11.5px] text-muted-foreground">
        <AgentIcon agent={session.adapterId} className="size-3 shrink-0" />
        <span className="truncate">{session.name} asks</span>
      </span>
      {chat.approvals.map((approval) => (
        <ChatApprovalBanner
          key={approval.id}
          approval={approval}
          sessionId={session.id}
          onRespond={(resp) => ChatRespondApproval(session.id, approval.id, resp)}
        />
      ))}
    </div>
  );
}

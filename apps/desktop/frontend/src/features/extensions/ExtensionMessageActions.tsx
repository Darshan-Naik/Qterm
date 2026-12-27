import { useExtensionChatParts } from "./chatParts";
import { ExtensionActionButton } from "./ExtensionActionButton";

/** Actions extensions add to a message of the user's or a reply of the agent's. */
export function ExtensionMessageActions({
  sessionId,
  role,
  itemId,
  text,
}: {
  sessionId: string;
  role: "user" | "assistant";
  itemId: string;
  text: string;
}) {
  const { messageActions } = useExtensionChatParts();
  return (
    <>
      {messageActions
        .filter(({ action }) => !action.on || action.on === "both" || action.on === role)
        .map(({ ext, action }) => (
          <ExtensionActionButton
            key={`${ext.id}:${action.id}`}
            ext={ext}
            action={action}
            args={() => ({ sessionId, role, itemId, text })}
          />
        ))}
    </>
  );
}

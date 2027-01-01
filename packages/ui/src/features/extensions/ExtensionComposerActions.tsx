import { useExtensionChatParts } from "./chatParts";
import { ExtensionActionButton } from "./ExtensionActionButton";

/** Buttons extensions add beside the composer's own. Each is handed the session and what is typed so far. */
export function ExtensionComposerActions({ sessionId, getText }: { sessionId: string; getText: () => string }) {
  const { composerActions } = useExtensionChatParts();
  return (
    <>
      {composerActions.map(({ ext, action }) => (
        <ExtensionActionButton
          key={`${ext.id}:${action.id}`}
          ext={ext}
          action={action}
          args={() => ({ sessionId, text: getText() })}
          className="size-7"
        />
      ))}
    </>
  );
}

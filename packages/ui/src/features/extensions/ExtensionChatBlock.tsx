import { useState } from "react";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";

const DEFAULT_HEIGHT = 160;
const MIN_HEIGHT = 40;
const MAX_HEIGHT = 1200;

/** A fenced block in a reply, drawn by the extension that claims its language. */
export function ExtensionChatBlock({
  extensionId,
  sessionId,
  language,
  entry,
  height: starting = DEFAULT_HEIGHT,
  source,
}: {
  extensionId: string;
  sessionId: string;
  language: string;
  entry: string;
  height?: number;
  source: string;
}) {
  const [height, setHeight] = useState(starting);
  return (
    <figure
      className="my-2 overflow-hidden rounded-lg border border-border/60"
      data-extension-block={`${extensionId}:${language}`}
      style={{ height }}
    >
      <ExtensionBoundary extensionId={extensionId}>
        <ExtensionFrame
          extensionId={extensionId}
          entry={entry}
          kind="chat-block"
          viewId={language}
          title={`${language} block`}
          params={{ source, language, sessionId }}
          onHeight={(next) => setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next)))}
        />
      </ExtensionBoundary>
    </figure>
  );
}

import { useState } from "react";
import { ChatPicture } from "./ChatPicture";
import { useChatTimeline } from "./chatTimelineContext";
import { useChatMediaFile } from "./useChatMediaFile";

/** One picture a tool handed back. One whose copy is gone is left out. */
export function ChatToolImage({ path, n }: { path: string; n: number }) {
  const { sessionId } = useChatTimeline();
  const src = useChatMediaFile(sessionId, path);
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <ChatPicture
      src={src}
      alt={`Image ${n}`}
      onError={() => setFailed(true)}
      className="h-24 max-w-[220px] object-cover object-top"
    />
  );
}

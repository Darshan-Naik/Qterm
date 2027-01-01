import { memo } from "react";
import { ChatToolImage } from "./ChatToolImage";

/** The pictures a tool handed back, under the step that made them. */
export const ChatToolImages = memo(function ChatToolImages({ paths }: { paths: string[] }) {
  return (
    <div className="ml-5 flex flex-wrap gap-1.5 py-1 empty:hidden">
      {paths.map((path, i) => (
        <ChatToolImage key={path} path={path} n={i + 1} />
      ))}
    </div>
  );
});

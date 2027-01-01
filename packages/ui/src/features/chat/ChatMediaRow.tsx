import { ChatMedia } from "./ChatMedia";
import { embedTarget } from "./embeds";
import type { EmbeddedFile } from "./markdown/markdownTokens";

/** A line of a reply that is only embedded files. */
export function ChatMediaRow({ items }: { items: EmbeddedFile[] }) {
  return (
    <div className="my-3 flex flex-wrap items-start gap-2">
      {items.map((item, i) => (
        // By what it shows too: a path still being written becomes another.
        <ChatMedia key={`${i}:${embedTarget(item.embed)}`} embed={item.embed} alt={item.alt} />
      ))}
    </div>
  );
}

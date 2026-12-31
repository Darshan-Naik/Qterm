import { useEffect, useRef, useState, type ComponentProps } from "react";
import { FindBar } from "@/components/ui/find-bar";
import { useChatFind } from "@/features/chat/useChatFind";
import { registerFindHandler } from "@/lib/findController";
import { MarkdownPreview } from "./MarkdownPreview";

/** A markdown file rendered, with find in it. */
export function MarkdownFile({ isFront, ...preview }: ComponentProps<typeof MarkdownPreview> & { isFront: () => boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const find = useChatFind(rootRef, open);

  useEffect(
    () =>
      registerFindHandler(
        "editor",
        () => {
          setOpen(true);
          setAsked((n) => n + 1);
          return true;
        },
        isFront,
      ),
    [isFront],
  );

  return (
    <>
      {open ? (
        <FindBar
          placeholder="Find in file"
          query={find.query}
          current={find.current}
          count={find.count}
          focusToken={asked}
          onQuery={find.search}
          onStep={find.step}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <div ref={rootRef} className="h-full min-h-0">
        <MarkdownPreview {...preview} />
      </div>
    </>
  );
}

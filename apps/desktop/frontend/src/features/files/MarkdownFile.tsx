import { useEffect, useRef, useState, type ComponentProps } from "react";
import { FindBar } from "@/components/ui/find-bar";
import { useChatFind } from "@/features/chat/useChatFind";
import { registerFindHandler } from "@/lib/findController";
import { MarkdownPreview } from "./MarkdownPreview";

/** A markdown file rendered, with find in it. */
export function MarkdownFile({
  shown,
  isFront,
  onRestoreFocus,
  ...preview
}: ComponentProps<typeof MarkdownPreview> & {
  /** False while another tab of its pane is in front. */
  shown: boolean;
  isFront: () => boolean;
  onRestoreFocus?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const find = useChatFind(rootRef, open, undefined, shown);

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
          onClose={() => {
            setOpen(false);
            // Otherwise focus falls to the page and preview shortcuts stop reaching the viewer.
            onRestoreFocus?.();
          }}
        />
      ) : null}
      <div ref={rootRef} className="h-full min-h-0">
        <MarkdownPreview {...preview} />
      </div>
    </>
  );
}

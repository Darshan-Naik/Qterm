import { memo, useMemo, useState } from "react";
import { Check, Copy, GitFork, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatInvocationChip } from "./ChatInvocationChip";
import { ChatMessageAction } from "./ChatMessageAction";
import { ChatSentImage } from "./ChatSentImage";
import { useChatTimeline } from "./chatTimelineContext";
import { parseChatInvocations, type ChatInvocation } from "./invocations";
import { tokenizeUserMessage, type UserToken } from "./markdownHelpers";
import type { ChatCommand, ChatItem } from "./types";

type MessagePiece = UserToken | { kind: "invocation"; inv: ChatInvocation };

/** Skills and MCP servers as chips; between them, commands and files as before. */
function messagePieces(text: string, commands: ChatCommand[] | undefined): MessagePiece[] {
  const out: MessagePiece[] = [];
  let at = 0;
  for (const inv of parseChatInvocations(text, { commands })) {
    if (inv.start > at) out.push(...tokenizeUserMessage(text.slice(at, inv.start)));
    out.push({ kind: "invocation", inv });
    at = inv.end;
  }
  if (at < text.length) out.push(...tokenizeUserMessage(text.slice(at)));
  return out;
}

/** The user's message, with copy and, where the agent can, rewind and fork beside it on hover. */
export const ChatUserMessage = memo(function ChatUserMessage({ item }: { item: ChatItem }) {
  const { onRewind, onFork, onOpenFile, branchBlocked, disabled, commands } = useChatTimeline();
  const [copied, setCopied] = useState(false);
  const text = item.text || "";
  const branchable = !disabled && !!text.trim();

  const tokens = useMemo(() => messagePieces(text, commands), [text, commands]);
  const thumbnails = item.thumbnails ?? [];
  const unshownCount = Math.max(0, (item.imageCount || 0) - thumbnails.length);

  return (
    <div className="group/user flex items-start justify-end gap-1 pt-4" data-chat-user={item.id}>
      <div className="mt-1.5 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/user:opacity-100">
        {text ? (
          <ChatMessageAction
            label={copied ? "Copied" : "Copy message"}
            icon={copied ? Check : Copy}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
          />
        ) : null}
        {branchable && onRewind ? (
          <ChatMessageAction
            label="Rewind to here"
            icon={RotateCcw}
            blocked={branchBlocked}
            onClick={() => onRewind(item)}
          />
        ) : null}
        {branchable && onFork ? (
          <ChatMessageAction
            label="Fork from here"
            icon={GitFork}
            blocked={branchBlocked}
            onClick={() => onFork(item)}
          />
        ) : null}
      </div>
      {/* Steered into a running turn and not yet read: dashed, like a
          queued message, until the agent's next step takes it in. */}
      <div
        className={cn(
          "max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-chat-user px-4 py-2.5 text-[13.5px] leading-relaxed text-chat-user-foreground",
          item.pending && "border-dashed"
        )}
      >
        {thumbnails.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {thumbnails.map((src, i) => (
              <ChatSentImage key={i} src={src} full={item.images?.[i] || undefined} n={i + 1} />
            ))}
          </div>
        ) : null}
        {unshownCount > 0 ? (
          <p className="pb-1 text-[11.5px] text-muted-foreground">
            {unshownCount === 1 ? "1 file attached" : `${unshownCount} files attached`}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          {tokens.map((tok, i) => {
            if (tok.kind === "text") return <span key={i}>{tok.value}</span>;
            if (tok.kind === "invocation") {
              const { inv } = tok;
              return (
                <ChatInvocationChip
                  key={i}
                  kind={inv.kind}
                  label={inv.label}
                  description={inv.description}
                  meta={inv.raw !== inv.label ? inv.raw : undefined}
                  inline
                />
              );
            }
            if (tok.kind === "command") {
              return (
                <span
                  key={i}
                  className="rounded bg-primary/15 px-1 py-px font-mono text-[12.5px] font-medium text-primary"
                >
                  {tok.value}
                </span>
              );
            }
            if (tok.kind === "skill") {
              return (
                <span
                  key={i}
                  className="rounded bg-[color:var(--color-status-running)]/15 px-1 py-px font-mono text-[12.5px] font-medium text-[color:var(--color-status-running)]"
                >
                  {tok.value}
                </span>
              );
            }
            if (onOpenFile) {
              return (
                <button
                  key={i}
                  type="button"
                  title={`Open ${tok.path}`}
                  onClick={() => onOpenFile(tok.path)}
                  className="inline cursor-pointer rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:underline"
                >
                  {tok.value}
                </button>
              );
            }
            return (
              <span
                key={i}
                className="rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground"
              >
                {tok.value}
              </span>
            );
          })}
        </p>
        {item.pending ? (
          <p className="pt-1 text-[11.5px] text-muted-foreground">Goes in after the current step</p>
        ) : null}
      </div>

    </div>
  );
});

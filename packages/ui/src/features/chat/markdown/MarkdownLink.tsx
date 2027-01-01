import type { ReactNode } from "react";
import { openWebLink } from "@/features/browser/openLink";
import { focusSession } from "@/lib/sessions";
import { useChatTimeline } from "../chatTimelineContext";
import { parseMarkdownFileHref } from "../markdownHelpers";
import { safeWebUrl, sessionIdOfHref } from "./hrefs";

const LINK_CLASS = "cursor-pointer rounded-sm text-primary focus-ring underline underline-offset-2 hover:opacity-80";

/** A link in a reply: to a session, a page, or a file the agent names. Anything else is just its text. */
export function MarkdownLink({ href, children }: { href: string; children: ReactNode }) {
  const { onOpenFile, cwd } = useChatTimeline();
  const sessionId = sessionIdOfHref(href);
  if (sessionId) {
    return (
      <button
        type="button"
        data-session={sessionId}
        title="Open session"
        onClick={() => void focusSession(sessionId)}
        className={`inline ${LINK_CLASS}`}
      >
        {children}
      </button>
    );
  }
  const url = safeWebUrl(href);
  if (url) {
    return (
      <a href={url} className={LINK_CLASS} onClick={(e) => openWebLink(url, e, cwd)}>
        {children}
      </a>
    );
  }
  const file = onOpenFile ? parseMarkdownFileHref(href) : null;
  if (!file || !onOpenFile) return <span>{children}</span>;
  const target = file.line ? `${file.path}:${file.line}` : file.path;
  return (
    <button type="button" title={`Open ${target}`} onClick={() => onOpenFile(target)} className={`inline ${LINK_CLASS}`}>
      {children}
    </button>
  );
}

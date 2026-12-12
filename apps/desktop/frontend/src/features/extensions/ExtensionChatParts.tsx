import { ExtensionFrame } from "./ExtensionFrame";
import { RunAppExtensionCommand } from "./api";
import { useAppExtensions } from "./store";
import type { ExtensionChatAction, ExtensionMessageAction } from "./types";

export function useExtensionChatParts() {
  const extensions = useAppExtensions().filter((e) => e.enabled && e.contributes?.chat);

  const blocks = extensions.flatMap((ext) =>
    (ext.contributes.chat?.blocks || []).map((b) => ({ ...b, extensionId: ext.id })),
  );
  const composerActions = extensions.flatMap((ext) =>
    (ext.contributes.chat?.composerActions || []).map((a) => ({ ...a, extensionId: ext.id })),
  );
  const messageActions = extensions.flatMap((ext) =>
    (ext.contributes.chat?.messageActions || []).map((a) => ({ ...a, extensionId: ext.id })),
  );
  let timeline: { entry: string; title?: string; extensionId: string } | null = null;
  for (const ext of extensions) {
    const tl = ext.contributes.chat?.timeline;
    if (tl) {
      timeline = { ...tl, extensionId: ext.id };
      break;
    }
  }

  return { blocks, composerActions, messageActions, timeline };
}

export function ExtensionComposerActions({
  actions,
}: {
  actions: Array<ExtensionChatAction & { extensionId: string }>;
}) {
  if (!actions.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {actions.map((action) => (
        <button
          key={`${action.extensionId}:${action.id}`}
          type="button"
          className="h-7 rounded-md px-2 text-[11.5px] text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          onClick={() =>
            void RunAppExtensionCommand(action.extensionId, action.command, "{}")
          }
        >
          {action.title}
        </button>
      ))}
    </div>
  );
}

export function ExtensionMessageActions({
  actions,
  role,
}: {
  actions: Array<ExtensionMessageAction & { extensionId: string }>;
  role: "user" | "assistant";
}) {
  const visible = actions.filter((a) => !a.on || a.on === "both" || a.on === role);
  if (!visible.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {visible.map((action) => (
        <button
          key={`${action.extensionId}:${action.id}`}
          type="button"
          className="h-6 rounded px-1.5 text-[11px] text-muted-foreground hover:bg-secondary/50"
          onClick={() =>
            void RunAppExtensionCommand(action.extensionId, action.command, "{}")
          }
        >
          {action.title}
        </button>
      ))}
    </div>
  );
}

export function ExtensionChatBlock({
  extensionId,
  language,
  entry,
  height,
  code,
}: {
  extensionId: string;
  language: string;
  entry: string;
  height?: number;
  code?: string;
}) {
  return (
    <ExtensionFrame
      extensionId={extensionId}
      entry={entry}
      context={{ language, code: code || "" }}
      minHeight={height || 120}
      className="rounded-md border border-border/40"
    />
  );
}

export function ExtensionChatTimeline({
  extensionId,
  entry,
  title,
}: {
  extensionId: string;
  entry: string;
  title?: string;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {title ? (
        <div className="border-b border-border/40 px-3 py-2 text-[12px] font-medium">{title}</div>
      ) : null}
      <ExtensionFrame
        extensionId={extensionId}
        entry={entry}
        className="min-h-full flex-1"
        minHeight={200}
      />
    </div>
  );
}

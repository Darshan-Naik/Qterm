import { useEffect, useState } from "react";
import { CornerDownRight, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DictateButton } from "@/features/dictation";
import { PromptInput, usePromptInput, usePromptMenu } from "@/features/prompt";
import { sessionCheckout } from "@/lib/checkout";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import type { TeamCanvasMember } from "./TeamNode";

const selectClass =
  "h-7 w-full rounded-md border border-input/90 bg-background/80 px-2 text-[11.5px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25";

function displayName(member: TeamCanvasMember, roles: OrchestratorRoleOpt[]): string {
  if (member.name?.trim()) return member.name.trim();
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  return hit?.label || member.role || "Member";
}

/** Message one member, optionally asking it to pass the word on to another. */
export function OrchestratorMessageComposer({
  members,
  roles,
  selectedSessionId,
  onSelect,
  onSend,
}: {
  members: TeamCanvasMember[];
  roles: OrchestratorRoleOpt[];
  selectedSessionId: string | null;
  onSelect: (sessionId: string) => void;
  onSend: (toId: string, body: string, relayId: string) => Promise<boolean>;
}) {
  const [target, setTarget] = useState("");
  const [relay, setRelay] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const { inputRef, elementRef } = usePromptInput();

  // Follow the selected member while it is still on the team.
  useEffect(() => {
    setTarget((cur) => {
      if (selectedSessionId && members.some((m) => m.sessionId === selectedSessionId)) {
        return selectedSessionId;
      }
      return cur && members.some((m) => m.sessionId === cur) ? cur : members[0]?.sessionId || "";
    });
  }, [selectedSessionId, members]);

  useEffect(() => {
    if (relay === target) setRelay("");
  }, [relay, target]);

  const off = members.length === 0 || sending;
  const session = useUI((s) => s.sessions.find((x) => x.id === target));
  const menu = usePromptMenu({
    value: body,
    onChange: setBody,
    inputRef,
    checkout: (session && sessionCheckout(session)) || undefined,
    folder: session?.cwd,
    adapterId: session?.adapterId,
    sessionId: target,
    enabled: !off,
  });

  const relayOptions = members.filter((m) => m.sessionId !== target);

  const submit = async () => {
    if (!target || !body.trim() || sending) return;
    setSending(true);
    try {
      if (await onSend(target, body, relay && relay !== target ? relay : "")) {
        setBody("");
        setRelay("");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="shrink-0 space-y-2 border-t border-border/70 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid grid-cols-2 gap-1.5">
        <select
          aria-label="To"
          value={target}
          disabled={members.length === 0 || sending}
          onChange={(e) => {
            setTarget(e.target.value);
            onSelect(e.target.value);
          }}
          className={selectClass}
        >
          {members.map((m) => (
            <option key={m.sessionId} value={m.sessionId}>
              {displayName(m, roles)}
            </option>
          ))}
        </select>
        <label className="relative">
          <CornerDownRight className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
          <select
            aria-label="Pass on to"
            value={relay}
            disabled={relayOptions.length === 0 || sending}
            onChange={(e) => setRelay(e.target.value)}
            className={`${selectClass} pl-6`}
          >
            <option value="">No relay</option>
            {relayOptions.map((m) => (
              <option key={m.sessionId} value={m.sessionId}>
                {displayName(m, roles)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="relative flex items-end gap-1.5">
        {menu.popup}
        <PromptInput
          {...menu.inputProps}
          ref={inputRef}
          rows={2}
          value={body}
          disabled={off}
          onChange={(next, field) => {
            setBody(next);
            menu.track(field);
          }}
          onSelect={menu.track}
          onKeyDown={(e) => {
            if (menu.handleKey(e)) return;
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          ariaLabel="Message"
          placeholder={relay ? "What to pass on" : "Message the member"}
          className={cn(
            "max-h-[120px] rounded-lg border border-input/90 bg-background/70 px-2.5 py-1.5 text-[12px] leading-snug text-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25",
            off && "opacity-50"
          )}
          placeholderClassName="border-transparent bg-transparent"
        />
        <DictateButton inputRef={elementRef} disabled={off} className="size-8" />
        <Button
          type="submit"
          size="icon"
          disabled={!target || !body.trim() || sending}
          aria-label="Send"
          className="size-8 shrink-0"
        >
          <Send className="size-3.5" />
        </Button>
      </div>
    </form>
  );
}

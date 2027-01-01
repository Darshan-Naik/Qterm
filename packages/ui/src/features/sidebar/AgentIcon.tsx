import { Bot, TerminalSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { getProvider, normalizeProviderId, providerLabel } from "@/lib/providers";
import { agentMark } from "./agentMarks";
import claudeIcon from "@/assets/agents/claude.png";
import codexIcon from "@/assets/agents/codex.png";
import geminiIcon from "@/assets/agents/gemini.png";
import grokIcon from "@/assets/agents/grok.png";
import agyIcon from "@/assets/agents/agy.png";
import cursorIcon from "@/assets/agents/cursor.png";

const PROVIDER_ICONS: Record<string, string> = {
  claude: claudeIcon,
  codex: codexIcon,
  gemini: geminiIcon,
  grok: grokIcon,
  agy: agyIcon,
  cursor: cursorIcon,
};

/** Logos drawn in white only, which a light theme would hide. */
const WHITE_ICONS = new Set(["codex", "cursor", "gemini"]);

export const agentLabel = providerLabel;
export const normalizeAgentId = normalizeProviderId;

export function AgentIcon({ agent, className }: { agent?: string; className?: string }) {
  const id = normalizeProviderId(agent || "");
  const src = id ? PROVIDER_ICONS[id] : undefined;

  if (!src) {
    const mark = agentMark(id);
    if (mark) {
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0", className)}>
          {mark}
        </svg>
      );
    }
    const Fallback = getProvider(id) ? Bot : TerminalSquare;
    return <Fallback className={cn("size-4 opacity-50", className)} />;
  }

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={cn(
        "size-4 shrink-0 rounded-[3px] object-contain",
        WHITE_ICONS.has(id) && "invert dark:invert-0",
        className
      )}
    />
  );
}

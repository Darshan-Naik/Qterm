import { Bot, TerminalSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { getProvider, normalizeProviderId, providerLabel } from "@/lib/providers";
import { Monogram } from "./Monogram";
import claudeIcon from "@/assets/agents/claude.png";
import codexIcon from "@/assets/agents/codex.png";
import geminiIcon from "@/assets/agents/gemini.png";
import grokIcon from "@/assets/agents/grok.png";
import agyIcon from "@/assets/agents/agy.png";
import cursorIcon from "@/assets/agents/cursor.png";
import { PROVIDER_GLYPHS, PROVIDER_MONOGRAMS } from "./providerGlyphs";

const PROVIDER_ICONS: Record<string, string> = {
  claude: claudeIcon,
  codex: codexIcon,
  gemini: geminiIcon,
  grok: grokIcon,
  agy: agyIcon,
  cursor: cursorIcon,
};

export const agentLabel = providerLabel;
export const normalizeAgentId = normalizeProviderId;

export function AgentIcon({ agent, className }: { agent?: string; className?: string }) {
  const id = normalizeProviderId(agent || "");
  const src = id ? PROVIDER_ICONS[id] : undefined;

  if (!src) {
    const glyph = PROVIDER_GLYPHS[id];
    const monogram = PROVIDER_MONOGRAMS[id];
    if (glyph || monogram) {
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0", className)}>
          {glyph ?? <Monogram {...monogram} />}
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
      className={cn("size-4 shrink-0 rounded-[3px] object-contain", className)}
    />
  );
}

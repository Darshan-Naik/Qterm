import { AgentOrb } from "./AgentOrb";
import {
  LOOK_COMMAND,
  LOOK_COMPACTING,
  LOOK_THINKING,
  LOOK_WAITING,
  LOOK_WORKING,
  toolOrbLook,
  type AgentOrbLook,
} from "./agentOrbLook";

export type ChatOrbKind =
  /** Working, with nothing more specific to say. */
  | "working"
  /** Paused on the user: an approval or a question. */
  | "waiting"
  /** Summarising the conversation to free up context. */
  | "compacting"
  /** A background sub-agent. */
  | "agent"
  /** A background command. */
  | "command";

const KIND_LOOK: Record<ChatOrbKind, AgentOrbLook> = {
  working: LOOK_THINKING,
  waiting: LOOK_WAITING,
  compacting: LOOK_COMPACTING,
  agent: LOOK_WORKING,
  command: LOOK_COMMAND,
};

export type ChatOrbProps = {
  /** What is in progress: a kind of activity... */
  kind?: ChatOrbKind;
  /** ...or the name of the running tool, which wins when set. */
  tool?: string | null;
  /** px, 14 to 16 in the chat. */
  size?: number;
  /** Tint. Defaults to `--chat-orb-color`, then the running status colour. */
  color?: string;
  className?: string;
  label?: string;
};

/**
 * The activity orb for the chat stream, in place of a spinner: the same
 * looks the session list uses, so "searching" or "running a command" reads
 * the same in both. Bash is a tap, Agent/Task working, lookups searching,
 * anything else thinking.
 */
export function ChatOrb({ kind = "working", tool, size = 16, color, className, label }: ChatOrbProps) {
  return (
    <AgentOrb
      look={tool ? toolOrbLook(tool) : KIND_LOOK[kind]}
      size={size}
      color={color ?? "var(--chat-orb-color, var(--color-status-running))"}
      className={className}
      label={label}
    />
  );
}

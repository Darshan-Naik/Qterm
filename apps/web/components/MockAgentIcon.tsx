import { MockTerminalGlyph } from "./MockTerminalGlyph";

/** Generic session glyph for hero mocks. No third-party product marks. */
export function MockAgentIcon({ agent, size = 16 }: { agent?: string; size?: number }) {
  if (!agent || agent === "shell") {
    return (
      <span className="inline-flex">
        <MockTerminalGlyph size={size} />
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center rounded-[3px] border border-white/12 bg-white/6 text-[9px] font-medium text-foreground/70"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      A
    </span>
  );
}

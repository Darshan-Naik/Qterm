import { InvocationChipFace } from "./InvocationChipFace";
import type { Invocation } from "./invocations";

/** What a draft calls, each with a way to take it out. Nothing to draw without any. */
export function InvocationChips({
  invocations,
  onRemove,
}: {
  invocations: Invocation[];
  onRemove: (invocation: Invocation) => void;
}) {
  if (invocations.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {invocations.map((invocation) => (
        <InvocationChipFace
          key={`${invocation.start}:${invocation.raw}`}
          kind={invocation.kind}
          label={invocation.label}
          description={invocation.description}
          onRemove={() => onRemove(invocation)}
        />
      ))}
    </div>
  );
}

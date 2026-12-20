import { NOTCH_COLORS } from "./notchTokens";

/** Three small bars that breathe while an agent is mid-turn. */
export function ActivityBars({ animate }: { animate: boolean }) {
  return (
    <span className="flex h-3 items-end gap-[2px]" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-[2px] rounded-full"
          style={{
            backgroundColor: NOTCH_COLORS.running,
            height: i === 1 ? 10 : 6,
            animation: animate ? `notch-bar 1.1s ease-in-out ${i * 0.16}s infinite` : undefined,
          }}
        />
      ))}
    </span>
  );
}

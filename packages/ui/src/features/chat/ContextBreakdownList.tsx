import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { CHEVRON_TURN } from "@/lib/motion";
import { shortTokens } from "@/lib/formatTokens";
import { cn } from "@/lib/utils";
import type { ChatContextBreakdown } from "./types";

// One colour per part in use, in the order the agent lists them; what is
// left (the reserve, free space, things not loaded) is grey. App tokens, so
// it reads right in every theme.
const PART_COLORS = [
  "var(--color-primary)",
  "var(--color-status-error)",
  "var(--color-status-success)",
  "var(--color-status-waiting)",
];
const OTHER_COLOR = "var(--color-muted-foreground)";

function share(tokens: number, max: number): string {
  const pct = (tokens / max) * 100;
  return pct > 0 && pct < 0.1 ? "<0.1%" : `${pct.toFixed(1)}%`;
}

type RowProps = { color: string; faint?: boolean; label: string; tokens: number; pct: string };

function Row({ color, faint, label, tokens, pct }: RowProps) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={cn("size-2 shrink-0 rounded-[2px]", faint && "opacity-40")} style={{ background: color }} />
      <span className={cn("min-w-0 flex-1 truncate", faint && "text-muted-foreground")}>{label}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{shortTokens(tokens)}</span>
      <span className="w-11 shrink-0 text-right tabular-nums text-muted-foreground">{pct}</span>
    </div>
  );
}

/**
 * What is taking up the agent's context: a bar split by part, a row per
 * part, then (when the agent says) what each bigger part is made of, folded.
 */
export function ContextBreakdownList({ breakdown }: { breakdown: ChatContextBreakdown }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const used = breakdown.rows.filter((r) => r.kind === "used");
  const rest = breakdown.rows.filter((r) => r.kind === "reserved" || r.kind === "free");
  const deferred = breakdown.rows.filter((r) => r.kind === "deferred");
  const colorOf = (i: number) => PART_COLORS[i] ?? OTHER_COLOR;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-border/60">
        {used.map((row, i) => (
          <span
            key={row.label}
            className="h-full"
            style={{
              width: `${(row.tokens / breakdown.max) * 100}%`,
              background: colorOf(i),
              opacity: i >= PART_COLORS.length ? 0.6 : 1,
            }}
          />
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        {used.map((row, i) => (
          <Row key={row.label} color={colorOf(i)} label={row.label} tokens={row.tokens} pct={share(row.tokens, breakdown.max)} />
        ))}
      </div>

      {rest.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {rest.map((row) => (
            <Row
              key={row.label}
              color={OTHER_COLOR}
              faint={row.kind === "free"}
              label={row.label}
              tokens={row.tokens}
              pct={share(row.tokens, breakdown.max)}
            />
          ))}
        </div>
      ) : null}

      {deferred.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {deferred.map((row) => (
            <Row key={row.label} color={OTHER_COLOR} label={row.label} tokens={row.tokens} pct="" />
          ))}
        </div>
      ) : null}

      {breakdown.details?.map((group) => {
        const expanded = open.has(group.label);
        const items = group.items ?? [];
        return (
          <div key={group.label} className="flex flex-col">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() =>
                setOpen((cur) => {
                  const next = new Set(cur);
                  if (expanded) next.delete(group.label);
                  else next.add(group.label);
                  return next;
                })
              }
              className="-mx-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs transition-colors focus-ring hover:bg-hover"
            >
              <ChevronRight
                className={cn("size-3 shrink-0 text-muted-foreground", CHEVRON_TURN, expanded && "rotate-90")}
              />
              <span className="min-w-0 flex-1 truncate">{group.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{items.length}</span>
            </button>
            <Reveal open={expanded} className="flex flex-col gap-1 pl-[18px] pt-1">
              {items.map((item) => (
                <div key={item.name} title={item.name} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{shortTokens(item.tokens)}</span>
                </div>
              ))}
            </Reveal>
          </div>
        );
      })}
    </div>
  );
}

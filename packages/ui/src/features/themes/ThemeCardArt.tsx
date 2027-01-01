import type { ThemeSwatch } from "./themeSwatches";

/** A little window drawn in the theme's own colours, so a card shows the theme rather than naming it. */
export function ThemeCardArt({ swatch: { looks, vars } }: { swatch: ThemeSwatch }) {
  return (
    <div className="relative h-16" aria-hidden>
      {looks.map((look, i) => (
        <div
          key={look}
          className={`absolute inset-0 ${look}`}
          // The second look shows through the right half.
          style={{ ...vars, clipPath: i ? "inset(0 0 0 50%)" : undefined }}
        >
          <div className="flex h-full" style={{ background: "var(--background)" }}>
            <div className="w-7 shrink-0" style={{ background: "var(--sidebar)" }}>
              <div className="mx-1.5 mt-2 h-1 rounded-full opacity-50" style={{ background: "var(--muted-foreground)" }} />
              <div className="mx-1.5 mt-1.5 h-1 rounded-full opacity-30" style={{ background: "var(--muted-foreground)" }} />
            </div>
            <div className="min-w-0 flex-1 border-l px-2 py-2" style={{ borderColor: "var(--border)" }}>
              <div className="h-1.5 w-2/3 rounded-full opacity-75" style={{ background: "var(--foreground)" }} />
              <div className="mt-1.5 h-1 w-full rounded-full opacity-45" style={{ background: "var(--muted-foreground)" }} />
              <div className="mt-1 h-1 w-5/6 rounded-full opacity-45" style={{ background: "var(--muted-foreground)" }} />
              <div className="mt-2 h-2 w-10 rounded" style={{ background: "var(--primary)" }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

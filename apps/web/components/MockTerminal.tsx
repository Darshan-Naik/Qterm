const TONE = {
  muted: "text-muted-foreground",
  fg: "text-foreground/90",
  ok: "text-ok",
} as const;

export function MockTerminal({ lines }: { lines: ReadonlyArray<{ text: string; tone: keyof typeof TONE }> }) {
  return (
    <div className="min-w-0 flex-1 overflow-hidden p-3 font-mono text-[11.5px] leading-6">
      {lines.map((line, index) => (
        <div
          key={`${line.text}-${index}`}
          className={`mock-line truncate ${TONE[line.tone]}`}
          style={{ animationDelay: `${0.25 + index * 0.18}s` }}
        >
          {line.text}
        </div>
      ))}
      <div className="text-muted-foreground">
        acme-web % <span className="term-caret" />
      </div>
    </div>
  );
}

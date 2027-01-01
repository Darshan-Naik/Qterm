/** A bot's own text as it reads, before it is edited. */
export function BotTextView({ text, empty }: { text: string; empty: string }) {
  return text ? (
    <p className="max-h-56 select-text overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/85">
      {text}
    </p>
  ) : (
    <p className="py-1 text-xs text-muted-foreground">{empty}</p>
  );
}

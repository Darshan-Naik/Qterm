/** An agent stopped on a question, which is what "Needs input" means. */
export function MockQuestion() {
  return (
    <div className="mock-prompt rounded-lg border border-amber-400/25 bg-amber-400/7 px-3 py-2.5">
      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-amber-200/90">Needs input</div>
      <p className="mt-1.5 text-[12px] leading-snug text-foreground/90">Keep the old token valid for five minutes?</p>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="mock-prompt-yes rounded-md px-2 py-0.5 text-[11px] text-amber-50">Yes</span>
        <span className="rounded-md bg-white/6 px-2 py-0.5 text-[11px] text-muted-foreground">No</span>
      </div>
    </div>
  );
}

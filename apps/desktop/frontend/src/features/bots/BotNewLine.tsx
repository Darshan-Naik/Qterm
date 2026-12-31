/** Where a bot's unread replies begin. useBotReading finds it by its attribute. */
export function BotNewLine() {
  return (
    <div data-new-line="" role="separator" aria-label="New replies" className="my-2 flex items-center gap-2.5">
      <span className="flex-1 border-t border-primary/35" />
      <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-meta font-medium leading-none text-primary">
        New replies
      </span>
      <span className="flex-1 border-t border-primary/35" />
    </div>
  );
}

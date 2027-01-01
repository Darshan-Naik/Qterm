/** The heading of a part of a schedule's page. */
export function ScheduleSectionLabel({ children }: { children: string }) {
  return <h3 className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">{children}</h3>;
}

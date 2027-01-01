/** A breadcrumb menu with nothing in it. */
export function CrumbEmpty({ children }: { children: string }) {
  return <div className="px-2 py-2 text-center text-xs text-muted-foreground">{children}</div>;
}

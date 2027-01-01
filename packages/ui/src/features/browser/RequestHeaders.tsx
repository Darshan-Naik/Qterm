type RequestHeadersProps = {
  title: string;
  headers?: Record<string, string | undefined> | null;
};

/** A request's or a response's headers, by name. */
export function RequestHeaders({ title, headers }: RequestHeadersProps) {
  const rows = Object.entries(headers ?? {});
  if (rows.length === 0) return null;
  return (
    <section>
      <h4 className="mb-1 font-medium text-foreground">{title}</h4>
      <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-0.5 font-mono text-meta">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="truncate" title={name}>
              {name}
            </dt>
            <dd className="min-w-0 select-text break-all text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** A QR code from its rows ("1" where it is dark). Dark on white in every theme: that is what cameras look for. */
export function QrCode({ rows, label }: { rows: readonly string[]; label: string }) {
  // Four squares of nothing around it are part of the code.
  const size = rows.length + 8;
  const path = rows.flatMap((row, y) => [...row.matchAll(/1+/g)].map((run) => `M${run.index + 4} ${y + 4}h${run[0].length}v1h-${run[0].length}z`));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="size-56 rounded-lg">
      <rect width={size} height={size} fill="white" />
      <path d={path.join("")} fill="black" />
    </svg>
  );
}

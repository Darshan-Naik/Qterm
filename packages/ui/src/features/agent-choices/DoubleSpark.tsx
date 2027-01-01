import type { SVGProps } from "react";

/** A four-pointed spark around a centre, its sides drawn in. */
function spark(x: number, y: number, r: number): string {
  const near = r * 0.16;
  const far = r * 0.36;
  return [
    `M${x} ${y - r}`,
    `C${x + near} ${y - far} ${x + far} ${y - near} ${x + r} ${y}`,
    `C${x + far} ${y + near} ${x + near} ${y + far} ${x} ${y + r}`,
    `C${x - near} ${y + far} ${x - far} ${y + near} ${x - r} ${y}`,
    `C${x - far} ${y - near} ${x - near} ${y - far} ${x} ${y - r}Z`,
  ].join("");
}

const PATH = spark(9.5, 14, 9) + spark(19, 5, 4.75);

/** Two sparks, for ultracode. Filled, so it reads at the size of a letter. */
export function DoubleSpark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden={!props["aria-label"]} {...props}>
      <path d={PATH} />
    </svg>
  );
}

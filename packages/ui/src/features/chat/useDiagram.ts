import { useEffect, useState } from "react";
import { drawDiagram, drawnDiagram } from "./chatDiagram";

/** A diagram's drawing: undefined until it is made, null when it can't be. */
export function useDiagram(source: string): string | null | undefined {
  const [svg, setSvg] = useState(() => drawnDiagram(source));
  useEffect(() => {
    let alive = true;
    setSvg(drawnDiagram(source));
    void drawDiagram(source).then((next) => {
      if (alive) setSvg(next);
    });
    return () => {
      alive = false;
    };
  }, [source]);
  return svg;
}

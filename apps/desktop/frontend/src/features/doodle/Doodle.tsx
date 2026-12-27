import { useEffect, useRef, useState } from "react";
import { DoodlePage } from "../../../wailsjs/go/main/App";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMotionLevel } from "@/lib/motion";
import { useRootDark } from "@/lib/rootAttrs";
import { cn } from "@/lib/utils";
import type { DoodlePlace } from "./doodleState";
import { takeIntro, useDoodle } from "./doodleStore";

// A page is told these in its guide (apps/doodles/README.md): change them together.
const FULL_PX = 150;
const STRIP_PX = 40;
/** How far it reaches down behind the box, to stand on its edge. */
const OVERLAP_PX = 6;
const HINT_MS = 2_500;

/**
 * The occasion's doodle, standing on the chat box. Goes right before the box.
 * View > Hide Doodle puts it away, which a right-click says.
 */
export function Doodle({ place = "full" }: { place?: DoodlePlace }) {
  const doodle = useDoodle();
  const dark = useRootDark();
  const still = useMotionLevel() !== "full";
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState("");
  const [ready, setReady] = useState(false);
  // Where it was right-clicked, from its top left.
  const [hintAt, setHintAt] = useState<{ x: number; y: number } | null>(null);
  const rev = doodle?.rev ?? "";

  // Built once for each load: asking again would use up the opening.
  useEffect(() => {
    setReady(false);
    setPage("");
    if (!rev) return;
    let stale = false;
    void DoodlePage(rev, { dark, still, intro: !still && takeIntro(rev) })
      .then((html) => {
        if (!stale) setPage(html);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [rev, dark, still]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
      const said = event.data as { doodle?: unknown; x?: unknown; y?: unknown } | null;
      if (said?.doodle === "right-click") setHintAt({ x: Number(said.x), y: Number(said.y) });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!hintAt) return;
    const timer = window.setTimeout(() => setHintAt(null), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [hintAt]);

  if (!doodle || !page) return null;
  const height = place === "full" ? FULL_PX : STRIP_PX;
  return (
    <div
      data-doodle={place}
      className="relative transition-[height] duration-200"
      style={{ height: place === "strip" ? STRIP_PX - OVERLAP_PX : 0 }}
    >
      {place === "full" ? null : (
        // What scrolls behind it, softened towards the box.
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-chat/80 to-chat/20 backdrop-blur-[2px] [mask-image:linear-gradient(to_top,black_65%,transparent)]"
          style={{ height: STRIP_PX }}
        />
      )}
      <iframe
        ref={frameRef}
        title="Doodle"
        srcDoc={page}
        tabIndex={-1}
        sandbox="allow-scripts"
        onLoad={() => setReady(true)}
        className={cn(
          "absolute inset-x-0 w-full border-0 bg-transparent transition-opacity duration-500",
          ready ? "opacity-100" : "opacity-0"
        )}
        style={{ height, bottom: -OVERLAP_PX, colorScheme: "normal" }}
      />
      {hintAt ? (
        <Tooltip open>
          <TooltipTrigger asChild>
            <span
              aria-hidden
              className="pointer-events-none absolute"
              style={{ left: hintAt.x, bottom: height - hintAt.y - OVERLAP_PX }}
            />
          </TooltipTrigger>
          <TooltipContent side="top">Hide it from the View menu</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );
}

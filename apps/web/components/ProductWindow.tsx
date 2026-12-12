"use client";

import { useEffect, useState } from "react";
import { MockBottomBar } from "./MockBottomBar";
import { MockSidebar } from "./MockSidebar";
import { MockSplit } from "./MockSplit";
import { MockTopBar } from "./MockTopBar";

export function ProductWindow() {
  const [scene, setScene] = useState<"thinking" | "input">("thinking");

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setScene("input");
      return;
    }

    const id = window.setInterval(() => {
      setScene((current) => (current === "thinking" ? "input" : "thinking"));
    }, 7000);

    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="hero-window relative">
      <div className="hero-window-glow pointer-events-none absolute inset-x-8 -bottom-10 h-24 blur-2xl" />
      <div
        aria-hidden="true"
        className="relative overflow-hidden rounded-xl border border-white/10 bg-background shadow-[0_40px_90px_-28px_rgba(0,0,0,0.78)] ring-1 ring-white/6"
      >
        <MockTopBar title="review" />
        <div className="flex min-h-[400px] sm:min-h-[468px]">
          <MockSidebar agent={scene} />
          <MockSplit agent={scene} />
        </div>
        <MockBottomBar />
      </div>
    </div>
  );
}

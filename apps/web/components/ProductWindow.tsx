"use client";

import { useEffect, useState } from "react";
import { MockBottomBar } from "./MockBottomBar";
import { MockBrowserScene } from "./MockBrowserScene";
import { MockReviewScene } from "./MockReviewScene";
import { MockSceneTabs, PRODUCT_SCENES, type ProductSceneId } from "./MockSceneTabs";
import { MockSidebar } from "./MockSidebar";
import { MockSplit } from "./MockSplit";
import { MockOrchestratorScene } from "./MockOrchestratorScene";
import { MockTopBar } from "./MockTopBar";

export function ProductWindow() {
  const [scene, setScene] = useState<"thinking" | "input">("thinking");
  const [activeTab, setActiveTab] = useState<ProductSceneId>("chat");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setScene("input");
      return;
    }

    const id = window.setInterval(() => {
      setScene((current) => (current === "thinking" ? "input" : "thinking"));
    }, 6000);

    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (paused) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    const order: ProductSceneId[] = ["chat", "review", "orchestrators", "browser"];
    const id = window.setInterval(() => {
      setActiveTab((cur) => order[(order.indexOf(cur) + 1) % order.length]);
    }, 8500);
    return () => window.clearInterval(id);
  }, [paused]);

  const currentMeta = PRODUCT_SCENES.find((s) => s.id === activeTab) ?? PRODUCT_SCENES[0];

  const handleSelect = (id: ProductSceneId) => {
    setPaused(true);
    setActiveTab(id);
  };

  return (
    <div className="hero-window relative">
      <div className="hero-window-glow pointer-events-none absolute inset-x-8 -bottom-10 h-24 blur-2xl" />
      <div
        aria-hidden="true"
        className="relative overflow-hidden rounded-xl border border-white/10 bg-background shadow-[0_40px_90px_-28px_rgba(0,0,0,0.78)] ring-1 ring-white/6"
      >
        <MockTopBar title={currentMeta.title} />
        <div className="flex min-h-[380px] sm:min-h-[430px]">
          <MockSidebar agent={scene} />
          {activeTab === "chat" ? <MockSplit agent={scene} /> : null}
          {activeTab === "review" ? <MockReviewScene /> : null}
          {activeTab === "orchestrators" ? <MockOrchestratorScene /> : null}
          {activeTab === "browser" ? <MockBrowserScene /> : null}
        </div>
        <MockBottomBar />
      </div>
      <MockSceneTabs active={activeTab} onSelect={handleSelect} />
      <p className="mx-auto mt-3 max-w-xl text-center text-[13px] leading-relaxed text-muted-foreground">
        {currentMeta.caption}
      </p>
    </div>
  );
}

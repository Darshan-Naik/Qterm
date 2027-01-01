"use client";

import { useEffect, useState } from "react";
import { MockBrowserScene } from "./MockBrowserScene";
import { MockChatScene } from "./MockChatScene";
import { MockOrchestratorScene } from "./MockOrchestratorScene";
import { MockReviewScene } from "./MockReviewScene";
import { MockSceneTabs, PRODUCT_SCENES, type ProductSceneId } from "./MockSceneTabs";
import { MockSidebar } from "./MockSidebar";
import { MockTabStrip } from "./MockTabStrip";
import { MockToolPanel } from "./MockToolPanel";
import { MockTopBar } from "./MockTopBar";

export function ProductWindow() {
  const [needsInput, setNeedsInput] = useState(false);
  const [activeTab, setActiveTab] = useState<ProductSceneId>("chat");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setNeedsInput(true);
      return;
    }

    const id = window.setInterval(() => setNeedsInput((current) => !current), 6000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (paused) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    const id = window.setInterval(() => {
      setActiveTab((current) => {
        const index = PRODUCT_SCENES.findIndex((scene) => scene.id === current);
        return PRODUCT_SCENES[(index + 1) % PRODUCT_SCENES.length].id;
      });
    }, 8500);
    return () => window.clearInterval(id);
  }, [paused]);

  const scene = PRODUCT_SCENES.find((s) => s.id === activeTab) ?? PRODUCT_SCENES[0];

  const handleSelect = (id: ProductSceneId) => {
    setPaused(true);
    setActiveTab(id);
  };

  return (
    <div className="hero-window">
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-xl border border-white/12 bg-background shadow-[0_40px_90px_-28px_rgba(0,0,0,0.8)]"
      >
        <MockTopBar place="acme-web" title={scene.title} />
        <div className="flex h-[440px] sm:h-[470px]">
          <MockSidebar focused={needsInput ? "action_required" : "thinking"} />
          <div className="flex min-w-0 flex-1 flex-col">
            <MockTabStrip tabs={scene.tabs} />
            {activeTab === "chat" ? <MockChatScene needsInput={needsInput} /> : null}
            {activeTab === "review" ? <MockReviewScene /> : null}
            {activeTab === "orchestrators" ? <MockOrchestratorScene /> : null}
            {activeTab === "browser" ? <MockBrowserScene /> : null}
          </div>
          <MockToolPanel view={activeTab === "review" ? "git" : "files"} />
        </div>
      </div>
      <MockSceneTabs active={activeTab} onSelect={handleSelect} />
      <p className="mx-auto mt-3 max-w-xl text-center text-[13px] leading-relaxed text-muted-foreground">
        {scene.caption}
      </p>
    </div>
  );
}

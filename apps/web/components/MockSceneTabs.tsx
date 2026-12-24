export type ProductSceneId = "chat" | "review" | "orchestrators" | "browser";

export const PRODUCT_SCENES: ReadonlyArray<{
  id: ProductSceneId;
  label: string;
  title: string;
  caption: string;
}> = [
  {
    id: "chat",
    label: "Chat + Terminal",
    title: "acme / api-auth",
    caption: "Steer in chat with live shell cards beside a real zero-lag terminal.",
  },
  {
    id: "review",
    label: "Code + Diff Review",
    title: "src/auth/tokens.ts",
    caption: "Theme-synced syntax highlighting, inline git blame, and line-anchored review notes.",
  },
  {
    id: "orchestrators",
    label: "Team Canvas",
    title: "Orchestrator: Ship API v2",
    caption: "Watch teammates coordinate with live message sparks and drag to relay tasks.",
  },
  {
    id: "browser",
    label: "In-App Browser",
    title: "localhost:3000/checkout",
    caption: "Annotate elements, inspect Network and Console logs, and send feedback to your agent.",
  },
];

export function MockSceneTabs({
  active,
  onSelect,
}: {
  active: ProductSceneId;
  onSelect: (id: ProductSceneId) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Preview workspace surfaces"
      className="mx-auto mt-5 flex flex-wrap items-center justify-center gap-1.5"
    >
      {PRODUCT_SCENES.map((scene) => {
        const selected = scene.id === active;
        return (
          <button
            key={scene.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(scene.id)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-[12px] font-medium transition-all ${
              selected
                ? "border-white/20 bg-white/10 text-foreground shadow-sm"
                : "border-white/6 bg-white/[0.02] text-muted-foreground hover:border-white/14 hover:text-foreground/90"
            }`}
          >
            {scene.label}
          </button>
        );
      })}
    </div>
  );
}

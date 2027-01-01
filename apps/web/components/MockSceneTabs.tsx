import type { MockTab } from "./MockTabStrip";

export type ProductSceneId = "chat" | "review" | "orchestrators" | "browser";

export const PRODUCT_SCENES: ReadonlyArray<{
  id: ProductSceneId;
  label: string;
  title: string;
  caption: string;
  tabs: readonly MockTab[];
}> = [
  {
    id: "chat",
    label: "Chat and terminal",
    title: "Checkout flow",
    caption: "A chat with an agent beside your shell, with projects listed by the computer they are on.",
    tabs: [
      { label: "Checkout flow", icon: "chat", active: true },
      { label: "shell", icon: "terminal" },
    ],
  },
  {
    id: "review",
    label: "Review",
    title: "tokens.ts",
    caption: "Read the diff, leave a note on a line, and send it back to the agent.",
    tabs: [
      { label: "Checkout flow", icon: "chat" },
      { label: "tokens.ts", icon: "diff", active: true },
    ],
  },
  {
    id: "orchestrators",
    label: "Team",
    title: "Ship API v2",
    caption: "A lead agent hires a team, and you watch who says what to whom.",
    tabs: [{ label: "Ship API v2", icon: "team", active: true }],
  },
  {
    id: "browser",
    label: "Browser",
    title: "localhost:3000",
    caption: "Point at an element on the page and tell the agent what is wrong with it.",
    tabs: [
      { label: "Checkout flow", icon: "chat" },
      { label: "localhost:3000", icon: "globe", active: true },
    ],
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
    <div role="group" aria-label="What the picture shows" className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
      {PRODUCT_SCENES.map((scene) => {
        const selected = scene.id === active;
        return (
          <button
            key={scene.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(scene.id)}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
              selected
                ? "border-white/20 bg-white/10 text-foreground"
                : "border-white/8 text-muted-foreground hover:border-white/16 hover:text-foreground"
            }`}
          >
            {scene.label}
          </button>
        );
      })}
    </div>
  );
}

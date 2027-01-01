import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { HERO_PROVIDERS, PROVIDER_COUNT } from "@/lib/providers";
import { SITE } from "@/lib/site";

export const alt = SITE.seoTitle;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const icon = await readFile(join(process.cwd(), "public/icon.svg"));
  const src = `data:image/svg+xml;base64,${icon.toString("base64")}`;
  const named = HERO_PROVIDERS.slice(0, 5);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#0a0a0c",
          color: "#f4f4f5",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <img src={src} width={84} height={84} alt="" />
          <div style={{ display: "flex", fontSize: 30, color: "#d4d4d8" }}>
            {SITE.name} {SITE.version}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", maxWidth: 940, fontSize: 68, fontWeight: 600, letterSpacing: -2, lineHeight: 1.08 }}>
            {SITE.tagline}
          </div>
          <div style={{ display: "flex", fontSize: 27, color: "#a1a1aa" }}>
            {named.map((agent) => agent.name).join(" · ")} · +{PROVIDER_COUNT - named.length} more
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 30,
            borderTop: "1px solid #27272a",
            paddingTop: 24,
            fontSize: 22,
            color: "#a1a1aa",
          }}
        >
          <span>Your other computers, over SSH</span>
          <span>Shared MCP servers</span>
          <span>Free and open source</span>
        </div>
      </div>
    ),
    size,
  );
}

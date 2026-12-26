import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

export const alt = SITE.seoTitle;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const icon = await readFile(join(process.cwd(), "public/favicon.png"));
  const src = `data:image/png;base64,${icon.toString("base64")}`;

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
          background: "linear-gradient(180deg, #1a1a1d 0%, #131315 100%)",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <img
            src={src}
            width={64}
            height={64}
            alt=""
            style={{ borderRadius: 16 }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "6px 16px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(255,255,255,0.06)",
              fontSize: 20,
              color: "#d4d4d8",
            }}
          >
            Qterm {SITE.version} · Native AI Workspace for Mac
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 64, fontWeight: 600, letterSpacing: -2, lineHeight: 1.06 }}>
            One calm Mac workspace for every coding agent.
          </div>
          <div style={{ fontSize: 26, color: "#a1a1aa", lineHeight: 1.4 }}>
            42 coding agents · Claude Code · Codex · Antigravity · OpenCode · Copilot · +37 more
          </div>
        </div>

        <div style={{ display: "flex", gap: 28, fontSize: 20, color: "#71717a" }}>
          <span>Chat + Steering</span>
          <span>MacBook Notch</span>
          <span>Live Team Canvas</span>
          <span>Diff Review + Browser</span>
        </div>
      </div>
    ),
    size,
  );
}

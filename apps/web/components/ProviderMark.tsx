import Image from "next/image";
import type { ReactElement } from "react";
import type { ProviderSpec } from "@/lib/providers";

const MARK_ALIASES: Record<string, string> = {
  opencode2: "opencode",
  "qoder-cn": "qoder",
  "minimax-code": "minimax",
};

const DRAWN: Record<string, () => ReactElement> = {
  opencode: () => (
    <>
      <path fillRule="evenodd" clipRule="evenodd" d="M4 3h16v18H4V3Zm3.5 3.5v11h9v-11h-9Z" fill="currentColor" />
      <rect x="9.5" y="9" width="5" height="6" fill="currentColor" fillOpacity="0.45" />
    </>
  ),
  copilot: () => (
    <>
      <path
        d="M12 4C7.8 4 5.2 6.2 4.6 9.5C3.1 10.1 2 11.6 2 13.4V15.5C2 17.5 3.6 19 5.8 19H18.2C20.4 19 22 17.5 22 15.5V13.4C22 11.6 20.9 10.1 19.4 9.5C18.8 6.2 16.2 4 12 4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect x="6" y="10.2" width="12" height="5.6" rx="2.8" fill="currentColor" fillOpacity="0.18" />
      <circle cx="9.3" cy="13" r="1.35" fill="currentColor" />
      <circle cx="14.7" cy="13" r="1.35" fill="currentColor" />
    </>
  ),
  pi: () => (
    <path
      d="M4.5 7.5H19.5M9.2 7.5V16.8C9.2 17.8 8.6 18.6 7.5 18.8M15 7.5V16C15 17.6 16 18.5 17.4 18.5C18.1 18.5 18.7 18.2 19.1 17.8"
      stroke="#A78BFA"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  kiro: () => (
    <>
      <path
        d="M12 3C7.58 3 4.5 6.3 4.5 10.6V19.6C4.5 20.4 5.45 20.8 6.02 20.25L8.4 18L10.7 20.2C11.4 20.85 12.6 20.85 13.3 20.2L15.6 18L17.98 20.25C18.55 20.8 19.5 20.4 19.5 19.6V10.6C19.5 6.3 16.42 3 12 3Z"
        fill="#9046FF"
        fillOpacity="0.2"
        stroke="#9046FF"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="9.6" cy="11" r="1.35" fill="#9046FF" />
      <circle cx="14.4" cy="11" r="1.35" fill="#9046FF" />
    </>
  ),
  kimi: () => (
    <>
      <circle cx="12" cy="12" r="9" stroke="#38BDF8" strokeWidth="1.6" strokeOpacity="0.45" />
      <path
        d="M8.5 7.2V16.8M8.5 12.2L14.8 7.4M11.3 10.4L15.6 16.8"
        stroke="#38BDF8"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.8" cy="6.2" r="1.6" fill="#38BDF8" />
    </>
  ),
  droid: () => (
    <>
      <path
        d="M12 2.5L20 7.1V16.9L12 21.5L4 16.9V7.1L12 2.5Z"
        fill="#F97316"
        fillOpacity="0.16"
        stroke="#F97316"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="9.4" cy="11.5" r="1.35" fill="#F97316" />
      <circle cx="14.6" cy="11.5" r="1.35" fill="#F97316" />
      <path d="M9.5 15.2H14.5" stroke="#F97316" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  goose: () => (
    <>
      <path
        d="M4 15.5C6.5 9.2 12.5 5 19.5 4.5C18.2 10.8 14.5 15.8 8.8 18.6L4 15.5Z"
        fill="#10B981"
        fillOpacity="0.22"
        stroke="#10B981"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M7.5 15.2C10.5 12.2 13.8 10 17.8 8.2" stroke="#10B981" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  cline: () => (
    <>
      <path d="M8.5 5.5H6C4.9 5.5 4 6.4 4 7.5V16.5C4 17.6 4.9 18.5 6 18.5H8.5" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
      <path d="M15.5 5.5H18C19.1 5.5 20 6.4 20 7.5V16.5C20 17.6 19.1 18.5 18 18.5H15.5" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="9.8" cy="11.5" r="1.4" fill="#3B82F6" />
      <circle cx="14.2" cy="11.5" r="1.4" fill="#3B82F6" />
    </>
  ),
  "qwen-code": () => (
    <>
      <circle cx="11.5" cy="11.5" r="7" stroke="#6366F1" strokeWidth="2.1" />
      <path d="M15.2 15.2L20 20" stroke="#6366F1" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M11.5 7.8L12.5 10.5L15.2 11.5L12.5 12.5L11.5 15.2L10.5 12.5L7.8 11.5L10.5 10.5L11.5 7.8Z" fill="#6366F1" />
    </>
  ),
  muse: () => (
    <>
      <path
        d="M4 17V8.5C4 7.4 5.3 6.9 6.1 7.7L12 13.6L17.9 7.7C18.7 6.9 20 7.4 20 8.5V17"
        stroke="#06B6D4"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="6.2" r="1.5" fill="#06B6D4" />
    </>
  ),
  aider: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3.5" fill="#22C55E" fillOpacity="0.14" stroke="#22C55E" strokeWidth="1.7" />
      <path d="M8.4 16L12 8L15.6 16M9.7 13.5H14.3" stroke="#22C55E" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  kilo: () => (
    <path
      d="M6.5 4.5V19.5M14.5 4.5L9 12H14.2L11.2 19.5L18 10.6H12.8L14.5 4.5Z"
      stroke="#EAB308"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
};

const MONOGRAMS: Record<string, [string, string]> = {
  amp: ["Am", "#EF4444"],
  aug: ["Au", "#8B5CF6"],
  autohand: ["AH", "#0EA5E9"],
  codebuddy: ["CB", "#3B82F6"],
  codebuff: ["Bf", "#84CC16"],
  "command-code": ["CC", "#A855F7"],
  continue: ["Cn", "#6366F1"],
  crush: ["Cr", "#D946EF"],
  devin: ["Dv", "#14B8A6"],
  dsh: ["DS", "#64748B"],
  fx: ["FX", "#F43F5E"],
  hermes: ["He", "#F59E0B"],
  "mimo-code": ["Mi", "#FB923C"],
  minimax: ["MM", "#E11D48"],
  "mistral-vibe": ["MV", "#F97316"],
  omp: ["OM", "#EC4899"],
  openclaude: ["OC", "#D97757"],
  openclaw: ["Cl", "#F43F5E"],
  qoder: ["Qo", "#22D3EE"],
  rovo: ["Rv", "#2684FF"],
  trae: ["Tr", "#10B981"],
  zcode: ["ZC", "#06B6D4"],
};

export function ProviderMark({
  provider,
  size = 16,
}: {
  provider: Pick<ProviderSpec, "id" | "name" | "icon">;
  size?: number;
}) {
  if (provider.icon) {
    return (
      <Image
        src={provider.icon}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-[3px] object-contain opacity-90"
        style={{ width: size, height: size }}
      />
    );
  }

  const key = MARK_ALIASES[provider.id] ?? provider.id;
  const drawn = DRAWN[key];
  if (drawn) {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-foreground/85"
      >
        {drawn()}
      </svg>
    );
  }

  const [label, color] = MONOGRAMS[key] ?? [provider.name.slice(0, 2), "#a1a1aa"];
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5"
        fill={color}
        fillOpacity="0.16"
        stroke={color}
        strokeOpacity="0.45"
        strokeWidth="1.25"
      />
      <text
        x="12"
        y="15.3"
        textAnchor="middle"
        fill={color}
        fontSize={label.length > 1 ? "9.2" : "11.5"}
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}

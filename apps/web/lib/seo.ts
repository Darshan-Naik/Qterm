import type { Metadata } from "next";
import { SITE, siteUrl } from "./site";
import { SITE_KEYWORDS } from "./keywords";

export function absUrl(path = "/") {
  const base = siteUrl();
  if (path === "/") return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function pageMeta({
  title,
  description,
  path,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
}): Metadata {
  const url = absUrl(path);
  const branded = `${title} | ${SITE.name}`;
  return {
    title,
    description,
    keywords: [...SITE_KEYWORDS],
    alternates: { canonical: url },
    openGraph: {
      title: branded,
      description,
      url,
      siteName: SITE.name,
      type,
      locale: "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: branded,
      description,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
  };
}

export type JsonLd = Record<string, unknown>;

export function softwareApplicationLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE.name,
    softwareVersion: "2.5.1",
    alternateName: ["Qterm 2.5", "Qterm Agent Harness", "Qterm Native AI Workspace"],
    applicationCategory: "DeveloperApplication",
    applicationSubCategory: "AI Coding Agent Workspace",
    operatingSystem: "macOS 12+",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    description: SITE.seoDescription,
    url: absUrl("/"),
    downloadUrl: SITE.releases,
    softwareRequirements: "macOS on Apple Silicon",
    author: { "@type": "Person", name: SITE.author, url: SITE.website },
    featureList: [
      "Fast, lightweight native Mac app with low memory usage and instant startup",
      "42 supported coding agents including Claude Code, Codex, Antigravity, OpenCode, GitHub Copilot, Gemini CLI, Cursor, Grok, Pi, Kiro, Cline, Goose, and Aider",
      "Dual-mode chat and terminal with mid-turn steering, /btw side chat, and mid-conversation provider handoff",
      "MacBook notch live status and inline reply box with slash commands, skills, MCP servers, and file mentions",
      "Live token usage meters, provider plan windows, and one-click agent CLI installation and updates",
      "Live Orchestrator Mission Control tabs with message sparks, drag-to-relay, and team voice dictation",
      "Standing desktop bots, scheduled cron automation tabs, and background extension runs",
      "Theme-synced syntax-highlighted editor with built-in code diagnostics, right-click git blame, and file history",
      "Inline line-anchored diff review notes and GitHub Pull Request thread queues",
      "Built-in developer browser beside chat with element annotations, sketch markup, Network, and Console panels",
      "Unified extension themes, customizable global shortcuts, Quick Entry screenshots, and undocked native macOS windows",
    ],
  };
}

export function websiteLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: absUrl("/"),
    description: SITE.seoDescription,
    inLanguage: "en-US",
  };
}

export function faqPageLd(items: { question: string; answer: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function breadcrumbLd(crumbs: { name: string; path: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absUrl(crumb.path),
    })),
  };
}

export function articleLd({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description,
    url: absUrl(path),
    author: { "@type": "Person", name: SITE.author, url: SITE.website },
    publisher: { "@type": "Organization", name: SITE.name, url: absUrl("/") },
    mainEntityOfPage: absUrl(path),
  };
}

export const SITEMAP_PATHS = ["/", "/contributors", "/agent-terminal"] as const;

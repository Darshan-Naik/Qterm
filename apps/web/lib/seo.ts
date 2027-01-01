import type { Metadata } from "next";
import { SITE, siteUrl } from "./site";
import { SITE_KEYWORDS } from "./keywords";
import { PROVIDER_COUNT } from "./providers";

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
  siteImage = false,
}: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  /** For a page with no opengraph-image file of its own: its openGraph block drops the site's. */
  siteImage?: boolean;
}): Metadata {
  const url = absUrl(path);
  const branded = `${title} | ${SITE.name}`;
  const images = siteImage
    ? [{ url: "/opengraph-image", width: 1200, height: 630, alt: `${SITE.name}: ${SITE.tagline}` }]
    : undefined;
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
      ...(images ? { images } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: branded,
      description,
      ...(images ? { images } : {}),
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
    softwareVersion: SITE.version,
    alternateName: [`${SITE.name} ${SITE.version}`, `${SITE.name} Agent Harness`],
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
      `${PROVIDER_COUNT} coding agents, including Claude Code, Codex, Antigravity, Gemini CLI, Cursor, Grok, OpenCode and GitHub Copilot`,
      "Sessions on your other computers over your own SSH, with their local servers opened at localhost",
      "MCP servers added and signed in to once for every agent that takes them",
      "Several Claude Code or Codex accounts side by side, picked per session",
      "Chat and terminal views, with steering, queued messages, side questions and hand off",
      "Git worktrees per task, with cleanup by hand or by rule",
      "Diff review with line notes, diagnostics, blame and GitHub pull requests",
      "Built-in browser with element annotations, sketches, Network and Console logs",
      "Teams of agents, standing bots and scheduled runs",
      "MacBook notch replies, Quick Entry and global shortcuts",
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

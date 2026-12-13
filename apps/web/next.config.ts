import type { NextConfig } from "next";
import { LEGACY_AGENT_SLUGS } from "./lib/agent-pages";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/ai-terminal", destination: "/agent-terminal", permanent: true },
      { source: "/agentic-terminal", destination: "/agent-terminal", permanent: true },
      ...LEGACY_AGENT_SLUGS.map((slug) => ({
        source: `/agents/${slug}`,
        destination: "/agent-terminal",
        permanent: true,
      })),
    ];
  },
};

export default nextConfig;

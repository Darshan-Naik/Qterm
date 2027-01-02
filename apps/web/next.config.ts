import type { NextConfig } from "next";
import { LEGACY_AGENT_SLUGS } from "./lib/agent-pages";
import { INSTALL_SCRIPT, INSTALL_SCRIPT_WINDOWS } from "./lib/site";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      // Not permanent: a browser would keep it, and where the script is can change.
      { source: "/install", destination: INSTALL_SCRIPT, permanent: false },
      { source: "/install.ps1", destination: INSTALL_SCRIPT_WINDOWS, permanent: false },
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

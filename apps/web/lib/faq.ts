import { CHAT_PROVIDER_COUNT, PROVIDER_COUNT, TERMINAL_PROVIDER_COUNT } from "./providers";

export type FaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQ: FaqItem[] = [
  {
    question: "What is Qterm 2.9?",
    answer:
      "Qterm 2.9 is a fast native AI coding workspace for Mac. It brings 42 coding agents, projects, git worktrees, dual-mode chat and terminals, MacBook notch replies, standing bots, multi-agent orchestrators, code diagnostics, diff review, pull requests, a built-in browser, and extensions into one calm window.",
  },
  {
    question: "Which coding agents work with Qterm?",
    answer: `Qterm supports ${PROVIDER_COUNT} coding agents on Mac: ${CHAT_PROVIDER_COUNT} in dual-mode chat and terminal (including Claude Code, Codex, Antigravity, Gemini CLI, Cursor, Grok, OpenCode, GitHub Copilot, Pi, Kiro, Kimi, Droid, Goose, Cline, Qwen Code, Devin, Kilocode, Auggie, Hermes, and DeepSeek Harness) plus ${TERMINAL_PROVIDER_COUNT} terminal-native CLIs such as Aider, Amp, Muse Code, Charm Crush, Continue, Mistral Vibe, and Rovo Dev.`,
  },
  {
    question: "How does the MacBook notch companion work?",
    answer:
      "Qterm shows live agent status and notifications right around the MacBook notch. Expand it from any space or app to reply inline with slash commands, skills, MCP servers, and file mentions without switching windows.",
  },
  {
    question: "Why does Qterm feel faster and lighter than other AI workspaces?",
    answer:
      "Qterm is designed as a lightweight native Mac app from the ground up. Memory stays low, launches are immediate, repository file and symbol search stays instant, and heavy terminal output or large diffs scroll smoothly without lag.",
  },
  {
    question: "How do bots, orchestrators, and schedules work?",
    answer:
      "Open multi-agent orchestrator teams and schedules as workspace tabs alongside sessions and files. Watch live message sparks on the Mission Control canvas, drag to relay tasks, dictate to teammates, or keep standing bots with memory and floating desktop bubbles. Ask a session or a bot to tidy the app itself: projects, sessions, teams, and settings.",
  },
  {
    question: "Can I review code, diffs, and GitHub pull requests inside Qterm?",
    answer:
      "Yes. Open files with theme-synced syntax highlighting and built-in code diagnostics, right-click for inline git blame and file history, attach line-anchored notes inside diffs and changes review, and queue GitHub PR review threads straight into any agent session.",
  },
  {
    question: "Is Qterm free and open source for Mac?",
    answer:
      "Yes. Qterm is free and open source for macOS on Apple Silicon. Install it with one Terminal command or download the latest DMG, open a folder, install or connect your agent CLIs, and start a session in seconds.",
  },
];

export const AGENT_TERMINAL_FAQ: FaqItem[] = [
  {
    question: "What does agent harness mean?",
    answer:
      "An agent harness wraps coding agents with the workspace around them: projects, isolated worktrees, chat and terminal dual-mode, steering and side chat, live usage meters, diff review, built-in browser, MCP servers, and calm chrome. Qterm is that native workspace on Mac.",
  },
  {
    question: "How is Qterm 2.9 different from a plain terminal?",
    answer: `A plain terminal runs shells. Qterm keeps the shell first-class while connecting ${PROVIDER_COUNT} coding agents with chat steering, /btw side chat, inline live shell cards, charts and Mermaid diagrams, MacBook notch replies, orchestrators and bots, code diagnostics, diff review, pull requests, and a browser beside chat.`,
  },
  {
    question: "Can I run multiple agents in parallel without file conflicts?",
    answer:
      "Yes. Open sessions under any project, create isolated git worktrees right from the New tab, switch providers mid-thread with context handoff, and coordinate parallel workers through bots or a live team canvas.",
  },
  {
    question: "Does Qterm support voice dictation, Quick Entry, and global shortcuts?",
    answer:
      "Yes. Dictate straight into the chat composer or orchestrator team members, invoke Quick Entry from anywhere on macOS to send a prompt and optional screenshot directly to a project, and customize or disable every global shortcut.",
  },
  {
    question: "Can I undock sessions or diffs into multiple Mac windows?",
    answer:
      "Yes. Undock multiple sessions, diffs, changes reviews, or browser tabs into native macOS windows while keeping the main workspace fast, light, and uncluttered.",
  },
];

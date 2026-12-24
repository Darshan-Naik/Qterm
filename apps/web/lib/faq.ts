export type FaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQ: FaqItem[] = [
  {
    question: "What is Qterm 2.0?",
    answer:
      "Qterm 2.0 is a fast native AI coding workspace and agent harness for Mac built with Go and Wails v3. It brings projects, git worktrees, chat and live terminals, standing bots, multi-agent orchestrators, diff review, pull requests, a built-in browser, and extensions into one calm window.",
  },
  {
    question: "Which coding agents work with Qterm?",
    answer:
      "Qterm works with the agent CLIs you already use on your Mac: Claude Code, Codex, Antigravity, Gemini CLI, Cursor, and Grok. You can start any session in chat or terminal and switch models or hand off context between agents mid-conversation.",
  },
  {
    question: "Why is Qterm built on Go and Wails instead of Electron?",
    answer:
      "Shipping a single Go binary with macOS native WebKit keeps memory low and interactions sharp. Terminal PTY streams stay off React state, file indexing uses native FSEvents and in-process .gitignore filtering, and large diffs or scrollback stay smooth.",
  },
  {
    question: "How do bots and multi-agent orchestrators work?",
    answer:
      "Create standing bots with custom souls, memory, and optional floating desktop bubbles, or spin up an orchestrator with a team of specialized roles. The Mission Control canvas shows live message sparks between teammates and lets you drag to relay tasks directly.",
  },
  {
    question: "Can I review code, diffs, and GitHub pull requests inside Qterm?",
    answer:
      "Yes. Open files with theme-synced Shiki highlighting, right-click for inline git blame and file history, attach line-anchored notes inside diffs and changes review, and queue GitHub PR review threads straight into any agent session.",
  },
  {
    question: "Is Qterm free and open source for Mac?",
    answer:
      "Yes. Qterm is free and open source for macOS on Apple Silicon. Download the latest DMG from GitHub Releases, open a folder, and start a session in seconds.",
  },
];

export const AGENT_TERMINAL_FAQ: FaqItem[] = [
  {
    question: "What does agent harness mean?",
    answer:
      "An agent harness wraps coding agents with the workspace around them: projects, isolated worktrees, chat and terminal dual-mode, diff review, built-in browser, MCP servers, and calm chrome. Qterm is that native host on Mac.",
  },
  {
    question: "How is Qterm 2.0 different from a plain terminal?",
    answer:
      "A plain terminal runs shells. Qterm keeps the shell first-class while adding chat with inline live shell cards, charts and Mermaid diagrams, mid-thread agent switching, orchestrators and bots, code and diff review, pull requests, and a developer browser.",
  },
  {
    question: "Can I run multiple agents in parallel without file conflicts?",
    answer:
      "Yes. Open sessions under any project, create isolated git worktrees with one dialog, and orchestrate parallel workers through bots or a live team canvas.",
  },
  {
    question: "Does Qterm support voice dictation and Quick Entry?",
    answer:
      "Yes. Dictate straight into the chat composer with live audio feedback, or invoke Quick Entry from anywhere on macOS to send a prompt and optional screenshot directly to a project.",
  },
  {
    question: "Does multi-window require a heavy runtime?",
    answer:
      "No. Qterm uses Wails v3 for native multi-window macOS support. Undock multiple sessions, diffs, changes reviews, or browser tabs into their own windows while keeping the main workspace quiet.",
  },
];

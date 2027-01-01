import { CHAT_PROVIDER_COUNT, PROVIDER_COUNT, TERMINAL_PROVIDER_COUNT } from "./providers";
import { SITE } from "./site";

export type FaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQ: FaqItem[] = [
  {
    question: `What is Qterm ${SITE.version}?`,
    answer: `Qterm is a free, open source Mac app for working with coding agents. It runs ${PROVIDER_COUNT} of them, on your Mac or on your other computers, with projects, git worktrees, chat and terminal views, code review, a built-in browser, teams, bots and schedules.`,
  },
  {
    question: "Which coding agents work with Qterm?",
    answer: `${PROVIDER_COUNT} in all. ${CHAT_PROVIDER_COUNT} have a chat view as well as a terminal, including Claude Code, Codex, Antigravity, Gemini CLI, Cursor, Grok, OpenCode, GitHub Copilot, Pi and Kiro. The other ${TERMINAL_PROVIDER_COUNT} run in a terminal, including Aider, Amp, Charm Crush and Mistral Vibe.`,
  },
  {
    question: "Can agents run on another computer?",
    answer:
      "Yes. Add a Linux box or another Mac (64-bit Intel or ARM) under Settings, Machines. Qterm connects with your own SSH. If that computer has Qterm, you see what is open there. If not, a small program is put in its home folder, and its sessions keep going while your Mac sleeps or the connection is down.",
  },
  {
    question: "Do I have to set up MCP servers for each agent?",
    answer:
      "No. Add a server once under Settings, MCP servers, and sign in once. Every chat agent that takes MCP servers gets it, and so do Claude Code and Codex in the terminal. Keys and sign-ins stay on your Mac in files only your user account can read, not in each agent's settings. Servers your agents already have can be moved in.",
  },
  {
    question: "Can I use two accounts of the same agent?",
    answer:
      "Yes, for Claude Code and Codex. Add the accounts in Settings and pick one for each session. They share your setup and conversations. Qterm never moves a session to another account on its own.",
  },
  {
    question: "Do agents ask before they act?",
    answer:
      "Not by default. New chats start with full access, so the agent edits files and runs commands without asking. Pick another mode in the chat box, and your next chats with that agent start that way.",
  },
  {
    question: "Do I pay for tokens through Qterm?",
    answer:
      "No. Each agent uses its own sign-in or API key, and bills you the way it already does. Qterm adds no markup and has no account to make.",
  },
  {
    question: "How do I install it?",
    answer:
      "Qterm runs on Apple Silicon Macs with macOS 12 or later. Paste the install command into Terminal, or download the DMG. The build isn't signed by Apple, so macOS blocks a copy that came through a browser until you allow it.",
  },
];

export const AGENT_TERMINAL_FAQ: FaqItem[] = [
  {
    question: "What does agent harness mean?",
    answer:
      "An agent harness is everything around a coding agent: the projects and worktrees it works in, the terminal or chat you talk to it through, the review of what it changed, the tools it can reach, and the limits it runs under. Qterm is that, as a Mac app.",
  },
  {
    question: `How is Qterm ${SITE.version} different from a plain terminal?`,
    answer: `A plain terminal runs shells. Qterm keeps the shell and adds what agents need: ${PROVIDER_COUNT} agents ready to install, a chat view for ${CHAT_PROVIDER_COUNT} of them, alerts when one needs you, diff and pull request review, a browser beside the chat, shared MCP servers, and sessions on your other computers.`,
  },
  {
    question: "Can I run several agents at once without file conflicts?",
    answer:
      "Yes. Give each task a git worktree of its own from the New tab, so each agent works on its own branch in its own folder. When the work is merged, Settings, Worktrees shows which ones can go.",
  },
  {
    question: "Does Qterm support voice dictation, Quick Entry and global shortcuts?",
    answer:
      "Yes. Dictate into the chat box, send a prompt with an optional screenshot from any app with Quick Entry, and change or switch off the global shortcuts.",
  },
  {
    question: "Can I use Qterm outside its own window?",
    answer:
      "You can pull sessions, diffs and browser tabs into Mac windows of their own, open the same Qterm in a browser on the same Mac, or reach this Mac from Qterm on another computer of yours over SSH.",
  },
];

export type FaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQ: FaqItem[] = [
  {
    question: "What is an agent harness?",
    answer:
      "An agent harness is a workspace that hosts coding agents with projects, sessions, chat, and a real terminal. Qterm is a fast native harness for Mac: steer agents, review diffs, and keep tools calm in one window.",
  },
  {
    question: "Is Qterm only a terminal?",
    answer:
      "No. The shell stays first-class, but Qterm is built as a harness: projects and sessions, chat plus terminal, bots and teams, git and files, browser, and extensions.",
  },
  {
    question: "Why does Qterm feel fast?",
    answer:
      "The hot paths stay light. Typing, PTY output, and resize work stay off unnecessary UI work, so the window stays responsive while agents run.",
  },
  {
    question: "How do chat and terminal work together?",
    answer:
      "You can steer in chat and still keep a live shell in the same session. Dual-mode keeps context together instead of splitting your attention across apps.",
  },
  {
    question: "What about bots, git, and browser?",
    answer:
      "Bots and teams live in the left hierarchy. Git and files open in the right tools panel. Browser sits in the top bar so it never becomes a second left rail.",
  },
  {
    question: "Does Qterm work on Mac?",
    answer:
      "Qterm is designed for Mac on Apple Silicon. Download the latest DMG, open a project, and start a session.",
  },
];

export const AGENT_TERMINAL_FAQ: FaqItem[] = [
  {
    question: "What does agent harness mean?",
    answer:
      "A harness wraps agents with the workspace around them: projects, sessions, chat, terminal, review, and tools. Qterm is that host on Mac.",
  },
  {
    question: "How is this different from a plain terminal?",
    answer:
      "A plain terminal runs shells. Qterm also manages sessions, chat dual-mode, bots and teams, git and files, browser, extensions, and optional multi-window.",
  },
  {
    question: "Can I run multiple agents at once?",
    answer:
      "Yes. Open sessions under a project, use worktrees when you need isolation, and group bots into teams when you want parallel workers.",
  },
  {
    question: "Does multi-window require a heavy runtime?",
    answer:
      "No. Qterm uses Wails v3 for a native multi-window Mac app. Undock review or prompts when it helps, and keep the main workspace quiet.",
  },
  {
    question: "Where do tools live?",
    answer:
      "One right tools panel toggled from the top bar holds files, git, extensions, and session details. The left rail stays projects and sessions only.",
  },
];

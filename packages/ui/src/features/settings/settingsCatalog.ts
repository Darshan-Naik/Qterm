import type { SettingsPage } from "@/store/ui";

/**
 * The one definition of every setting there is: its row is drawn from here (the
 * `setting` prop of SettingRow and SettingSwitchRow) and the search finds the
 * same entries, so what is on the page and what can be found can't drift apart.
 * settingsCatalog.test.ts fails for a row that skips this list, or an entry
 * nothing draws. Pure data.
 */
export type SettingSpec = {
  page: SettingsPage;
  label: string;
  /** Under the label; a row may show a livelier one. The search reads this. */
  description?: string;
  /** Everyday words someone might type instead. */
  terms?: readonly string[];
  /** Only there on a Mac that has it. */
  needs?: SettingNeed;
};

/** What isn't on every Mac. A row without its feature is neither drawn nor found. */
export type SettingNeed = "notch" | "openAtLogin" | "notifications" | "dictation" | "passwords" | "releaseChannel";

/** Marks a row (`data-settings-row`) for the search to go to. */
export function settingRowId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const SETTINGS = {
  // General
  confirmQuit: {
    page: "general",
    label: "Ask before quitting while agents work",
    description: "Quitting stops agents that are mid-turn.",
    terms: ["confirm", "close", "exit"],
  },
  resumeAfterLimit: {
    page: "general",
    label: "Continue after usage limits",
    description: "Chats a limit stopped carry on when it resets.",
    terms: ["rate", "resume", "quota"],
  },
  notifyAgent: {
    page: "general",
    label: "Agent alerts",
    description: "When an agent finishes or needs you in the background.",
    terms: ["notifications", "notify", "banner", "badge", "dock", "sound"],
  },
  menuBarIcon: {
    page: "general",
    label: "Show agent activity in the menu bar",
    description: "Sessions and bots that need you, one click away.",
    terms: ["tray", "status bar", "icon"],
  },
  notch: {
    page: "general",
    label: "Notch",
    description: "Agent alerts and status in the MacBook notch.",
    terms: ["alerts", "island"],
    needs: "notch",
  },
  openAtLogin: {
    page: "general",
    label: "Launch at login",
    description: "Starts quietly when you sign in.",
    terms: ["startup", "boot", "dock"],
    needs: "openAtLogin",
  },
  botBubbles: {
    page: "general",
    label: "Show bot bubbles",
    description: "Bots float over other apps while Qterm is in the background.",
    terms: ["overlay", "float", "face"],
  },
  autoSave: {
    page: "general",
    label: "Auto save",
    description: "Saves edits a moment after you stop typing.",
    terms: ["editor", "editing", "files"],
  },
  keepAwake: {
    page: "general",
    label: "Keep awake",
    description: "Always, or only while an agent works.",
    terms: ["sleep", "caffeinate", "insomnia", "power"],
  },

  // Appearance
  theme: {
    page: "appearance",
    label: "Theme",
    description: "Every theme, applied as you pick it.",
    terms: ["dark", "light", "system", "colors", "colours", "contrast"],
  },
  fileIcons: {
    page: "appearance",
    label: "File icons",
    description: "The icons of files and folders.",
    terms: ["theme", "folder"],
  },
  motion: {
    page: "appearance",
    label: "Motion",
    description: "How much the interface animates.",
    terms: ["animation", "reduced", "speed"],
  },
  activity: {
    page: "appearance",
    label: "Activity",
    description: "Orbs or simple loaders for agents at work.",
    terms: ["orb", "loader", "spinner", "status", "working", "loading"],
  },
  composerGlow: {
    page: "appearance",
    label: "Chat box glow",
    description: "Lights the chat box while an agent works.",
    terms: ["composer", "input", "highlight"],
  },
  liveUsage: {
    page: "appearance",
    label: "Live usage",
    description: "Shows in the title bar how close each agent is to its limits.",
    terms: ["quota", "tokens", "limits"],
  },
  sidebarGroupBy: {
    page: "appearance",
    label: "Group sessions by",
    description: "Project, status or recent.",
    terms: ["sidebar", "sort", "order"],
  },
  sidebarLayout: {
    page: "appearance",
    label: "Sidebar layout",
    description: "All projects in one list, or one project at a time.",
    terms: ["projects", "tree", "rail"],
  },
  uiZoom: {
    page: "appearance",
    label: "Window zoom",
    description: "Scales the whole window.",
    terms: ["scale", "bigger", "smaller", "size"],
  },

  // Permissions
  computerUse: {
    page: "permissions",
    label: "Let agents use other apps on this Mac",
    description: "Agents can open apps and click, type and scroll in them.",
    terms: ["computer use", "control"],
  },
  accessibility: {
    page: "permissions",
    label: "Accessibility",
    description: "Required. Lets the agent read and operate other apps' windows.",
    terms: ["computer use"],
  },
  screenRecording: {
    page: "permissions",
    label: "Screen Recording",
    description: "Optional. Lets the agent see windows, and Quick Entry attach a screenshot.",
    terms: ["screenshot", "capture"],
  },
  notifications: {
    page: "permissions",
    label: "Notifications",
    description: "Banners when an agent finishes or needs you.",
    terms: ["alerts"],
    needs: "notifications",
  },
  microphone: {
    page: "permissions",
    label: "Microphone",
    description: "For dictation, agents' voice input, and pages you allow in the browser.",
    terms: ["voice", "audio"],
  },
  camera: {
    page: "permissions",
    label: "Camera",
    description: "For pages you allow in the browser.",
    terms: ["video"],
  },
  speechRecognition: {
    page: "permissions",
    label: "Speech Recognition",
    description: "Turns what you say into text.",
    terms: ["dictation", "voice", "typing"],
    needs: "dictation",
  },
  keepAwakeLid: {
    page: "permissions",
    label: "Stay awake with the lid closed",
    description: "Asks for your admin password once.",
    terms: ["sleep", "clamshell", "power"],
  },

  // Shortcuts from any app
  showWindow: {
    page: "shortcuts",
    label: "Show Qterm",
    description: "Shows or hides the window.",
    terms: ["hide", "visor", "global", "hotkey"],
  },
  quickEntry: {
    page: "shortcuts",
    label: "Quick Entry",
    description: "A prompt box over any app.",
    terms: ["launcher", "spotlight", "global", "hotkey"],
  },
  botsShortcut: {
    page: "shortcuts",
    label: "Bots",
    description: "A list of your bots over any app.",
    terms: ["overlay", "chat", "global", "hotkey"],
  },

  // Browser
  openLinksInApp: {
    page: "browser",
    label: "Open links in the built-in browser",
    description: "Shift-click a link to open it the other way.",
    terms: ["external", "urls", "web"],
  },
  useInBrowser: {
    page: "machines",
    label: "Use in a browser",
    description: "Opens this same Qterm in your browser, on this Mac only.",
    terms: ["web", "chrome", "safari", "page"],
  },
  useOnPhone: {
    page: "machines",
    label: "Use on your phone",
    description: "Open this Qterm from your phone, or any device of yours, over your own Tailscale network.",
    terms: ["mobile", "iphone", "android", "tablet", "tailscale", "remote", "anywhere", "qr"],
  },
  openToMachines: {
    page: "machines",
    label: "Use this Mac from your other computers",
    description: "Add it in Qterm there to see and run the sessions here. Needs Remote Login in System Settings, under Sharing.",
    terms: ["remote", "ssh", "share", "laptop", "connect"],
  },
  importBrowser: {
    page: "browser",
    label: "Import from another browser",
    description: "Sign-ins, passwords and history.",
    terms: ["chrome", "arc", "brave", "edge", "cookies"],
  },
  offerToSavePasswords: {
    page: "browser",
    label: "Offer to save passwords",
    description: "Asks after you sign in to a site.",
    terms: ["keychain", "sign in", "login"],
    needs: "passwords",
  },
  browserExtensions: {
    page: "browser",
    label: "Browser extensions",
    description: "From the Chrome Web Store, Chrome, or a folder.",
    terms: ["chrome", "unpacked", "addons"],
  },

  // Terminal
  codeFontSize: {
    page: "terminal",
    label: "Code font size",
    description: "Terminals, the file viewer and diffs.",
    terms: ["font", "text", "editor", "file", "bigger", "smaller"],
  },
  shell: {
    page: "terminal",
    label: "Default shell",
    description: "Empty uses the system's.",
    terms: ["zsh", "bash", "fish"],
  },
  notifyCommand: {
    page: "terminal",
    label: "Command finished",
    description: "Tells you when a long command ends in the background.",
    terms: ["notifications", "notify", "alert", "banner"],
  },
  notifyCommandMinSec: {
    page: "terminal",
    label: "Long command",
    description: "How many seconds count as long.",
    terms: ["notifications", "runtime", "threshold", "minimum"],
  },

  // Worktrees
  removeMergedWorktrees: {
    page: "worktrees",
    label: "Remove merged worktrees",
    description: "Once all their work is in the default branch, squashed or rebased included.",
    terms: ["git", "cleanup", "automatic", "delete", "branch"],
  },
  removeUnchangedWorktrees: {
    page: "worktrees",
    label: "Remove unchanged worktrees",
    description: "Those nothing was ever committed in.",
    terms: ["git", "cleanup", "automatic", "delete", "empty"],
  },
  removeUnusedWorktrees: {
    page: "worktrees",
    label: "Remove unused worktrees",
    description: "Those not used for a while, with everything in them pushed.",
    terms: ["git", "cleanup", "automatic", "delete", "inactive", "old", "days"],
  },

  // Providers
  defaultSessionView: {
    page: "agent",
    label: "New sessions open as",
    description: "Agents without a chat view open in the terminal.",
    terms: ["default", "view", "chat", "terminal"],
  },
  commitMessages: {
    page: "agent",
    label: "Commit messages",
    description: "The agent and model that write them.",
    terms: ["git", "model", "generate", "sonnet", "haiku"],
  },
  cliReleaseChannel: {
    page: "agent",
    label: "CLI release channel",
    description: "Stable trails the newest release by a few days.",
    terms: ["latest", "beta"],
    needs: "releaseChannel",
  },

  // Updates
  releaseChannel: {
    page: "updates",
    label: "Release channel",
    description: "Pre-release includes preview builds.",
    terms: ["stable", "beta", "preview"],
  },
  installWhenIdle: {
    page: "updates",
    label: "Install app updates when idle",
    description: "Restarts after 30 idle minutes with nothing running.",
    terms: ["auto", "restart"],
  },
  checkProviders: {
    page: "updates",
    label: "Check for provider updates",
    description: "Looks for newer agent CLIs every few hours.",
    terms: ["agent"],
  },
  autoUpdateProviders: {
    page: "updates",
    label: "Update providers in the background",
    description: "While no agent works, a day after a release.",
    terms: ["auto", "agent", "cli"],
  },
  refreshMarketplaces: {
    page: "updates",
    label: "Refresh marketplaces automatically",
    description: "Keeps each agent's plugin catalogs current.",
    terms: ["auto", "plugins"],
  },
  updatePlugins: {
    page: "updates",
    label: "Update plugins automatically",
    description: "New sessions get the update; running ones keep theirs.",
    terms: ["auto"],
  },
} as const satisfies Record<string, SettingSpec>;

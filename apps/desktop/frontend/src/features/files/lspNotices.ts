import { useSyncExternalStore } from "react";

// What to say, once per checkout and language, when a language server can't run.
// It stays until the user puts it away or the server is up.

export type LspNoticeKind = "not-installed" | "failed";

type Failure = { kind: LspNoticeKind; message: string; action: string };

export type LspNotice = Failure & { checkout: string; languageId: string; detail: string };

/** Servers are per family: a .tsx and a .js file share one TypeScript server. */
export const lspFamily = (languageId: string): string =>
  languageId.startsWith("typescript") || languageId.startsWith("javascript") ? "typescript" : languageId;

const LABELS: Record<string, string> = { typescript: "TypeScript", go: "Go", java: "Java" };

export function lspLabel(languageId: string): string {
  const family = lspFamily(languageId);
  return LABELS[family] ?? family.charAt(0).toUpperCase() + family.slice(1);
}

const TO_INSTALL: Record<string, string> = {
  typescript: "Install Node.js and npm to enable code navigation.",
  go: "Install Go to enable code navigation.",
  java: "Install a JDK to enable code navigation.",
};

/** A server's raw status in plain words, with what to do about it. */
export function describeLspFailure(languageId: string, state: string, detail: string): Failure {
  const label = lspLabel(languageId);
  if (state === "unavailable") {
    return {
      kind: "not-installed",
      message: `${label} language server not installed`,
      action: TO_INSTALL[lspFamily(languageId)] ?? `Install the ${label} toolchain to enable code navigation.`,
    };
  }
  // What a project without its packages installed says, most often by far.
  if (/could not find a valid typescript installation/i.test(detail)) {
    return {
      kind: "not-installed",
      message: "TypeScript isn’t installed in this project",
      action: "Install its packages to enable code navigation.",
    };
  }
  // A file of the server's own isn't something to install.
  const missing = /cannot find (?:module|package) ['"]([^'"./][^'"]*)['"]/i.exec(detail)?.[1];
  if (missing) {
    return {
      kind: "not-installed",
      message: `${label} language server needs “${missing}”`,
      action: "Install it in this project to enable code navigation.",
    };
  }
  const jdk = /needs java (\d+)/i.exec(detail)?.[1];
  if (jdk) {
    return {
      kind: "not-installed",
      message: `Java language server needs Java ${jdk} or newer`,
      action: "Install a newer JDK to enable code navigation.",
    };
  }
  if (/install failed/i.test(detail)) {
    return {
      kind: "failed",
      message: `${label} language server couldn’t be installed`,
      action: "Check your network or package registry settings.",
    };
  }
  if (/\bexited\b/i.test(detail)) {
    return { kind: "failed", message: `${label} language server stopped`, action: "Reopen the file to try again." };
  }
  return {
    kind: "failed",
    message: `${label} language server failed to start`,
    action: detail ? "Open Details to see the error." : "Reopen the file to try again.",
  };
}

const notices = new Map<string, LspNotice>();
// Put away by the user: not shown again until the server has been up since.
const silenced = new Set<string>();
const listeners = new Set<() => void>();

const keyOf = (checkout: string, languageId: string) => `${checkout}\0${lspFamily(languageId)}`;

function emit() {
  for (const fn of listeners) fn();
}

export function recordLspStatus(checkout: string, languageId: string, state: string, detail = "") {
  const key = keyOf(checkout, languageId);
  if (state === "ready") {
    silenced.delete(key);
    if (notices.delete(key)) emit();
    return;
  }
  if ((state !== "unavailable" && state !== "error") || silenced.has(key)) return;
  if (notices.get(key)?.detail === detail.trim()) return;
  notices.set(key, { checkout, languageId, detail: detail.trim(), ...describeLspFailure(languageId, state, detail) });
  emit();
}

export function dismissLspNotice({ checkout, languageId }: Pick<LspNotice, "checkout" | "languageId">) {
  const key = keyOf(checkout, languageId);
  silenced.add(key);
  if (notices.delete(key)) emit();
}

export const lspNotice = (checkout: string, languageId: string): LspNotice | null =>
  notices.get(keyOf(checkout, languageId)) ?? null;

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const useLspNotice = (checkout: string | null, languageId: string): LspNotice | null =>
  useSyncExternalStore(subscribe, () => (checkout ? lspNotice(checkout, languageId) : null));

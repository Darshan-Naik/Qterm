import type { OddText } from "@/features/chat/types";

/** A run of a request's text; with `odd`, one that has to be pointed out. */
export type TextRun = { text: string; odd?: OddText };

const escape = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

/** Splits a request's text at what Go found odd in it (internal/chat/approval_text.go). */
export function oddSplitter(odd: readonly OddText[] = []): (text: string) => TextRun[] {
  if (odd.length === 0) return (text) => (text ? [{ text }] : []);
  const known = new Map(odd.map((o) => [o.text, o]));
  // The longest first, so a word goes before a character inside it.
  const texts = [...known.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${texts.map(escape).join("|")})`, "u");
  return (text) =>
    text
      .split(re)
      .filter(Boolean)
      .map((run) => {
        const found = known.get(run);
        return found ? { text: run, odd: found } : { text: run };
      });
}

export const hasHidden = (odd: readonly OddText[] = []): boolean => odd.some((o) => !!o.label);

export const lookalikes = (odd: readonly OddText[] = []): string[] =>
  odd.filter((o) => !o.label).map((o) => o.text);

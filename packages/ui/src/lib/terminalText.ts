/** A chunk of a terminal's output, as the engine sends it, without what only a terminal draws. */
export function terminalText(data: string): string {
  try {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    return plainText(new TextDecoder().decode(bytes));
  } catch {
    return "";
  }
}

export function plainText(text: string): string {
  return text
    // Titles and links a terminal is told of: what a link shows stays.
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

/** The page a command-line sign-in asks to have opened: the last https address it printed in full. */
export function signInLink(output: string): string {
  const found = [...output.matchAll(/https:\/\/[^\s"'<>\]]+(?=\s)/g)].map((m) => m[0].replace(/[.,)]+$/, ""));
  return found.at(-1) ?? "";
}

/** The one-time code to type on that page, where there is one (ABCD-12345). */
export function deviceCode(output: string): string {
  return [...output.matchAll(/(?:^|\s)([A-Z0-9]{4,5}-[A-Z0-9]{4,6})(?=\s)/g)].at(-1)?.[1] ?? "";
}

/** Whether it waits for a code the page gives. */
export const wantsCode = (output: string): boolean => /paste[^\n]*code|code[^\n]*here/i.test(output);

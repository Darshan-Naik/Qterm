/**
 * Reads the part of TOML that settings files use: tables, strings, numbers,
 * booleans, arrays and inline tables. What it can't read it throws on, with the
 * line; the one who asks turns that into words.
 */
export type TomlTable = { [key: string]: unknown };

const BARE = /[A-Za-z0-9_-]/;
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\" };

const table = (): TomlTable => Object.create(null) as TomlTable;
const isTable = (v: unknown): v is TomlTable => typeof v === "object" && v !== null && !Array.isArray(v);

export function readToml(text: string): TomlTable {
  let at = 0;
  const fail = (what: string): never => {
    throw new Error(`${what} on line ${text.slice(0, at).split("\n").length}`);
  };
  const skipSpaces = () => {
    while (text[at] === " " || text[at] === "\t" || text[at] === "\r") at++;
  };
  /** Spaces, line ends and comments. */
  const skipAll = () => {
    for (;;) {
      skipSpaces();
      if (text[at] === "#") while (at < text.length && text[at] !== "\n") at++;
      else if (text[at] === "\n") at++;
      else return;
    }
  };

  const readString = (): string => {
    const quote = text[at];
    const long = text.startsWith(quote.repeat(3), at);
    const end = long ? quote.repeat(3) : quote;
    at += end.length;
    if (long && text[at] === "\n") at++;
    let out = "";
    while (at < text.length && !text.startsWith(end, at)) {
      const ch = text[at];
      if (ch === "\n" && !long) break;
      if (ch === "\\" && quote === '"') {
        const code = text[at + 1];
        const hex = code === "u" ? 4 : code === "U" ? 8 : 0;
        if (hex) {
          const point = Number.parseInt(text.slice(at + 2, at + 2 + hex), 16);
          if (!(point <= 0x10ffff)) fail("There is a broken character");
          out += String.fromCodePoint(point);
        } else out += ESCAPES[code] ?? code ?? "";
        at += 2 + hex;
      } else {
        out += ch;
        at++;
      }
    }
    if (!text.startsWith(end, at)) fail("A quote is never closed");
    at += end.length;
    return out;
  };

  const readKey = (): string[] => {
    const path: string[] = [];
    for (;;) {
      skipSpaces();
      if (text[at] === '"' || text[at] === "'") path.push(readString());
      else {
        const from = at;
        while (at < text.length && BARE.test(text[at])) at++;
        if (at === from) fail("A name is missing");
        path.push(text.slice(from, at));
      }
      skipSpaces();
      if (text[at] !== ".") return path;
      at++;
    }
  };

  const into = (root: TomlTable, path: readonly string[]): TomlTable => {
    let here = root;
    for (const key of path) {
      const next = (here[key] ??= table());
      const last = Array.isArray(next) ? (next.at(-1) as unknown) : next;
      if (!isTable(last)) return fail(`“${key}” is there twice`);
      here = last;
    }
    return here;
  };
  const readPair = (root: TomlTable) => {
    const path = readKey();
    if (text[at] !== "=") fail("An = is missing");
    at++;
    skipSpaces();
    into(root, path.slice(0, -1))[path[path.length - 1]] = readValue();
  };

  const readValue = (): unknown => {
    const ch = text[at];
    if (ch === '"' || ch === "'") return readString();
    if (ch === "[") {
      at++;
      const list: unknown[] = [];
      for (;;) {
        skipAll();
        if (text[at] === "]") break;
        if (at >= text.length) fail("A [ is never closed");
        list.push(readValue());
        skipAll();
        if (text[at] === ",") at++;
        else if (text[at] !== "]") fail("A comma is missing");
      }
      at++;
      return list;
    }
    if (ch === "{") {
      at++;
      const inner = table();
      for (;;) {
        skipAll();
        if (text[at] === "}") break;
        if (at >= text.length) fail("A { is never closed");
        readPair(inner);
        skipAll();
        if (text[at] === ",") at++;
        else if (text[at] !== "}") fail("A comma is missing");
      }
      at++;
      return inner;
    }
    const word = /^[^\s,\]}#]+/.exec(text.slice(at))?.[0] ?? "";
    if (!word) fail("A value is missing");
    at += word.length;
    if (word === "true" || word === "false") return word === "true";
    const number = Number(word.replaceAll("_", ""));
    // A date is the one thing left that is fine without quotes, and no server has one.
    if (Number.isNaN(number)) {
      if (!/^\d{4}-/.test(word)) fail("A value needs quotes");
      return word;
    }
    return number;
  };

  const root = table();
  let here = root;
  for (;;) {
    skipAll();
    if (at >= text.length) return root;
    if (text[at] === "[") {
      const list = text[at + 1] === "[";
      at += list ? 2 : 1;
      const path = readKey();
      if (!text.startsWith(list ? "]]" : "]", at)) fail("A ] is missing");
      at += list ? 2 : 1;
      if (list) {
        const parent = into(root, path.slice(0, -1));
        const key = path[path.length - 1];
        const rows = (parent[key] ??= []);
        if (!Array.isArray(rows)) return fail(`“${key}” is there twice`);
        here = table();
        rows.push(here);
      } else here = into(root, path);
    } else readPair(here);
    skipSpaces();
    if (at < text.length && text[at] !== "\n" && text[at] !== "#") fail("There is something extra");
  }
}

import { Schema, type Node as DocNode } from "prosemirror-model";
import { Selection, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import type { ParseTokens, PromptToken } from "./tokens.ts";

// The document behind a prompt box: lines of plain text with tags in them.
// Everyone outside the box deals in one string, where a tag is the text it
// stands for; this is the translation between the two, and between a place in
// that string and a place in the document.

export const promptSchema = new Schema({
  nodes: {
    doc: { content: "line+" },
    line: { content: "inline*", parseDOM: [{ tag: "p" }], toDOM: () => ["p", 0] },
    text: { group: "inline" },
    token: {
      group: "inline",
      inline: true,
      atom: true,
      selectable: true,
      attrs: { token: {} },
      leafText: (node) => tokenOf(node).raw,
      // Drawn by the box itself (see PromptInput). This is only what a drag or
      // a copy as HTML would leave behind.
      toDOM: (node) => ["span", tokenOf(node).raw],
    },
  },
});

const { line: lineType, token: tokenType } = promptSchema.nodes;

export const tokenOf = (node: DocNode): PromptToken => node.attrs.token as PromptToken;

export const textOf = (doc: DocNode): string => doc.textBetween(0, doc.content.size, "\n");

function lineNodes(text: string, parse: ParseTokens): DocNode[] {
  const nodes: DocNode[] = [];
  let from = 0;
  for (const token of parse(text)) {
    if (token.start < from) continue;
    if (token.start > from) nodes.push(promptSchema.text(text.slice(from, token.start)));
    nodes.push(tokenType.create({ token }));
    from = token.end;
  }
  if (from < text.length) nodes.push(promptSchema.text(text.slice(from)));
  return nodes;
}

export function docOf(text: string, parse: ParseTokens): DocNode {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return promptSchema.nodes.doc.create(null, lines.map((line) => lineType.create(null, lineNodes(line, parse))));
}

/** Where a place in the document is in its text… */
export const offsetAt = (doc: DocNode, pos: number): number => doc.textBetween(0, pos, "\n").length;

/** …and the other way round. In the middle of a tag means after it. */
export function posAt(doc: DocNode, offset: number): number {
  let left = Math.max(0, offset);
  let found: number | null = null;
  doc.forEach((line, lineStart) => {
    if (found !== null) return;
    const length = line.textContent.length;
    if (left > length) {
      // The line break counts for one.
      left -= length + 1;
      return;
    }
    let pos = lineStart + 1;
    line.forEach((child) => {
      if (left <= 0) return;
      const size = child.isText ? (child.text ?? "").length : tokenOf(child).raw.length;
      pos += child.isText ? Math.min(left, size) : child.nodeSize;
      left -= size;
    });
    found = pos;
  });
  return found ?? doc.content.size - 1;
}

export function caretAt(doc: DocNode, from: number, to = from): Selection {
  const $from = doc.resolve(posAt(doc, from));
  return from === to ? Selection.near($from) : TextSelection.between($from, doc.resolve(posAt(doc, to)));
}

// A tag is finished once there is a space after it, or after the punctuation
// that closes it: "@src/math" may yet become "@src/math.ts".
const FINISHED = /^[.,;:!?)\]}"']*\s/;

/**
 * Turns tags that have been typed out into tags. One still being typed is left
 * alone. `all` takes those at the end of the text too, for text put in the box
 * whole. Null when there is nothing to do.
 */
export function collectTokens(state: EditorState, parse: ParseTokens, all = false): Transaction | null {
  const found: { from: number; to: number; token: PromptToken }[] = [];
  state.doc.forEach((line, lineStart) => {
    // Each run of text on its own: what is a tag already isn't read again.
    line.forEach((child, childStart) => {
      if (!child.isText || !child.text) return;
      const base = lineStart + 1 + childStart;
      const before = childStart > 0;
      const after = childStart + child.nodeSize < line.content.size;
      for (const token of parse(child.text)) {
        // Hard against a tag on either side it is part of no word of its own.
        if (token.start === 0 && before) continue;
        const rest = child.text.slice(token.end);
        if (!all && !FINISHED.test(rest) && !(rest === "" && after)) continue;
        found.push({ from: base + token.start, to: base + token.end, token });
      }
    });
  });
  if (found.length === 0) return null;
  const tr = state.tr;
  for (const { from, to, token } of found.reverse()) tr.replaceWith(from, to, tokenType.create({ token }));
  return tr.setMeta("addToHistory", false);
}

// What may stand hard against a tag without being read as part of it, once the
// document is text again: a space, or punctuation that ends there.
const CLEAR_AFTER = /^(?:\s|[.,;:!?)\]}"']+(?:\s|$))/;
const CLEAR_BEFORE = /[\s([{"']$/;

/**
 * Puts a space between a tag and a word typed right up against it: the two
 * would run together in the text, and "@session:…:k3" with "and" after it names
 * another session. Null when there is nothing to do.
 */
export function spaceTokens(state: EditorState): Transaction | null {
  const gaps: number[] = [];
  state.doc.forEach((line, lineStart) => {
    line.forEach((child, childStart, index) => {
      if (child.isText) return;
      const start = lineStart + 1 + childStart;
      const before = index > 0 ? line.child(index - 1) : null;
      const after = index + 1 < line.childCount ? line.child(index + 1) : null;
      if (before && !(before.isText && CLEAR_BEFORE.test(before.text ?? ""))) gaps.push(start);
      if (after?.isText && !CLEAR_AFTER.test(after.text ?? "")) gaps.push(start + child.nodeSize);
    });
  });
  if (gaps.length === 0) return null;
  const tr = state.tr;
  for (const pos of gaps.reverse()) tr.insertText(" ", pos);
  return tr.setMeta("addToHistory", false);
}

/** Puts back as text what counts as a tag no more: another agent hasn't that skill. Null when there is nothing to do. */
export function dropTokens(state: EditorState, parse: ParseTokens): Transaction | null {
  const gone: { pos: number; raw: string }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type === tokenType && parse(tokenOf(node).raw).length === 0) gone.push({ pos, raw: tokenOf(node).raw });
  });
  if (gone.length === 0) return null;
  const tr = state.tr;
  for (const { pos, raw } of gone.reverse()) tr.replaceWith(pos, pos + 1, promptSchema.text(raw));
  return tr.setMeta("addToHistory", false);
}

import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentType,
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Slice, type Node as DocNode } from "prosemirror-model";
import { EditorState, Plugin, Selection, TextSelection, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { isTouch } from "@/lib/narrow";
import { cn } from "@/lib/utils";
import { caretAt, collectTokens, docOf, dropTokens, offsetAt, spaceTokens, textOf, tokenOf } from "./promptDoc";
import type { ParseTokens, PromptToken } from "./tokens";
import { isNewLine } from "./touchEnter";

/** What the prompt menu works with: the parts of a text field's interface it needs. Positions are in `value`. */
export type PromptBoxField = {
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  focus: () => void;
  setSelectionRange: (from: number, to: number) => void;
};

export type PromptInputHandle = PromptBoxField & {
  /** The box on the page, for whatever works with elements (dictation). */
  readonly element: HTMLElement | null;
};

/** What a prompt menu gives its box; spread it on the input. */
export type PromptBoxProps = {
  /** Finds the tags in a line of text. Keep it stable: a new one has the text read again. */
  parse: ParseTokens;
  /** Draws a tag. */
  Chip: ComponentType<{ token: PromptToken }>;
  /** An open menu closes on Escape before what is behind the box does. */
  keepEscape?: boolean;
};

type PromptInputProps = PromptBoxProps & {
  ref?: Ref<PromptInputHandle>;
  value: string;
  /** Called with every edit, and `field` to read the caret from. */
  onChange: (value: string, field: PromptBoxField) => void;
  /** The caret moved without the text changing. */
  onSelect?: (field: PromptBoxField) => void;
  /** Prevent the default to keep a key from the box. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  onPaste?: (event: ClipboardEvent<HTMLElement>) => void;
  onBlur?: () => void;
  onPointerDown?: () => void;
  placeholder?: string;
  ariaLabel: string;
  autoFocus?: boolean;
  disabled?: boolean;
  /** The least it is tall, in lines. */
  rows?: number;
  /** On the box: its size and its type. It grows to its max height, then scrolls. */
  className?: string;
  placeholderClassName?: string;
  /** For whoever looks the box up on the page. */
  dataAttributes?: Record<`data-${string}`, string>;
};

type DrawnToken = { key: string; dom: HTMLElement; token: PromptToken };

const newLine: Command = (state, dispatch) => {
  if (!dispatch) return true;
  const tr = state.tr.deleteSelection();
  dispatch(tr.split(tr.selection.from).scrollIntoView());
  return true;
};

/** Open at both ends, so the first and last lines join the ones they land in. */
const plainSlice = (text: string, parse: ParseTokens) => new Slice(docOf(text, parse).content, 1, 1);

/** Set from outside the box, so nobody outside is told of it. */
const FROM_OUTSIDE = "fromOutside";

/**
 * The key belongs to the word being composed (an accent, an IME). WebKit ends
 * the composition before the key that ended it, which then says so only by its code.
 */
const isComposing = (event: KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

/** Only words are taken from a drag here; files and tree rows are the chat's to attach. */
const isTextDrag = (data: DataTransfer) =>
  data.files.length === 0 && [...data.types].every((type) => type === "text/plain" || type === "text/html");

let tokenKeys = 0;

/**
 * Where a prompt is written: plain text, with what it tags (skills, files,
 * sessions, agents, pull requests, comments on a diff) drawn in place as chips.
 * One backspace takes a chip out whole.
 *
 * Everyone else sees a text field: `value` in, `onChange` out, and through
 * `ref` the parts of a text field's interface the prompt menu works with. Built
 * on ProseMirror, as a contenteditable's own editing can't be trusted around
 * things that aren't text.
 */
export function PromptInput({
  ref,
  value,
  onChange,
  onSelect,
  parse,
  Chip,
  keepEscape,
  onKeyDown,
  onPaste,
  onBlur,
  onPointerDown,
  placeholder,
  ariaLabel,
  autoFocus,
  disabled = false,
  rows = 1,
  className,
  placeholderClassName,
  dataAttributes,
}: PromptInputProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // What the box last said its text was, to tell a value set from outside from
  // its own edits coming back round.
  const textRef = useRef(value);
  const [drawn, setDrawn] = useState<DrawnToken[]>([]);
  // The latest props, for the editor's callbacks, which are made once.
  const props = useRef({ onChange, onSelect, parse, disabled });
  props.current = { onChange, onSelect, parse, disabled };

  const [field] = useState<PromptInputHandle>(() => {
    const caret = (side: "from" | "to") => {
      const state = viewRef.current?.state;
      return state ? offsetAt(state.doc, state.selection[side]) : textRef.current.length;
    };
    return {
      get value() {
        return textRef.current;
      },
      get selectionStart() {
        return caret("from");
      },
      get selectionEnd() {
        return caret("to");
      },
      get element() {
        return viewRef.current?.dom ?? null;
      },
      focus: () => viewRef.current?.focus(),
      setSelectionRange: (from, to) => {
        const view = viewRef.current;
        if (view) view.dispatch(view.state.tr.setSelection(caretAt(view.state.doc, from, to)).scrollIntoView());
      },
    };
  });
  useImperativeHandle(ref, () => field, [field]);

  useLayoutEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const parseNow: ParseTokens = (text) => props.current.parse(text);
    const doc = docOf(textRef.current, parseNow);
    const view = new EditorView(mount, {
      state: EditorState.create({
        doc,
        selection: Selection.atEnd(doc),
        plugins: [
          history(),
          keymap({ "Mod-z": undo, "Mod-Shift-z": redo, "Mod-y": redo }),
          keymap({ Enter: newLine, "Shift-Enter": newLine }),
          keymap(baseKeymap),
          new Plugin({
            appendTransaction: (transactions, _before, state) =>
              // Not while a word is still being composed.
              transactions.some((tr) => tr.docChanged) && !viewRef.current?.composing
                ? (collectTokens(state, parseNow) ?? spaceTokens(state))
                : null,
          }),
        ],
      }),
      editable: () => !props.current.disabled,
      attributes: { role: "textbox", "aria-multiline": "true", spellcheck: "true" },
      nodeViews: {
        token: (node: DocNode) => {
          const dom = document.createElement("span");
          // Its label is for clicking, not typing in.
          dom.contentEditable = "false";
          dom.dataset.promptToken = tokenOf(node).kind;
          const key = String(++tokenKeys);
          setDrawn((all) => [...all, { key, dom, token: tokenOf(node) }]);
          return {
            dom,
            destroy: () => setDrawn((all) => all.filter((one) => one.key !== key)),
            stopEvent: (event) => event.type === "mousedown" || event.type === "click",
            ignoreMutation: () => true,
          };
        },
      },
      // The text as it is sent, whatever it was copied from or to.
      clipboardTextSerializer: (slice) => slice.content.textBetween(0, slice.content.size, "\n"),
      handlePaste: (current, event) => {
        const text = event.clipboardData?.getData("text/plain");
        if (text === undefined) return false;
        if (text) current.dispatch(current.state.tr.replaceSelection(plainSlice(text, parseNow)).scrollIntoView());
        return true;
      },
      handleDrop: (current, event, _slice, moved) => {
        const data = event.dataTransfer;
        if (moved || !data) return false;
        // Left to whoever is around the box.
        if (!isTextDrag(data)) return true;
        const text = data.getData("text/plain");
        if (!text) return false;
        const at = current.posAtCoords({ left: event.clientX, top: event.clientY });
        const pos = current.state.doc.resolve(at?.pos ?? current.state.doc.content.size - 1);
        current.dispatch(
          current.state.tr.setSelection(TextSelection.near(pos)).replaceSelection(plainSlice(text, parseNow))
        );
        current.focus();
        return true;
      },
      dispatchTransaction: (tr) => {
        const next = view.state.apply(tr);
        view.updateState(next);
        if (tr.getMeta(FROM_OUTSIDE)) return;
        const text = textOf(next.doc);
        if (text !== textRef.current) {
          textRef.current = text;
          props.current.onChange(text, field);
        } else if (tr.selectionSet) {
          props.current.onSelect?.(field);
        }
      },
    });
    viewRef.current = view;
    for (const [name, attribute] of Object.entries(dataAttributes ?? {})) view.dom.setAttribute(name, attribute);
    if (autoFocus && !isTouch()) view.focus();
    return () => {
      viewRef.current = null;
      view.destroy();
    };
    // Made once; what changes is read through `props`.
  }, []);

  // Set from outside: cleared on send, recalled, restored, picked from the
  // menu. One step to undo, with the caret after it.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || value === textRef.current) return;
    textRef.current = value;
    const doc = docOf(value, props.current.parse);
    const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content);
    view.dispatch(tr.setSelection(Selection.atEnd(tr.doc)).setMeta(FROM_OUTSIDE, true).scrollIntoView());
  }, [value]);

  // What counts as a tag changed (the agent listed its skills): read what is
  // there again.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.composing) return;
    const dropped = dropTokens(view.state, parse);
    if (dropped) view.dispatch(dropped.setMeta(FROM_OUTSIDE, true));
    const found = collectTokens(view.state, parse, !view.hasFocus());
    if (found) view.dispatch(found.setMeta(FROM_OUTSIDE, true));
  }, [parse]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    // Has the view ask `editable` again.
    view.setProps({});
    view.dom.setAttribute("aria-label", ariaLabel);
    view.dom.setAttribute("aria-disabled", String(disabled));
  }, [disabled, ariaLabel]);

  // What a chip opens is drawn elsewhere on the page, but React sends its
  // events up through here all the same.
  const own = <E extends SyntheticEvent>(handle: ((event: E) => void) | undefined) =>
    handle && ((event: E) => event.currentTarget.contains(event.target as Node) && handle(event));

  return (
    <div
      className="relative min-w-0 flex-1"
      data-prompt-input=""
      data-keep-escape={keepEscape ? "" : undefined}
      // Ahead of the editor, which would otherwise have acted on the key before
      // anyone here heard of it.
      onKeyDownCapture={own((event: KeyboardEvent<HTMLElement>) => {
        if (!isComposing(event) && !(isTouch() && isNewLine(event, !!keepEscape))) onKeyDown?.(event);
      })}
      onPasteCapture={own(onPaste)}
      onBlur={own(onBlur && (() => onBlur()))}
      onPointerDown={own(onPointerDown && (() => onPointerDown()))}
      // The editor places its own caret; a box that focuses it on a click
      // would take the focus back from what a chip opened.
      onClick={(event) => event.stopPropagation()}
    >
      {value === "" && placeholder ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden",
            className,
            // After the box's own, whose text colour is for what is typed.
            "text-muted-foreground/70",
            placeholderClassName
          )}
        >
          <span className="block truncate">{placeholder}</span>
        </div>
      ) : null}
      <div
        ref={mountRef}
        className={cn("prompt-input overflow-y-auto", className)}
        style={{ "--prompt-rows": rows } as CSSProperties}
      />
      {drawn.map(({ key, dom, token }) => createPortal(<Chip token={token} />, dom, key))}
    </div>
  );
}

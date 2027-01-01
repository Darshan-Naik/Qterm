import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { DRAG_CLASS } from "./dragResize";
import { isSessionDragActive } from "./sessionDrag";

/**
 * Structural changes in a list (rows arriving, leaving, regrouping, a fold
 * opening) animated with view transitions: the webview snapshots the list
 * before and after the change and glides every named row from its old place
 * to its new one. Element-scoped where the webview has it, so nothing outside
 * the list is captured; otherwise a document transition whose page layer
 * doesn't animate, so only the list's rows move and the rest (terminals
 * included) stays live.
 *
 * Rows opt in with `data-vt-key` (session rows already carry
 * `data-session-row`). Everything in a list needs one: what has none is part of
 * the still page and jumps while the rest glides. Names are given out only for the
 * length of a transition and only to rows on screen, so a long or virtualized
 * list costs nothing at rest and little while one runs. Motion below full,
 * an unsupported webview, a drag or a hidden window apply the change at once.
 */

type ViewTransitionLike = {
  updateCallbackDone: Promise<void>;
  ready: Promise<void>;
  finished: Promise<void>;
};

type ScopedElement = HTMLElement & {
  startViewTransition?: (options: { update: () => void | Promise<void> }) => ViewTransitionLike;
};

type DocumentWithTransitions = Document & {
  startViewTransition?: (update: () => void | Promise<void>) => ViewTransitionLike;
};

export const VT_KEY_ATTR = "data-vt-key";
const ROW_SELECTOR = `[${VT_KEY_ATTR}], [data-session-row]`;
const SCOPE_ATTR = "data-vt-scope";
/**
 * What a list scrolls under (its header, a dock below it). A document-level
 * transition draws rows over the page rather than clipped to their list, so
 * these are drawn over the rows in turn.
 */
const COVER_ATTR = "data-vt-cover";
/** On <html> while a document-level list transition runs: its page layer holds still. */
const DOC_CLASS = "vt-list";

const ELEMENT_TRANSITIONS =
  typeof HTMLElement !== "undefined" && "startViewTransition" in HTMLElement.prototype;
const DOCUMENT_TRANSITIONS = typeof document !== "undefined" && "startViewTransition" in document;
/** Whether list transitions can run here at all. */
export const VIEW_TRANSITIONS = ELEMENT_TRANSITIONS || DOCUMENT_TRANSITIONS;

// More named rows than this and the rest ride along in the list's own
// snapshot: past a screenful, extra names only add capture work.
const MAX_NAMED = 80;

function canAnimate(scope: HTMLElement): boolean {
  const root = document.documentElement;
  return (
    VIEW_TRANSITIONS &&
    scope.isConnected &&
    root.dataset.motion === "full" &&
    document.visibilityState === "visible" &&
    !isSessionDragActive() &&
    !root.classList.contains(DRAG_CLASS)
  );
}

function rowKey(row: HTMLElement): string | null {
  const key = row.getAttribute(VT_KEY_ATTR);
  if (key) return key;
  const session = row.dataset.sessionRow;
  return session ? `s-${session}` : null;
}

function nameFor(key: string): string {
  return `vt-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

// Names the keyed rows inside the scope's visible box. A row named in the
// old state keeps its name into the new one, which is what pairs them up.
function nameRows(scopes: readonly HTMLElement[]): void {
  const seen = new Set<string>();
  for (const scope of scopes) {
    const box = scope.getBoundingClientRect();
    for (const row of scope.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
      if (seen.size >= MAX_NAMED) break;
      const key = rowKey(row);
      if (!key || seen.has(key)) continue;
      const rect = row.getBoundingClientRect();
      if (rect.height === 0 || rect.bottom < box.top || rect.top > box.bottom) continue;
      seen.add(key);
      row.style.viewTransitionName = nameFor(key);
    }
  }
  for (const cover of covers()) {
    cover.style.viewTransitionName = nameFor(`cover-${cover.getAttribute(COVER_ATTR)}`);
  }
}

function covers(): Iterable<HTMLElement> {
  return ELEMENT_TRANSITIONS ? [] : document.querySelectorAll<HTMLElement>(`[${COVER_ATTR}]`);
}

function unnameRows(scopes: readonly HTMLElement[]): void {
  const rows = scopes.flatMap((scope) => [...scope.querySelectorAll<HTMLElement>(ROW_SELECTOR)]);
  for (const row of [...rows, ...covers()]) {
    if (row.style.viewTransitionName) row.style.viewTransitionName = "";
  }
}

type ScopeQueue = {
  running: boolean;
  // Inside a transition's update: what React runs as a result (a list's
  // effect reacting to the change) belongs to this transition, not the next.
  applying: boolean;
  scheduled: boolean;
  // Where the changes waiting are: each is looked over for rows to name.
  scopes: Set<HTMLElement>;
  // Where the one being applied is.
  within: HTMLElement[];
  updates: Array<() => void>;
  // Checks that the new state is fully on the page (see `ready`).
  readies: Array<() => boolean>;
  settled: Array<() => void>;
};

let applyingNow = false;
/** Whether what is happening is part of a transition, which moves it already. */
export const inTransition = (): boolean => applyingNow;

// The longest the list may sit on its old picture waiting for `ready`.
const READY_TIMEOUT_MS = 250;

async function until(check: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (!check() && performance.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 16));
  }
}

const queues = new WeakMap<object, ScopeQueue>();

// Element transitions queue per scope; document ones share one queue, since a
// second document transition would cut the first short.
function queueFor(scope: HTMLElement): ScopeQueue {
  const owner = ELEMENT_TRANSITIONS ? scope : document;
  let queue = queues.get(owner);
  if (!queue) {
    queue = {
      running: false,
      applying: false,
      scheduled: false,
      scopes: new Set(),
      within: [],
      updates: [],
      readies: [],
      settled: [],
    };
    queues.set(owner, queue);
  }
  return queue;
}

function schedule(queue: ScopeQueue): void {
  if (queue.scheduled) return;
  queue.scheduled = true;
  queueMicrotask(() => flush(queue));
}

function startTransition(scope: HTMLElement, update: () => Promise<void>): ViewTransitionLike {
  if (ELEMENT_TRANSITIONS) {
    return (scope as ScopedElement).startViewTransition!.call(scope, { update });
  }
  const root = document.documentElement;
  root.classList.add(DOC_CLASS);
  const transition = (document as DocumentWithTransitions).startViewTransition!(update);
  void transition.finished.catch(() => undefined).finally(() => root.classList.remove(DOC_CLASS));
  return transition;
}

// One transition per scope at a time. Updates asked for in the same tick
// share one; any asked for while one runs wait for it and go together next.
function flush(queue: ScopeQueue): void {
  queue.scheduled = false;
  if (queue.running || queue.updates.length === 0) return;
  const scopes = [...queue.scopes].filter(canAnimate);
  queue.scopes.clear();
  const updates = queue.updates.splice(0);
  const readies = queue.readies.splice(0);
  const settled = queue.settled.splice(0);
  const apply = () => {
    queue.applying = true;
    applyingNow = true;
    queue.within = scopes;
    try {
      flushSync(() => updates.forEach((update) => update()));
    } finally {
      queue.applying = false;
      applyingNow = false;
      queue.within = [];
    }
  };
  const done = () => settled.forEach((resolve) => resolve());

  if (scopes.length === 0) {
    apply();
    done();
    return;
  }

  queue.running = true;
  nameRows(scopes);
  let transition: ViewTransitionLike;
  try {
    transition = startTransition(scopes[0], async () => {
      apply();
      if (readies.length > 0) {
        await until(() => readies.every((ready) => ready()), READY_TIMEOUT_MS);
      }
      nameRows(scopes);
    });
  } catch {
    queue.running = false;
    unnameRows(scopes);
    document.documentElement.classList.remove(DOC_CLASS);
    apply();
    done();
    return;
  }
  // The webview can skip a transition it can't capture (the window resizing
  // mid-way, say); the change still lands, so there is nothing to report.
  void transition.ready.catch(() => undefined);
  void transition.finished
    .catch(() => undefined)
    .finally(() => {
      queue.running = false;
      unnameRows(scopes);
      done();
      if (queue.updates.length > 0) schedule(queue);
    });
}

/**
 * Applies `update` (state changes) inside a view transition scoped to
 * `scope`, or straight away when one can't run. `ready`, for a change that
 * fills in asynchronously (a folder's listing), says when the new state is
 * complete; the old picture holds until then, briefly. Resolves once the
 * change is on screen and settled.
 */
export function transitionIn(
  scope: HTMLElement | null,
  update: () => void,
  { ready }: { ready?: () => boolean } = {}
): Promise<void> {
  if (!scope || !canAnimate(scope)) {
    update();
    return Promise.resolve();
  }
  const queue = queueFor(scope);
  // What follows from the change being applied belongs with it. Another list's rows
  // weren't in the old picture, so that one has its turn next.
  if (queue.applying && (queue.within.length === 0 || queue.within.some((el) => el.contains(scope)))) {
    update();
    return Promise.resolve();
  }
  const settled = new Promise<void>((resolve) => queue.settled.push(resolve));
  queue.updates.push(update);
  if (ready) queue.readies.push(ready);
  queue.scopes.add(scope);
  schedule(queue);
  return settled;
}

/**
 * The list an element sits in: the nearest `data-vt-scope`, else its nearest
 * scrolling ancestor. Read on a click, never per frame.
 */
export function scopeOf(el: Element | null): HTMLElement | null {
  if (!el) return null;
  const marked = el.closest<HTMLElement>(`[${SCOPE_ATTR}]`);
  if (marked) return marked;
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

/** The element a list animates within (a sidebar's scroll area, a panel). */
export const ViewTransitionScope = createContext<RefObject<HTMLElement | null> | null>(null);

export function useViewTransitionScope(): () => HTMLElement | null {
  const ref = useContext(ViewTransitionScope);
  return () => ref?.current ?? null;
}

/**
 * A list that moves instead of jumping. Returns `value`, except that a change
 * to its `signature` (which rows, in what order) is held for the frame it
 * takes to start a view transition and then lands inside it. Changes that
 * keep the signature (a row's status, its title) pass straight through.
 * With `animate` false it is just `value`. The scope is `scopeRef` when
 * given, else the nearest ViewTransitionScope.
 */
export function useTransitionedList<T>(
  value: T,
  signature: string,
  animate = true,
  /** The list's element, for a list that provides the scope itself. */
  scopeRef?: RefObject<HTMLElement | null>
): T {
  const fromContext = useViewTransitionScope();
  const scope = scopeRef ? () => scopeRef.current : fromContext;
  const [shown, setShown] = useState({ value, signature });
  const latest = useRef({ value, signature });
  latest.current = { value, signature };
  const requested = useRef(signature);

  useEffect(() => {
    if (signature === shown.signature) {
      requested.current = signature;
      return;
    }
    if (!animate) {
      requested.current = signature;
      setShown(latest.current);
      return;
    }
    if (requested.current === signature) return;
    requested.current = signature;
    void transitionIn(scope(), () => setShown(latest.current));
    // `scope` reads a ref; the signature is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, shown.signature, animate]);

  if (!animate || signature === shown.signature) return value;
  return shown.value;
}

/** Props that let a row take part in its list's transitions. */
export function vtKey(key: string): { [VT_KEY_ATTR]: string } {
  return { [VT_KEY_ATTR]: key };
}

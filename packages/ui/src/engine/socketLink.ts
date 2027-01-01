import { createFrameReader, encodeFrame, type Frame } from "./frames";
import { setLink, type EngineEvent, type Link } from "./link";
import { answerHere, isForTheWindow } from "./ownWindow";
import { showLinkNote } from "./linkNote";

// The link of a page in a browser: a socket to the engine, or to what stands
// between them. Which app the page is in says where that is, and who it is.

export type Joining = {
  /** Where the socket goes. */
  address: string;
  /** Who the page is, said first thing. */
  token: string;
  /** The engine doesn't know the page (any more). Gives the words for what to do. */
  signedOut: () => string;
  /** What to say while there is no answer, when it is more than an app that is closed. */
  away?: string;
};

const RETRY_MS = [500, 1000, 2000, 5000];
/** The engine closes with this when it doesn't know the page (WebSocket: policy violation). */
const NOT_KNOWN = 1008;
/** How long joining may take before it is tried again. */
const JOIN_WITHIN_MS = 8000;
/** How long the engine has to show it is there, to a page that just woke. */
const ANSWER_WITHIN_MS = 4000;

const hearing = new Map<string, Set<(event: EngineEvent) => void>>();
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let socket: WebSocket | null = null;
let nextId = 0;
let heardAt = 0;
/** Ends the connection there is without waiting for the other end to agree. */
let drop: () => void = () => undefined;
/** Ends the wait before the next try. */
let tryNow: () => void = () => undefined;
let besideApp = false;

function raise(name: string, data: unknown) {
  for (const hear of [...(hearing.get(name) ?? [])]) hear({ name, data });
}

function take(frame: Frame) {
  if (frame.k === "return") {
    const call = waiting.get(frame.id ?? 0);
    waiting.delete(frame.id ?? 0);
    if (frame.e) call?.reject(new Error(frame.e));
    else call?.resolve(frame.r ?? null);
  } else if (frame.k === "event" && frame.ev && !(besideApp && isForTheWindow(frame.ev))) {
    raise(frame.ev, frame.d ?? undefined);
  }
}

/** Joined once the engine has said hello. `lost` is told when that ends, and whether trying again can help. */
function join({ address, token }: Joining, lost: (again: boolean) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(address);
    ws.binaryType = "arraybuffer";
    const tooLong = setTimeout(() => ended(0), JOIN_WITHIN_MS);
    const read = createFrameReader((frame) => {
      if (frame.k !== "hello") return take(frame);
      clearTimeout(tooLong);
      besideApp = !!frame.h?.app;
      socket = ws;
      drop = () => ended(0);
      resolve();
    });
    ws.onopen = () => ws.send(token);
    ws.onmessage = (e) => {
      heardAt = Date.now();
      read(new Uint8Array(e.data as ArrayBuffer));
    };
    ws.onclose = (e) => ended(e.code);
    const ended = (code: number) => {
      clearTimeout(tooLong);
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
      const was = socket === ws;
      if (was) socket = null;
      for (const call of waiting.values()) call.reject(new Error("The connection to Qterm was lost."));
      waiting.clear();
      if (was) lost(code !== NOT_KNOWN);
      else reject(new Error(code === NOT_KNOWN ? "sign in" : "no answer"));
    };
  });
}

/**
 * The page is looked at again, or the network is back. A phone that slept wakes
 * to a socket that looks open and isn't, and would take minutes to find out: so
 * the engine is asked something, and joined anew when nothing at all comes back.
 */
function lookAgain() {
  tryNow();
  const asked = socket;
  if (!asked) return;
  const since = Date.now();
  void socketLink.call("BrowserPagesOn", []).catch(() => undefined);
  setTimeout(() => {
    if (socket === asked && heardAt < since) drop();
  }, ANSWER_WITHIN_MS);
}

/** Keeps trying until it is joined. A page the engine doesn't know stops, and says what to do. */
async function joinAgain(to: Joining, lost: (again: boolean) => void): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      return await join(to, lost);
    } catch (e) {
      if ((e as Error).message === "sign in") {
        showLinkNote("This page was signed out.", to.signedOut());
        return new Promise(() => undefined);
      }
      showLinkNote("Qterm isn't answering.", to.away ?? "It may be closed. This page carries on as soon as it is back.");
      await new Promise<void>((wake) => {
        tryNow = wake;
        setTimeout(wake, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]);
      });
    }
  }
}

const socketLink: Link = {
  call(method, args) {
    const here = besideApp ? answerHere(method, args, localStorage) : null;
    if (here) return Promise.resolve(here.result);
    return new Promise((resolve, reject) => {
      if (!socket) return reject(new Error("Qterm isn't answering."));
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      const name = typeof method === "number" ? `#${method}` : method.slice(method.lastIndexOf(".") + 1);
      socket.send(encodeFrame({ k: "call", id, m: name, a: args }));
    });
  },
  on(name, hear) {
    const all = hearing.get(name) ?? new Set();
    hearing.set(name, all.add(hear));
    return () => void all.delete(hear);
  },
  // The only windows there are to tell are the app's, which a page isn't one of.
  emit: raise,
  async openURL(url) {
    window.open(url, "_blank", "noopener,noreferrer");
  },
  window: null,
};

/** Joins the page to the engine. What the page is made of may start once this is done. */
export async function joinEngine(to: Joining): Promise<void> {
  setLink(socketLink);
  document.documentElement.dataset.browser = "";
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && lookAgain());
  window.addEventListener("pageshow", (e) => e.persisted && lookAgain());
  window.addEventListener("online", lookAgain);
  await joinAgain(to, () => {
    // What happened meanwhile is read anew, all of it, by starting over.
    void joinAgain(to, () => undefined).then(() => location.reload());
  });
}

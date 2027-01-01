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
};

const RETRY_MS = [500, 1000, 2000, 5000];
/** The engine closes with this when it doesn't know the page (WebSocket: policy violation). */
const NOT_KNOWN = 1008;

const hearing = new Map<string, Set<(event: EngineEvent) => void>>();
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let socket: WebSocket | null = null;
let nextId = 0;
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
    const read = createFrameReader((frame) => {
      if (frame.k !== "hello") return take(frame);
      besideApp = !!frame.h?.app;
      socket = ws;
      resolve();
    });
    ws.onopen = () => ws.send(token);
    ws.onmessage = (e) => read(new Uint8Array(e.data as ArrayBuffer));
    ws.onclose = (e) => {
      const was = socket === ws;
      if (was) socket = null;
      for (const call of waiting.values()) call.reject(new Error("The connection to Qterm was lost."));
      waiting.clear();
      if (was) lost(e.code !== NOT_KNOWN);
      else reject(new Error(e.code === NOT_KNOWN ? "sign in" : "no answer"));
    };
  });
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
      showLinkNote("Qterm isn't answering.", "It may be closed. This page carries on as soon as it is back.");
      await new Promise((wake) => setTimeout(wake, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]));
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
  await joinAgain(to, () => {
    // What happened meanwhile is read anew, all of it, by starting over.
    void joinAgain(to, () => undefined).then(() => location.reload());
  });
}

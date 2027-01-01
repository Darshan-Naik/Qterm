import { createFrameReader, encodeFrame, type Frame } from "./frames";
import { setLink, type EngineEvent } from "./link";
import { answerHere, isForTheWindow } from "./ownWindow";
import { showLinkNote } from "./linkNote";

// A browser, joined straight to the engine. Nothing of Wails is in this page.

const TOKEN = "qterm.link";
const RETRY_MS = [500, 1000, 2000, 5000];
/** The engine closes with this when it doesn't know the page (WebSocket: policy violation). */
const NOT_KNOWN = 1008;

/** The key in the address lets this page in, once. It is traded for one of its own. */
async function signIn(): Promise<string> {
  const key = new URLSearchParams(location.hash.slice(1)).get("key");
  if (!key) return localStorage.getItem(TOKEN) ?? "";
  history.replaceState(null, "", location.pathname + location.search);
  const answer = await fetch("/engine/login", { method: "POST", body: JSON.stringify({ key }) });
  if (!answer.ok) return localStorage.getItem(TOKEN) ?? "";
  const { token } = (await answer.json()) as { token: string };
  localStorage.setItem(TOKEN, token);
  return token;
}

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
function join(token: string, lost: (again: boolean) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${location.host}/engine/link`);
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
async function joinAgain(token: string, lost: (again: boolean) => void): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      return await join(token, lost);
    } catch (e) {
      if ((e as Error).message === "sign in") {
        localStorage.removeItem(TOKEN);
        showLinkNote("This page was signed out.", "Open it again from Qterm: Settings, Machines, Use in a browser.");
        return new Promise(() => undefined);
      }
      showLinkNote("Qterm isn't answering.", "It may be closed. This page carries on as soon as it is back.");
      await new Promise((wake) => setTimeout(wake, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]));
    }
  }
}

setLink({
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
});

document.documentElement.dataset.browser = "";

// What follows this in the entry waits for it: the page starts joined.
const token = await signIn();
await joinAgain(token, () => {
  // What happened meanwhile is read anew, all of it, by starting over.
  void joinAgain(token, () => undefined).then(() => location.reload());
});

// Qterm extension background worker. Speaks NDJSON on stdin/stdout.
// The host starts this with: node worker.mjs
// Then sends {type:"init", ...} and the script loads the extension main.

import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { format } from 'node:util';

const send = (message) => {
  process.stdout.write(JSON.stringify(message) + '\n');
};

const log = (level, args) => send({ type: 'log', level, text: format(...args) });

console.log = (...args) => log('info', args);
console.info = console.log;
console.debug = console.log;
console.warn = (...args) => log('error', args);
console.error = console.warn;

const commands = new Map();
const tools = new Map();
const requests = new Map();
const listeners = new Map();
const pending = new Map();
let nextCall = 1;
let deactivate = null;
let lineNotes = null;

const call = (method, params) =>
  new Promise((resolve, reject) => {
    const callId = nextCall++;
    pending.set(callId, { resolve, reject });
    send({ type: 'call', callId, method, params: params ?? {} });
  });

const namespace = (name) =>
  new Proxy(
    {},
    {
      get: (_target, method) =>
        typeof method === 'string' ? (params) => call(`${name}.${method}`, params) : undefined,
    },
  );

const buildApi = (init) => {
  const own = {
    extension: { id: init.extensionId, version: init.version, dir: init.dir },
    log: (...args) => log('info', args),
    host: { call },
    commands: {
      register: (id, handler) => {
        commands.set(id, handler);
      },
    },
    tools: {
      register: (name, handler) => {
        tools.set(name, handler);
      },
    },
    events: {
      on: (name, handler) => {
        const set = listeners.get(name) ?? new Set();
        set.add(handler);
        listeners.set(name, set);
        return () => set.delete(handler);
      },
    },
    views: {
      onRequest: (name, handler) => {
        requests.set(name, handler);
      },
      post: (name, payload) => send({ type: 'post', name, payload }),
    },
    editor: {
      // Answers the file viewer: the note for the line the cursor is on
      // (contributes.editor.lineNotes). Return { text, hover? } or null.
      provideLineNote: (handler) => {
        lineNotes = handler;
      },
      // Has the file viewer ask again, for a note that has changed since.
      refresh: () => call('editor.refresh'),
    },
  };
  return new Proxy(own, {
    get: (target, key) =>
      typeof key !== 'string' ? undefined : key in target ? target[key] : namespace(key),
  });
};

const reply = async (reqId, run) => {
  try {
    send({ type: 'reply', reqId, ok: true, result: await run() });
  } catch (err) {
    send({ type: 'reply', reqId, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};

const need = (map, key, what) => {
  const handler = map.get(key);
  if (!handler) throw new Error(`The extension has no ${what} "${key}".`);
  return handler;
};

const start = async (init) => {
  try {
    // Expose the host API as the global `qterm` for scripts that expect it.
    const api = buildApi(init);
    globalThis.qterm = api;

    const loaded = await import(pathToFileURL(init.main).href);
    const exported = loaded.default ?? loaded;
    const activate =
      typeof exported === 'function'
        ? exported
        : exported && typeof exported.activate === 'function'
          ? exported.activate
          : null;
    const stop = loaded.deactivate ?? (exported && exported.deactivate);
    if (typeof stop === 'function') deactivate = stop;
    if (typeof activate !== 'function') {
      throw new Error('The script must export a function (default export or "activate").');
    }
    await activate(api);
    send({ type: 'ready', commands: [...commands.keys()], tools: [...tools.keys()] });
  } catch (err) {
    send({ type: 'failed', error: err instanceof Error ? (err.stack ?? err.message) : String(err) });
  }
};

const handle = (data) => {
  switch (data.type) {
    case 'init':
      void start(data);
      return;
    case 'command':
      void reply(data.reqId, () => need(commands, data.id, 'command')(data.args));
      return;
    case 'tool':
      void reply(data.reqId, () => need(tools, data.name, 'tool')(data.args, data.context));
      return;
    case 'request':
      void reply(data.reqId, () => need(requests, data.name, 'request handler')(data.payload));
      return;
    case 'lineNote':
      void reply(data.reqId, () => (lineNotes ? lineNotes(data.payload) : null));
      return;
    case 'event':
      for (const handler of listeners.get(data.name) ?? []) {
        try {
          void Promise.resolve(handler(data.payload)).catch((err) => log('error', [err]));
        } catch (err) {
          log('error', [err]);
        }
      }
      return;
    case 'result': {
      const waiting = pending.get(data.callId);
      if (!waiting) return;
      pending.delete(data.callId);
      if (data.ok) waiting.resolve(data.result);
      else waiting.reject(new Error(data.error ?? 'The call failed.'));
      return;
    }
    case 'stop':
      stop();
      return;
  }
};

const STOP_WITHIN_MS = 2000;
let stopping = false;

// Lets the script put its things away, for as long as that is reasonable.
function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(0), STOP_WITHIN_MS);
  void Promise.resolve()
    .then(() => (typeof deactivate === 'function' ? deactivate() : undefined))
    .catch((err) => log('error', [err]))
    .finally(() => process.exit(0));
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
// The app is gone, however it went: a script's own timers would keep this
// process running for good.
rl.on('close', () => stop());
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handle(JSON.parse(trimmed));
  } catch (err) {
    log('error', [err]);
  }
});

process.on('uncaughtException', (err) => log('error', [err.stack ?? err.message]));
process.on('unhandledRejection', (err) =>
  log('error', [err instanceof Error ? (err.stack ?? err.message) : err]),
);

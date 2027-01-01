/**
 * The engine's own protocol (internal/hostlink/wire.go): a mark, then messages,
 * each its length in four bytes and JSON. Bytes come in whatever pieces the
 * socket makes of them.
 */
export const MAGIC = "\0qterm-host/1\n";

export type Frame = {
  k: "hello" | "call" | "return" | "event";
  id?: number;
  m?: string;
  a?: unknown[];
  r?: unknown;
  e?: string;
  ev?: string;
  d?: unknown;
  h?: { protocol: number; app?: boolean; refused?: string };
};

const MAX_FRAME = 64 << 20;

export function encodeFrame(frame: Frame): Uint8Array<ArrayBuffer> {
  const body = new TextEncoder().encode(JSON.stringify(frame));
  const out = new Uint8Array(4 + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(body, 4);
  return out;
}

/** Takes the pieces, and gives each message once it is whole. */
export function createFrameReader(onFrame: (frame: Frame) => void) {
  const text = new TextDecoder();
  let held = new Uint8Array(0);
  let marked = false;
  return (piece: Uint8Array) => {
    if (held.length === 0) held = piece as Uint8Array<ArrayBuffer>;
    else {
      const joined = new Uint8Array(held.length + piece.length);
      joined.set(held);
      joined.set(piece, held.length);
      held = joined;
    }
    let at = 0;
    if (!marked) {
      if (held.length < MAGIC.length) return;
      if (text.decode(held.subarray(0, MAGIC.length)) !== MAGIC) throw new Error("not the engine");
      marked = true;
      at = MAGIC.length;
    }
    while (held.length - at >= 4) {
      const size = new DataView(held.buffer, held.byteOffset + at).getUint32(0);
      if (size > MAX_FRAME) throw new Error("message too large");
      if (held.length - at - 4 < size) break;
      onFrame(JSON.parse(text.decode(held.subarray(at + 4, at + 4 + size))) as Frame);
      at += 4 + size;
    }
    held = held.slice(at);
  };
}

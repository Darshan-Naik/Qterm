import { useEffect, useState } from "react";
import { Call } from "@/engine/runtime";
import { FsSearchInFiles } from "../../../wailsjs/go/main/App";
import type { ProjectSymbol, SearchMatch, SearchOptions } from "@/features/files";

type HeldList<T> = { version: number; items: T[] };
type VersionedFilesRes = { version: number; files: string[] | null };
type VersionedSymbolsRes = { version: number; symbols: ProjectSymbol[] | null };

export type AgentPlan = {
  path: string;
  name?: string;
  title?: string;
  source?: string;
  mtimeMs?: number;
};

// Quick open opens on its last answers and refreshes them behind using
// versioned IPC: when the backend's list version still matches, the payload
// is omitted and the held array reference stays untouched so fuzzy indexes
// are not rebuilt.
const filesByCheckout = new Map<string, HeldList<string>>();
const symbolsByCheckout = new Map<string, HeldList<ProjectSymbol>>();
const textResults = new Map<string, SearchMatch[]>();

const EMPTY: never[] = [];
const PLANS_REFRESH_MS = 5_000;
let heldPlans: AgentPlan[] = EMPTY;

function normalizeAgentPlans(raw: unknown): AgentPlan[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as { plans?: unknown; files?: unknown };
    if (Array.isArray(obj.plans)) list = obj.plans;
    else if (Array.isArray(obj.files)) list = obj.files;
  }
  const out: AgentPlan[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item === "string") {
      const p = item.trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      out.push({ path: p });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const p = typeof rec.path === "string" ? rec.path.trim() : "";
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push({
      path: p,
      name: typeof rec.name === "string" ? rec.name : undefined,
      title: typeof rec.title === "string" ? rec.title : undefined,
      source: typeof rec.source === "string" ? rec.source : undefined,
      mtimeMs: typeof rec.mtimeMs === "number" ? rec.mtimeMs : undefined,
    });
  }
  return out;
}

function samePlans(a: readonly AgentPlan[], b: readonly AgentPlan[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].path !== b[i].path || a[i].mtimeMs !== b[i].mtimeMs) return false;
  }
  return true;
}

/** Agent plan markdown files: opens on the last list and refreshes while open. */
export function useAgentPlans(open: boolean) {
  const [plans, setPlans] = useState<AgentPlan[]>(() => heldPlans);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPlans(heldPlans);
    if (!open) return;
    let alive = true;
    const load = () => {
      setLoading(true);
      void Call.ByName("main.App.ListAgentPlans")
        .then((res) => {
          if (!alive) return;
          const next = normalizeAgentPlans(res);
          if (!samePlans(heldPlans, next)) {
            heldPlans = next.length > 0 ? next : EMPTY;
            setPlans(heldPlans);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
    };
    load();
    const timer = window.setInterval(load, PLANS_REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open]);

  return { plans, loading };
}

/** A checkout's files: the last list at once, then a versioned check while open. */
export function useProjectFiles(checkout: string | null, open: boolean) {
  const [files, setFiles] = useState<string[]>(() => (checkout && filesByCheckout.get(checkout)?.items) || EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!checkout) {
      setFiles(EMPTY);
      return;
    }
    const held = filesByCheckout.get(checkout);
    setFiles(held?.items || EMPTY);
    if (!open) return;
    let alive = true;
    setLoading(true);
    void (Call.ByName("main.App.FsListFilesVersioned", checkout, held?.version ?? 0) as Promise<VersionedFilesRes>)
      .then((res) => {
        if (!alive || !res) return;
        if (res.files === null) {
          // Backend confirmed our held version is still current.
          if (held && held.version === res.version) return;
          return;
        }
        const next = res.files || EMPTY;
        filesByCheckout.set(checkout, { version: res.version, items: next });
        setFiles(next);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [checkout, open]);

  return { files, loading };
}

export function useProjectSymbols(checkout: string | null, enabled: boolean) {
  const [symbols, setSymbols] = useState<ProjectSymbol[]>(
    () => (checkout && symbolsByCheckout.get(checkout)?.items) || EMPTY,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!checkout) {
      setSymbols(EMPTY);
      return;
    }
    const held = symbolsByCheckout.get(checkout);
    setSymbols(held?.items || EMPTY);
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    void (Call.ByName(
      "main.App.ListProjectSymbolsVersioned",
      checkout,
      held?.version ?? 0,
    ) as Promise<VersionedSymbolsRes>)
      .then((res) => {
        if (!alive || !res) return;
        if (res.symbols === null) {
          if (held && held.version === res.version) return;
          return;
        }
        const next = (res.symbols || EMPTY) as ProjectSymbol[];
        symbolsByCheckout.set(checkout, { version: res.version, items: next });
        setSymbols(next);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [checkout, enabled]);

  return { symbols, loading };
}

const TEXT_DEBOUNCE_MS = 140;

/** Text search over a checkout. Shows the last results for the same search at once. */
export function useTextSearch(checkout: string | null, query: string, opts: SearchOptions, enabled: boolean) {
  const q = query.trim();
  const key = JSON.stringify([checkout, q, opts]);
  const [matches, setMatches] = useState<SearchMatch[]>(() => textResults.get(key) || EMPTY);
  const [loading, setLoading] = useState(false);
  const tooShort = q.length < 2;

  useEffect(() => {
    if (!enabled || !checkout || tooShort) {
      setLoading(false);
      if (tooShort) setMatches(EMPTY);
      return;
    }
    const cached = textResults.get(key);
    if (cached) setMatches(cached);
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void FsSearchInFiles(checkout, q, opts)
        .then((hits) => {
          if (!alive) return;
          const next = (hits || EMPTY) as SearchMatch[];
          textResults.set(key, next);
          if (textResults.size > 40) textResults.delete(textResults.keys().next().value as string);
          setMatches(next);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, cached ? 0 : TEXT_DEBOUNCE_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // key covers checkout, q and opts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, tooShort]);

  return { matches, loading, tooShort };
}

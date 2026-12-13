export type FindSurface = "modal" | "editor" | "browser";

type FindHandlerEntry = {
  id: number;
  surface: FindSurface;
  open: () => boolean | void;
  isActive?: () => boolean;
};

export class FindHandlerRegistry {
  private nextId = 1;
  private entries: FindHandlerEntry[] = [];
  private lastTriggerAt = 0;

  register(
    surface: FindSurface,
    open: () => boolean | void,
    isActive?: () => boolean,
  ): () => void {
    const id = this.nextId++;
    this.entries.push({ id, surface, open, isActive });
    return () => {
      const idx = this.entries.findIndex((h) => h.id === id);
      if (idx >= 0) this.entries.splice(idx, 1);
    };
  }

  trySurface(surface: FindSurface, requireActive = false): boolean {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      if (entry.surface !== surface) continue;
      if (entry.isActive) {
        if (!entry.isActive()) continue;
      } else if (requireActive) {
        continue;
      }
      const res = entry.open();
      if (res !== false) return true;
    }
    return false;
  }

  shouldDebounce(now: number, dedupMs: number): boolean {
    if (dedupMs > 0 && now - this.lastTriggerAt < dedupMs) return true;
    this.lastTriggerAt = now;
    return false;
  }

  reset() {
    this.entries.length = 0;
    this.lastTriggerAt = 0;
  }
}

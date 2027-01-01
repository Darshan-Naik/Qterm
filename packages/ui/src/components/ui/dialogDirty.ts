type FieldRecord = { initial: string; latest: string };

/**
 * What the user typed in an open dialog and hasn't sent, so Escape or a click
 * outside never drops it. A field that went away while the dialog stayed open
 * (a section folded, another tab) still counts.
 */
export class DialogDirtyTracker<K = object> {
  private fields = new Map<K, FieldRecord>();

  /** What a field held before the user first touched it. */
  recordBaseline(key: K, value: string) {
    if (!this.fields.has(key)) this.fields.set(key, { initial: value, latest: value });
  }

  recordValue(key: K, value: string) {
    const field = this.fields.get(key);
    if (field) field.latest = value;
  }

  hasUnsavedText(inspect: (key: K) => { connected: boolean; value: string }): boolean {
    for (const [key, field] of this.fields) {
      const live = inspect(key);
      if (live.connected) field.latest = live.value;
      if (field.latest !== field.initial) return true;
    }
    return false;
  }

  clear() {
    this.fields.clear();
  }
}

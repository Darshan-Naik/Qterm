/** Format a byte count into a compact human-readable label (B, KB, MB, GB). */
export function formatBytes(
  bytes: number,
  opts?: { kbUnit?: string; mbDecimals?: number }
): string {
  const kbUnit = opts?.kbUnit ?? "KB";
  const mbDecimals = opts?.mbDecimals ?? 1;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${kbUnit}`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(mbDecimals)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(mbDecimals)} GB`;
}

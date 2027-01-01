const LOCAL = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\]|[a-z0-9-]+\.localhost)$/i;

/** The port of an address on the computer it was shown on (http://localhost:3000), 0 for any other. */
export function localPort(url: string): number {
  try {
    const u = new URL(url);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !LOCAL.test(u.hostname)) return 0;
    return Number(u.port) || (u.protocol === "https:" ? 443 : 80);
  } catch {
    return 0;
  }
}

/** The same page at a port of this computer. */
export function withPort(url: string, port: number): string {
  const u = new URL(url);
  // What listens everywhere is still found at localhost, and nowhere else from here.
  if (!u.hostname.endsWith(".localhost")) u.hostname = "localhost";
  u.port = String(port);
  return u.toString();
}

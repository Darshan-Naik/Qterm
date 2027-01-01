/** A page waiting for the user's answer. */
export type PermissionRequest = {
  id: string;
  tabId: string;
  origin: string;
  permissions: string[];
};

const PERMISSION_WORDS: Record<string, string> = {
  camera: "your camera",
  microphone: "your microphone",
};

/** The question a tab's bar asks, without the site. */
export function permissionQuestion(request: PermissionRequest): string {
  const wanted = request.permissions.map((p) => PERMISSION_WORDS[p] ?? p);
  return `wants to use ${wanted.join(" and ")}.`;
}

/** The site answers are kept for: an http(s) origin, or none. */
export function siteOrigin(url: string | undefined): string {
  try {
    const parsed = new URL(url ?? "");
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : "";
  } catch {
    return "";
  }
}

export function withRequest(list: PermissionRequest[], request: PermissionRequest): PermissionRequest[] {
  return [...list.filter((r) => r.id !== request.id), request];
}

export function withoutRequest(list: PermissionRequest[], id: string): PermissionRequest[] {
  return list.some((r) => r.id === id) ? list.filter((r) => r.id !== id) : list;
}

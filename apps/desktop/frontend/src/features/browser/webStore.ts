const STORE_PAGE =
  /^https:\/\/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]+\/)?([a-p]{32})(?:[/?#]|$)/;

/** The extension a Chrome Web Store page is about, or "" for any other page. */
export function storeExtensionId(url: string | undefined): string {
  return STORE_PAGE.exec(url ?? "")?.[1] ?? "";
}

/** Whether this is a Mac: there ⌘ is the app's modifier and Ctrl belongs to the terminal. */
export const IS_MAC =
  typeof navigator !== "undefined" &&
  (/Mac|iPhone|iPad/.test(navigator.platform) || navigator.userAgent.includes("Mac"));

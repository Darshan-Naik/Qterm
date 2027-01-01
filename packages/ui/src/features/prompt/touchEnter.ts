/**
 * Enter on a screen's keyboard, which has no Shift to hold for a new line: it is
 * one, and the button sends. With a menu open it picks, as anywhere.
 */
export const isNewLine = (event: { key: string; metaKey: boolean; ctrlKey: boolean }, inMenu: boolean): boolean =>
  event.key === "Enter" && !inMenu && !event.metaKey && !event.ctrlKey;

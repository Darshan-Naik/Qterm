export type TreeAction =
  | "select"
  | "open"
  | "toggle"
  | "rename"
  | "duplicate"
  | "delete"
  | "copy"
  | "cut"
  | "paste"
  | "copyPath"
  | "copyRelativePath"
  | "reveal"
  | "toggleBlame"
  | "history"
  | "newFile"
  | "newFolder";

export type TreeDragPhase = "start" | "over" | "leave" | "drop";

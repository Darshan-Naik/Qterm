/** What the runtime calls an element that files from outside can be dropped on. The page as a whole is one. */
export const FILE_DROP_ATTR = "data-file-drop-target";

/** On what takes dropped files itself (a prompt box, a terminal): a folder dropped there isn't a project to add. */
export const TAKES_FILES = { [FILE_DROP_ATTR]: "" } as const;

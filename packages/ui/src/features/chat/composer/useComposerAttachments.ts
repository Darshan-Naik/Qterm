import { inMacApp } from "@/engine/link";
import { pickFilesInPage } from "@/engine/pickFiles";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { ChatPickFiles, ChatReadAttachment } from "../../../../wailsjs/go/main/App";
import { MAX_ATTACHMENTS, attachableType, mentionPath, sortFiles, type ComposerAttachment } from "./attachments";

const newId = () => crypto.randomUUID();

function readFile(file: File, mediaType: string): Promise<ComposerAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const url = String(reader.result);
      // A data URL is "data:<type>;base64,<data>".
      resolve({ id: newId(), name: file.name || "image", mediaType, data: url.slice(url.indexOf(",") + 1) });
    };
    reader.readAsDataURL(file);
  });
}

const errorText = (err: unknown) => errorMessage(err, "Couldn't read that file");

/**
 * Images and PDFs going with the message, from the + button, a paste or a
 * drop. Anything else goes into the text as an @path the agent can open.
 */
export function useComposerAttachments({
  initial,
  projectRoot,
  insertText,
}: {
  initial: ComposerAttachment[];
  projectRoot: string;
  insertText: (text: string) => void;
}) {
  const [attachments, setAttachments] = useState<ComposerAttachment[]>(initial);
  const countRef = useRef(attachments.length);
  useEffect(() => {
    countRef.current = attachments.length;
  }, [attachments.length]);

  const add = useCallback((items: ComposerAttachment[]) => {
    if (items.length) setAttachments((cur) => [...cur, ...items].slice(0, MAX_ATTACHMENTS));
  }, []);

  const remove = useCallback((id: string) => {
    setAttachments((cur) => cur.filter((a) => a.id !== id));
  }, []);

  /** Files from a paste: no path to fall back on, so only images and PDFs. */
  const attachFiles = useCallback(
    (files: File[]) => {
      const { attach, paths, errors } = sortFiles(files, MAX_ATTACHMENTS - countRef.current);
      errors.forEach((e) => toast.error(e));
      if (paths.length) toast.error("Only images and PDFs can be pasted");
      countRef.current += attach.length;
      void Promise.all(attach.map(({ file, mediaType }) => readFile(file, mediaType)))
        .then(add)
        .catch(() => {
          countRef.current = Math.max(0, countRef.current - attach.length);
          toast.error("Couldn't read that file");
        });
    },
    [add]
  );

  /** Files from the picker or a drop, by path. */
  const attachPaths = useCallback(
    (paths: string[]) => {
      const mentions: string[] = [];
      const reads: Promise<ComposerAttachment | null>[] = [];
      let full = false;
      for (const path of paths) {
        if (!attachableType(path)) {
          mentions.push(mentionPath(path, projectRoot));
        } else if (countRef.current < MAX_ATTACHMENTS) {
          countRef.current += 1;
          const name = path.slice(path.lastIndexOf("/") + 1);
          reads.push(
            ChatReadAttachment(path)
              .then((img) => ({ id: newId(), name, mediaType: img.mediaType, data: img.data }))
              .catch((err) => {
                countRef.current -= 1;
                toast.error(errorText(err));
                return null;
              })
          );
        } else {
          full = true;
        }
      }
      if (full) toast.error(`Up to ${MAX_ATTACHMENTS} attachments per message`);
      if (mentions.length) insertText(mentions.join(" "));
      void Promise.all(reads).then((read) => add(read.filter((a): a is ComposerAttachment => !!a)));
    },
    [add, insertText, projectRoot]
  );

  /** Files from a DOM drop: paths go through attachPaths, images/PDFs read directly, other names mention inline. */
  const dropFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const attachable: File[] = [];
      const paths: string[] = [];
      const fallbackMentions: string[] = [];
      for (const file of files) {
        const fsPath = (file as File & { path?: string }).path;
        if (fsPath) {
          paths.push(fsPath);
          continue;
        }
        if (attachableType(file.name, file.type)) attachable.push(file);
        else if (file.name) fallbackMentions.push(`@${/\s/.test(file.name) ? `"${file.name}"` : file.name}`);
      }
      if (paths.length) attachPaths(paths);
      if (attachable.length) attachFiles(attachable);
      if (fallbackMentions.length) insertText(fallbackMentions.join(" "));
    },
    [attachPaths, attachFiles, insertText]
  );

  const pick = useCallback(() => {
    if (!inMacApp()) {
      void pickFilesInPage().then(dropFiles);
      return;
    }
    void ChatPickFiles()
      .then((paths) => {
        if (paths?.length) attachPaths(paths);
      })
      .catch((err) => toast.error(errorText(err)));
  }, [attachPaths, dropFiles]);

  return { attachments, setAttachments, add, remove, attachFiles, attachPaths, dropFiles, pick };
}

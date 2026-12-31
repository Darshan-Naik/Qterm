import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { editor as MonacoEditor } from "monaco-editor";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { OutlineNode } from "@/lib/fileOutline";
import { cn } from "@/lib/utils";
import { FileIcon } from "./FileIcon";
import { SymbolIcon } from "./SymbolIcon";
import { TrailFolder } from "./TrailFolder";
import { TrailPart } from "./TrailPart";
import type { FileCheckout } from "./useFileCheckout";
import { useFileOutline } from "./useFileOutline";

const SEPARATOR = <ChevronRight className="size-2.5 shrink-0 text-muted-foreground/70" aria-hidden />;

/**
 * The trail above a file: its folders, the file, and what the cursor is in.
 * Each part opens what stands beside it: the files of a folder, the functions
 * of a file.
 */
export function FileTrail({
  checkout,
  path,
  editor,
  serverReady,
  children,
}: {
  /** Null for a file in no project: its folders are only named. */
  checkout: FileCheckout | null;
  /** From the checkout, or absolute. */
  path: string;
  /** Null while the file is shown rendered: no cursor, so nothing it is in. */
  editor: MonacoEditor.IStandaloneCodeEditor | null;
  serverReady: number;
  /** What the view needs at the bar's end. */
  children?: ReactNode;
}) {
  const steps = useFileOutline(editor, path, serverReady);
  const names = path.split("/").filter(Boolean);
  const goTo = (node: OutlineNode) => {
    editor?.setPosition({ lineNumber: node.line, column: node.column });
    editor?.revealLineInCenter(node.line);
    editor?.focus();
  };
  return (
    <div className="flex h-[22px] shrink-0 items-center gap-2 bg-panel pl-3 pr-2 text-xs">
      <nav aria-label="File path" className="flex min-w-0 flex-1 items-center overflow-hidden">
        {names.map((name, i) => {
          const isFile = i === names.length - 1;
          const icon = isFile ? <FileIcon path={path} className="size-3" /> : undefined;
          return (
            <Fragment key={names.slice(0, i + 1).join("/")}>
              {i > 0 ? SEPARATOR : null}
              {checkout ? (
                <TrailPart label={name} icon={icon} last={isFile && steps.length === 0}>
                  <TrailFolder checkout={checkout.id} folder={names.slice(0, i).join("/")} current={path} />
                </TrailPart>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1 px-0.5 text-muted-foreground">
                  {icon}
                  <span className="truncate">{name}</span>
                </span>
              )}
            </Fragment>
          );
        })}
        {steps.map(({ node, siblings }, i) => (
          <Fragment key={`${node.name}:${node.line}`}>
            {SEPARATOR}
            <TrailPart
              label={node.name}
              icon={<SymbolIcon kind={node.kind} className="size-3" />}
              last={i === steps.length - 1}
            >
              {siblings.map((sibling) => (
                <DropdownMenuItem
                  key={`${sibling.name}:${sibling.line}`}
                  onSelect={() => goTo(sibling)}
                  className={cn(sibling === node && "font-medium text-primary")}
                >
                  <SymbolIcon kind={sibling.kind} />
                  <span className="min-w-0 flex-1 truncate">{sibling.name}</span>
                  <span className="text-meta tabular-nums text-muted-foreground">{sibling.line}</span>
                </DropdownMenuItem>
              ))}
            </TrailPart>
          </Fragment>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 text-meta text-muted-foreground empty:hidden [&_button]:h-[18px] [&_button_svg]:size-3">
        {children}
      </div>
    </div>
  );
}

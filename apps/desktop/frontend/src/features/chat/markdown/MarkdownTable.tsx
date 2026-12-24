import type { Tokens } from "marked";
import { cn } from "@/lib/utils";
import { MarkdownInline } from "./MarkdownInline";

const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;
const alignClass = (align: Tokens.TableCell["align"]) => ALIGN[align ?? "left"];

export function MarkdownTable({ token }: { token: Tokens.Table }) {
  return (
    <div className="my-2 overflow-x-auto rounded-md border border-border/60">
      <table className="w-full border-collapse text-[12.5px]">
        <thead className="border-b border-border/60 bg-muted/40">
          <tr>
            {token.header.map((cell, i) => (
              <th key={i} className={cn("px-3 py-1.5 font-medium text-foreground", alignClass(cell.align))}>
                <MarkdownInline tokens={cell.tokens} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/40">
          {token.rows.map((row, r) => (
            <tr key={r} className="hover:bg-muted/20">
              {row.map((cell, c) => (
                <td key={c} className={cn("px-3 py-1.5 align-top text-foreground/90", alignClass(cell.align))}>
                  <MarkdownInline tokens={cell.tokens} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

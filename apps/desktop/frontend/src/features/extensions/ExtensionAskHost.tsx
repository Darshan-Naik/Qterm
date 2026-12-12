import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { cn } from "@/lib/utils";
import { ResolveAppExtensionUIAsk } from "./api";
import { setExtensionAskHandler } from "./runtimeStore";

type MenuItem = {
  id?: string;
  label?: string;
  detail?: string;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
};

type OpenMenu = { requestId: string; items: MenuItem[]; title?: string; x: number; y: number };

const text = (v: unknown) => (typeof v === "string" ? v : "");

function answer(requestId: string, value: unknown) {
  void ResolveAppExtensionUIAsk(requestId, JSON.stringify(value ?? null));
}

/** Answers an extension's confirm, prompt and menu calls with the app's own dialogs. */
export default function ExtensionAskHost() {
  const [menu, setMenu] = useState<OpenMenu | null>(null);

  useEffect(() => {
    setExtensionAskHandler(({ requestId, action, params }) => {
      if (action === "confirm") {
        const title = text(params.title);
        void confirm({
          title: title || text(params.message),
          description: title ? text(params.message) : undefined,
          confirmLabel: text(params.ok) || undefined,
          cancelLabel: text(params.cancel) || undefined,
        }).then((ok) => answer(requestId, ok));
        return;
      }
      if (action === "prompt") {
        const title = text(params.title);
        void prompt({
          title: title || text(params.message),
          description: title ? text(params.message) : undefined,
          placeholder: text(params.placeholder) || undefined,
          defaultValue: text(params.value) || undefined,
        }).then((value) => answer(requestId, value));
        return;
      }
      if (action === "showMenu") {
        const items = (Array.isArray(params.items) ? params.items : [])
          .filter((item): item is MenuItem => !!item && typeof item === "object")
          .slice(0, 60);
        if (!items.some((item) => item.id && item.label)) {
          answer(requestId, null);
          return;
        }
        const x = typeof params.x === "number" ? params.x : window.innerWidth / 2;
        const y = typeof params.y === "number" ? params.y : window.innerHeight / 3;
        setMenu((prev) => {
          if (prev) answer(prev.requestId, null);
          return { requestId, items, title: text(params.title) || undefined, x, y };
        });
        return;
      }
      answer(requestId, null);
    });
    return () => setExtensionAskHandler(null);
  }, []);

  if (!menu) return null;

  const close = (id: string | null) => {
    answer(menu.requestId, id);
    setMenu(null);
  };

  return (
    <DropdownMenu open onOpenChange={(open) => !open && close(null)}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu.x, top: menu.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={2}>
        {menu.title ? <DropdownMenuLabel>{menu.title}</DropdownMenuLabel> : null}
        {menu.items.map((item, i) =>
          item.separator ? (
            <DropdownMenuSeparator key={`sep-${i}`} />
          ) : (
            <DropdownMenuItem
              key={item.id ?? i}
              disabled={item.disabled}
              className={cn(item.destructive && "text-destructive focus:text-destructive")}
              onSelect={() => close(item.id ?? null)}
            >
              <span className="flex size-3.5 shrink-0 items-center justify-center">
                {item.checked ? <Check className="size-3.5" /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.detail ? <span className="text-[11px] text-muted-foreground">{item.detail}</span> : null}
            </DropdownMenuItem>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

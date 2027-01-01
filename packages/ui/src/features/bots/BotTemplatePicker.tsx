import { Check, ChevronDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { BotFace } from "./BotFace";
import { BOT_TEMPLATES, type BotTemplate } from "./botTemplates";

type Props = {
  /** The template picked, by id. */
  value: string;
  onPick: (templateId: string) => void;
  className?: string;
};

function TemplateFace({ template, size }: { template: BotTemplate; size: number }) {
  if (template.icon) return <BotFace bot={{ name: template.name, icon: template.icon }} size={size} />;
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
      style={{ width: size, height: size }}
    >
      <Plus className="size-3" />
    </span>
  );
}

/** What a new bot starts from: each template by its face, its name and what it is for. */
export function BotTemplatePicker({ value, onPick, className }: Props) {
  const picked = BOT_TEMPLATES.find((t) => t.id === value) ?? BOT_TEMPLATES[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Start from"
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-lg border border-input/90 bg-background/60 px-2.5 text-left text-sm shadow-xs transition-colors hover:border-foreground/20 hover:bg-background/80 focus-ring",
          className
        )}
      >
        <TemplateFace template={picked} size={20} />
        <span className="min-w-0 flex-1 truncate">{picked.label}</span>
        <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-80 overflow-y-auto">
        {BOT_TEMPLATES.map((t) => (
          <DropdownMenuItem key={t.id} className="h-auto py-1" onSelect={() => onPick(t.id)}>
            <TemplateFace template={t} size={26} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{t.label}</span>
              {t.purpose ? (
                <span className="truncate text-meta text-muted-foreground" data-truncate-title={t.purpose}>
                  {t.purpose}
                </span>
              ) : null}
            </span>
            {t.id === picked.id ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

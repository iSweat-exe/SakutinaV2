import { LogOut, MicOff, ShieldX, Trash2, TriangleAlert, Zap, type IconComponent } from "runeicons-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Une teinte par sorte d'action (pas seulement la couleur : l'icône et le mot la portent aussi). Texte ≥ 4,5:1 dans les deux thèmes. */
const LOOK: Readonly<Record<string, { icon: IconComponent; className: string }>> = {
  Warn: { icon: TriangleAlert, className: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  Mute: { icon: MicOff, className: "bg-sky-500/15 text-sky-800 dark:text-sky-300" },
  Kick: { icon: LogOut, className: "bg-orange-500/15 text-orange-800 dark:text-orange-300" },
  Ban: { icon: ShieldX, className: "bg-red-500/15 text-red-800 dark:text-red-300" },
  Auto: { icon: Zap, className: "bg-teal-500/15 text-teal-800 dark:text-teal-300" },
  Purge: { icon: Trash2, className: "bg-slate-500/15 text-slate-800 dark:text-slate-300" },
};

/** Étiquette d'une action de modération : icône colorée + mot. */
export function ActionTag({ tag }: Readonly<{ tag: string }>) {
  const look = LOOK[tag];

  return (
    <Badge variant="secondary" className={cn("gap-1.5 border-transparent px-2 py-0.5", look?.className)}>
      {look ? <look.icon size={14} /> : null}
      {tag}
    </Badge>
  );
}

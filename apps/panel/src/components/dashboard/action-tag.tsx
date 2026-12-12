import { LogOut, MicOff, ShieldX, Trash2, TriangleAlert, Zap, type IconComponent } from "runeicons-react";
import { cn } from "@/lib/utils";

/** Une teinte par sorte d'action (pas seulement la couleur : l'icône et le mot la portent aussi). Texte ≥ 4,5:1 dans les deux thèmes. */
const LOOK: Readonly<Record<string, { icon: IconComponent; className: string }>> = {
  Warn: { icon: TriangleAlert, className: "text-amber-800 dark:text-amber-300" },
  Mute: { icon: MicOff, className: "text-sky-800 dark:text-sky-300" },
  Kick: { icon: LogOut, className: "text-orange-800 dark:text-orange-300" },
  Ban: { icon: ShieldX, className: "text-red-800 dark:text-red-300" },
  Auto: { icon: Zap, className: "text-teal-800 dark:text-teal-300" },
  Purge: { icon: Trash2, className: "text-slate-800 dark:text-slate-300" },
};

/** Action de modération : icône colorée + mot, sans capsule. */
export function ActionTag({ tag }: Readonly<{ tag: string }>) {
  const look = LOOK[tag];

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", look?.className)}>
      {look ? <look.icon size={14} /> : null}
      {tag}
    </span>
  );
}

import type { IconComponent } from "runeicons-react";
import { IconTile } from "./icon-tile";
import type { Tint } from "./tint";

export function Empty({
  icon,
  tint = "neutral",
  title,
  hint,
}: Readonly<{ icon: IconComponent; tint?: Tint; title: string; hint?: string }>) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <IconTile icon={icon} tint={tint} size="lg" />
      <p className="text-sm font-medium break-words">{title}</p>
      {hint ? <p className="text-xs break-words text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

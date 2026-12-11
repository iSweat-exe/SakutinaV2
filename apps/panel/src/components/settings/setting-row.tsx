import type { IconComponent } from "runeicons-react";
import { Section } from "@/components/kit/section";
import type { Tint } from "@/components/kit/tint";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** A group of settings: icon header, then divided rows (label and short hint left, control right). */
export function SettingGroup({
  title,
  icon,
  tint,
  description,
  children,
}: Readonly<{ title: string; icon?: IconComponent; tint?: Tint; description?: string; children: React.ReactNode }>) {
  return (
    <Section icon={icon} tint={tint} title={title} hint={description} flush>
      <div className="@container divide-y">{children}</div>
    </Section>
  );
}

export function SettingRow({
  label,
  hint,
  htmlFor,
  children,
  className,
}: Readonly<{ label: string; hint: React.ReactNode; htmlFor?: string; children: React.ReactNode; className?: string }>) {
  return (
    <div className={cn("grid gap-3 px-4 py-3 @lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] @lg:items-center @lg:gap-8", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Label htmlFor={htmlFor}>{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-3">{children}</div>
    </div>
  );
}

/** Un curseur avec sa valeur écrite à côté, pour une ligne de réglage. */
export function ValueText({ children }: Readonly<{ children: React.ReactNode }>) {
  return <span className="w-20 shrink-0 text-right text-sm font-medium tabular-nums">{children}</span>;
}

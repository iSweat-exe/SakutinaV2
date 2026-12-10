import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Un groupe de réglages : un titre, puis des lignes séparées (libellé et explication à gauche, contrôle à droite). */
export function SettingGroup({ title, description, children }: Readonly<{ title: string; description?: string; children: React.ReactNode }>) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <div className="divide-y">{children}</div>
    </Card>
  );
}

export function SettingRow({ label, hint, htmlFor, children, className }: Readonly<{ label: string; hint: React.ReactNode; htmlFor?: string; children: React.ReactNode; className?: string }>) {
  return (
    <div className={cn("grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] sm:items-center sm:gap-8", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Label htmlFor={htmlFor}>{label}</Label>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-3">{children}</div>
    </div>
  );
}

/** Un curseur avec sa valeur écrite à côté, pour une ligne de réglage. */
export function ValueText({ children }: Readonly<{ children: React.ReactNode }>) {
  return <span className="w-20 shrink-0 text-right text-sm font-medium tabular-nums">{children}</span>;
}

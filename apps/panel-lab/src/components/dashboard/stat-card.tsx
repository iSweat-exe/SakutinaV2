import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ComponentType } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Une carte de chiffre clé ; `change` est la variation en % face à la période précédente (null : rien à comparer). */
export function StatCard({
  icon: Icon,
  label,
  value,
  note,
  change,
}: Readonly<{ icon: ComponentType<{ className?: string }>; label: string; value: string; note: string; change?: number | null }>) {
  const Trend = change === undefined || change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription className="flex items-center gap-2">
          <Icon className="size-4" />
          {label}
        </CardDescription>
        <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums">{value}</CardTitle>
        {change !== undefined ? (
          <CardAction>
            <Badge variant="outline" className="gap-1 tabular-nums">
              <Trend />
              {change === null ? "New" : `${change > 0 ? "+" : ""}${change}%`}
            </Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <p className="px-6 text-sm text-muted-foreground">{note}</p>
    </Card>
  );
}

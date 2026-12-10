import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type Stat = Readonly<{
  label: string;
  value: string;
  note: string;
  /** Variation en % face à la période précédente ; `null` ou absent : rien à comparer, rien d'affiché. */
  change?: number | null;
}>;

/**
 * Les chiffres clés dans UNE bande (pas quatre cartes identiques) : un chiffre, son étiquette, une ligne de contexte.
 * La variation est écrite avec son signe, la couleur ne la porte pas seule.
 */
export function StatStrip({ stats }: Readonly<{ stats: ReadonlyArray<Stat> }>) {
  return (
    <Card className="grid gap-0 divide-y py-0 sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4 xl:divide-x">
      {stats.map((stat, index) => (
        <dl key={stat.label} className={cn("flex flex-col gap-1 p-5", index % 2 === 1 && "sm:border-l xl:border-l-0", index > 1 && "sm:border-t xl:border-t-0")}>
          <dt className="text-sm text-muted-foreground">{stat.label}</dt>
          <dd className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-semibold tracking-tight tabular-nums">{stat.value}</span>
            {stat.change === undefined || stat.change === null ? null : (
              <span className={cn("text-sm font-medium tabular-nums", stat.change > 0 && "text-success", stat.change < 0 && "text-danger", stat.change === 0 && "text-muted-foreground")}>
                {stat.change > 0 ? "+" : stat.change < 0 ? "−" : "±"}
                {Math.abs(stat.change)}%
              </span>
            )}
          </dd>
          <p className="text-sm text-muted-foreground">{stat.note}</p>
        </dl>
      ))}
    </Card>
  );
}

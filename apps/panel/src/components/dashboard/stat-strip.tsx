import { Card } from "@/components/ui/card";
import { CountUp } from "./count-up";
import { cn } from "@/lib/utils";

export type Stat = Readonly<{
  label: string;
  /** Le nombre brut : le chiffre affiché est animé puis écrit en abrégé (« 11.4K »). */
  value: number;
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
        <dl
          key={stat.label}
          className={cn(
            "flex flex-col gap-0.5 px-5 py-4",
            index % 2 === 1 && "sm:border-l xl:border-l-0",
            index > 1 && "sm:border-t xl:border-t-0",
          )}
        >
          <dt className="text-sm text-muted-foreground">{stat.label}</dt>
          <dd className="flex items-baseline gap-2">
            <CountUp value={stat.value} className="font-display text-2xl font-semibold tracking-tight tabular-nums" />
            {stat.change === undefined || stat.change === null ? null : (
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-sm font-medium tabular-nums",
                  stat.change > 0 && "text-success",
                  stat.change < 0 && "text-danger",
                  stat.change === 0 && "text-muted-foreground",
                )}
              >
                <Chevron direction={stat.change > 0 ? "up" : stat.change < 0 ? "down" : "flat"} />
                {stat.change > 0 ? "+" : stat.change < 0 ? "−" : "±"}
                {Math.abs(stat.change)}%<span className="sr-only">{stat.change > 0 ? "up" : stat.change < 0 ? "down" : "unchanged"}</span>
              </span>
            )}
          </dd>
          <p className="text-sm text-muted-foreground">{stat.note}</p>
        </dl>
      ))}
    </Card>
  );
}

/** Chevron plein (un triangle arrondi) : haut = hausse, bas = baisse, trait = stable. Hérite la couleur du texte. */
function Chevron({ direction }: Readonly<{ direction: "up" | "down" | "flat" }>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0" fill="currentColor">
      {direction === "up" ? <path d="M5.13 2.6a1 1 0 0 1 1.74 0l3.4 5.9A1 1 0 0 1 9.4 10H2.6a1 1 0 0 1-.87-1.5z" /> : null}
      {direction === "down" ? <path d="M5.13 9.4a1 1 0 0 0 1.74 0l3.4-5.9A1 1 0 0 0 9.4 2H2.6a1 1 0 0 0-.87 1.5z" /> : null}
      {direction === "flat" ? <rect x="2" y="5" width="8" height="2" rx="1" /> : null}
    </svg>
  );
}

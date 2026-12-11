export type Tint = "blue" | "teal" | "amber" | "violet" | "rose" | "green" | "neutral";

/** Full class strings so Tailwind can see them. `tile` = icon colour only, no background, `text` = coloured text, `dot` = status dot, `bar` = progress fill. */
export const TINT: Record<Tint, Readonly<{ tile: string; text: string; dot: string; bar: string; soft: string }>> = {
  blue: {
    tile: "text-tint-blue",
    text: "text-tint-blue",
    dot: "bg-tint-blue",
    bar: "bg-tint-blue",
    soft: "border-tint-blue/30 bg-tint-blue/10 text-tint-blue",
  },
  teal: {
    tile: "text-tint-teal",
    text: "text-tint-teal",
    dot: "bg-tint-teal",
    bar: "bg-tint-teal",
    soft: "border-tint-teal/30 bg-tint-teal/10 text-tint-teal",
  },
  amber: {
    tile: "text-tint-amber",
    text: "text-tint-amber",
    dot: "bg-tint-amber",
    bar: "bg-tint-amber",
    soft: "border-tint-amber/30 bg-tint-amber/10 text-tint-amber",
  },
  violet: {
    tile: "text-tint-violet",
    text: "text-tint-violet",
    dot: "bg-tint-violet",
    bar: "bg-tint-violet",
    soft: "border-tint-violet/30 bg-tint-violet/10 text-tint-violet",
  },
  rose: {
    tile: "text-tint-rose",
    text: "text-tint-rose",
    dot: "bg-tint-rose",
    bar: "bg-tint-rose",
    soft: "border-tint-rose/30 bg-tint-rose/10 text-tint-rose",
  },
  green: {
    tile: "text-tint-green",
    text: "text-tint-green",
    dot: "bg-tint-green",
    bar: "bg-tint-green",
    soft: "border-tint-green/30 bg-tint-green/10 text-tint-green",
  },
  neutral: {
    tile: "text-muted-foreground",
    text: "text-muted-foreground",
    dot: "bg-muted-foreground",
    bar: "bg-muted-foreground",
    soft: "border-border bg-muted text-muted-foreground",
  },
};

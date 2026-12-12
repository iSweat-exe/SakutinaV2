export type Tint = "blue" | "teal" | "amber" | "violet" | "rose" | "green" | "neutral";

/** Full class strings so Tailwind can see them. `tile` = icon colour only, no background, `text` = coloured text, `dot` = status dot, `bar` = progress fill. The colours on icons are what tells the menu groups and cards apart: they stay. */
export const TINT: Record<Tint, Readonly<{ tile: string; text: string; dot: string; bar: string }>> = {
  blue: {
    tile: "text-tint-blue",
    text: "text-tint-blue",
    dot: "bg-tint-blue",
    bar: "bg-tint-blue",
  },
  teal: {
    tile: "text-tint-teal",
    text: "text-tint-teal",
    dot: "bg-tint-teal",
    bar: "bg-tint-teal",
  },
  amber: {
    tile: "text-tint-amber",
    text: "text-tint-amber",
    dot: "bg-tint-amber",
    bar: "bg-tint-amber",
  },
  violet: {
    tile: "text-tint-violet",
    text: "text-tint-violet",
    dot: "bg-tint-violet",
    bar: "bg-tint-violet",
  },
  rose: {
    tile: "text-tint-rose",
    text: "text-tint-rose",
    dot: "bg-tint-rose",
    bar: "bg-tint-rose",
  },
  green: {
    tile: "text-tint-green",
    text: "text-tint-green",
    dot: "bg-tint-green",
    bar: "bg-tint-green",
  },
  neutral: {
    tile: "text-muted-foreground",
    text: "text-muted-foreground",
    dot: "bg-muted-foreground",
    bar: "bg-muted-foreground",
  },
};

/** The tints that carry a state: green (on, gain), amber (attention), rose (danger, loss). */
export const isStateTint = (tint: Tint) => tint === "green" || tint === "amber" || tint === "rose";

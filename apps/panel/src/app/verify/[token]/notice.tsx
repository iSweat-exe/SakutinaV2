import { ShieldCheck } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";

/** A full-page message: a link that no longer works, an outcome, an outage. */
export function Notice({ title, text }: Readonly<{ title: string; text: string }>) {
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4 py-24 text-center">
      <IconTile icon={ShieldCheck} tint="blue" size="lg" />
      <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

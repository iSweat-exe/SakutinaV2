import { IconTile } from "@/components/kit/icon-tile";
import { NAV } from "./nav";

/** Page title with its menu icon in the tint of its area. Dashboard keeps its own plain title. */
export function PageHeading({ title, actions }: Readonly<{ title: string; actions?: React.ReactNode }>) {
  const found = NAV.flatMap((group) => group.items.map((item) => ({ item, tint: group.tint }))).find(({ item }) => item.name === title);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {found ? <IconTile icon={found.item.icon} tint={found.tint} size="lg" /> : null}
      <h1 className="min-w-0 font-display text-xl font-semibold tracking-tight break-words sm:text-2xl">{title}</h1>
      {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

import { IconTile } from "@/components/kit/icon-tile";
import { NAV } from "./nav";

/** Page title with its menu icon in the tint of its area. Dashboard keeps its own plain title. */
export function PageHeading({ title, actions }: Readonly<{ title: string; actions?: React.ReactNode }>) {
  const found = NAV.flatMap((group) => group.items.map((item) => ({ item, tint: group.tint }))).find(({ item }) => item.name === title);

  return (
    <div className="flex items-center gap-3">
      {found ? <IconTile icon={found.item.icon} tint={found.tint} size="lg" /> : null}
      <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

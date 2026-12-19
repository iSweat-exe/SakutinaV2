"use client";

import Link from "next/link";
import { Eye, ShieldX, Star, CircleUser, Image as ImageIcon, Settings, type IconComponent } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { MODULE_IDS, type ModuleId, type Modules } from "@/lib/panel-db/modules/modules-schema";
import { useModules } from "./use-modules";
import { SwapLabel } from "@/components/kit/swap-label";

type ModuleDef = Readonly<{
  id: ModuleId;
  name: string;
  description: string;
  off: string;
  slug: string | null;
  icon: IconComponent;
  tint: Tint;
}>;

const MODULES: ReadonlyArray<ModuleDef> = [
  {
    id: "antiraid",
    name: "Anti-Raid",
    description: "Spots join bursts, locks down.",
    off: "Joins not watched.",
    slug: "anti-raid",
    icon: ShieldX,
    tint: "rose",
  },
  {
    id: "casino",
    name: "Casino",
    description: "Seven games, paid in server coins.",
    off: "All games closed.",
    slug: "casino",
    icon: Star,
    tint: "amber",
  },
  {
    id: "phaethon",
    name: "Phaethon",
    description: "Flags suspicious accounts.",
    off: "Watchlist hidden.",
    slug: "phaethon",
    icon: Eye,
    tint: "violet",
  },
  {
    id: "profiling",
    name: "Profiling",
    description: "Member profiles and activity.",
    off: "Profiles hidden.",
    slug: "profiling",
    icon: CircleUser,
    tint: "blue",
  },
  {
    id: "nsfw",
    name: "NSFW images",
    description: "Adult images, age-restricted channels only.",
    off: "/nsfw refuses.",
    slug: null,
    icon: ImageIcon,
    tint: "neutral",
  },
];

export function ModulesView({ guildId, modules: initial }: Readonly<{ guildId: string; modules: Modules }>) {
  const { modules, toggle, error, pending } = useModules(guildId, initial);
  const count = MODULE_IDS.filter((id) => modules[id]).length;

  return (
    <>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Status tint={count > 0 ? "green" : "neutral"} dot>
          {count} of {MODULE_IDS.length} on
        </Status>
        <span>Changes apply in seconds.</span>
      </div>
      <p role="status" className="min-h-5 text-sm text-danger">
        {error}
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {MODULES.map((module) => {
          const on = modules[module.id];

          return (
            <div key={module.id} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
              <div className="flex items-center gap-3">
                <IconTile icon={module.icon} tint={on ? module.tint : "neutral"} size="lg" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2 font-semibold">
                    {module.name}
                    {module.id === "nsfw" ? <Status tint="rose">18+</Status> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">{module.description}</span>
                </div>
                <Switch aria-label={module.name} checked={on} disabled={pending} onCheckedChange={(next) => toggle(module.id, next)} />
              </div>
              <div className="mt-auto flex items-center justify-between border-t pt-3">
                <Status tint={on ? "green" : "neutral"} dot>
                  <SwapLabel active={!on} idle="On" busy={`Off · ${module.off}`} className="justify-items-start" />
                </Status>
                {module.slug ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/servers/${guildId}/${module.slug}`}>
                      <Settings size={14} /> Configure
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

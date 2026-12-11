"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { MODULE_IDS, type ModuleId, type Modules } from "@/lib/panel-db/modules/modules-schema";
import { useModules } from "./use-modules";

type ModuleDef = Readonly<{ id: ModuleId; name: string; description: string; off: string; slug: string | null }>;

const MODULES: ReadonlyArray<ModuleDef> = [
  { id: "antiraid", name: "Anti-Raid", description: "Detects coordinated joins and locks the server down before members are affected.", off: "Joins are no longer watched. Lockdown stays available.", slug: "anti-raid" },
  { id: "casino", name: "Casino", description: "Slots, blackjack, roulette, coinflip, dice, wheel and plinko, paid in server coins.", off: "Every game is closed; each keeps its own setting.", slug: "casino" },
  { id: "phaethon", name: "Phaethon", description: "Flags suspicious accounts and queues them for your review.", off: "No alerts and the watchlist is hidden; metadata is still collected.", slug: "phaethon" },
  { id: "profiling", name: "Profiling", description: "Member profiles with messages, voice time and activity over time.", off: "Member profiles are hidden in this panel.", slug: "profiling" },
  { id: "nsfw", name: "NSFW images", description: "Adult images from /nsfw neko and /nsfw waifu. Off by default; answers only in age-restricted channels.", off: "/nsfw refuses everywhere. When on, it still only answers in age-restricted channels.", slug: null },
];

export function ModulesView({ guildId, modules: initial }: Readonly<{ guildId: string; modules: Modules }>) {
  const { modules, toggle, error, pending } = useModules(guildId, initial);
  const count = MODULE_IDS.filter((id) => modules[id]).length;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {count} of {MODULE_IDS.length} modules on. Changes apply within seconds and are logged under your name.
      </p>
      {error ? (
        <p role="status" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {MODULES.map((module) => {
          const on = modules[module.id];

          return (
            <Card key={module.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {module.name}
                  {module.id === "nsfw" ? <Badge variant="outline">18+</Badge> : null}
                </CardTitle>
                <CardDescription>{module.description}</CardDescription>
              </CardHeader>
              <div className="flex flex-1 flex-col justify-between gap-4 px-6">
                <p className="text-sm text-muted-foreground">{on ? "On." : `Off: ${module.off}`}</p>
                <div className="flex items-center justify-between">
                  <Switch aria-label={module.name} checked={on} disabled={pending} onCheckedChange={(next) => toggle(module.id, next)} />
                  {module.slug ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/servers/${guildId}/${module.slug}`}>Configure</Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

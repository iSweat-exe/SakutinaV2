"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toggleModule } from "@/app/servers/[guildId]/modules/actions";
import { MODULE_IDS, type ModuleId, type Modules } from "@/lib/panel-db/modules/modules-schema";
import { Section, Switch, Tag, Tile, useToast, type IconName } from "@/v2";

const MODULES: ReadonlyArray<{ id: ModuleId; name: string; icon: IconName; desc: string; off: string; page: string | null }> = [
  {
    id: "antiraid",
    name: "Anti-Raid",
    icon: "shield",
    desc: "Spots join bursts, locks down.",
    off: "Joins not watched.",
    page: "anti-raid",
  },
  { id: "casino", name: "Casino", icon: "dice", desc: "Seven games, paid in server coins.", off: "All games closed.", page: "casino" },
  { id: "phaethon", name: "Phaethon", icon: "eye", desc: "Flags suspicious accounts.", off: "Watchlist hidden.", page: "phaethon" },
  { id: "profiling", name: "Profiling", icon: "user", desc: "Member profiles and activity.", off: "Profiles hidden.", page: "profiling" },
  {
    id: "nsfw",
    name: "NSFW images (18+)",
    icon: "message",
    desc: "Adult images, age-restricted channels only.",
    off: "/nsfw refuses.",
    page: null,
  },
];

/** Switches move at once, then follow what the database saved (or go back with a message); every change can be undone from its toast. */
export function ModuleSwitches({ guildId, initial }: Readonly<{ guildId: string; initial: Modules }>) {
  const router = useRouter();
  const toast = useToast();
  const [modules, setModules] = useState(initial);
  const onCount = MODULE_IDS.filter((id) => modules[id]).length;

  const flip = (id: ModuleId, name: string, enabled: boolean) => {
    const before = modules;
    setModules({ ...modules, [id]: enabled });
    void toggleModule(guildId, id, enabled).then((result) => {
      if (!result.ok) {
        setModules(before);
        toast.bad(result.error === "forbidden" ? "You no longer manage this server" : `Could not turn ${name} ${enabled ? "on" : "off"}`, {
          key: `mod-${id}`,
        });
        return;
      }
      setModules(result.modules);
      const say = enabled ? toast.ok : id === "antiraid" ? toast.bad : id === "phaethon" ? toast.warn : toast.info;
      say(`${name} turned ${enabled ? "on" : "off"}`, { key: `mod-${id}`, undo: () => flip(id, name, !enabled) });
      router.refresh();
    });
  };

  return (
    <Section
      title="Modules"
      caption="Switch a feature off to close it on this server."
      aside={
        <span className="when" style={{ paddingTop: 6 }}>
          {onCount} of {MODULE_IDS.length} on
        </span>
      }
    >
      <div className="mods">
        {MODULES.map((m) => (
          <div className="mod" key={m.id}>
            <Tile icon={m.icon} accent={modules[m.id]} />
            <span className="grow">
              <b>{m.name}</b>
              <small>{modules[m.id] ? m.desc : `Off · ${m.off}`}</small>
            </span>
            {m.page && (
              <Link href={`/servers/${guildId}/${m.page}`} className="cfg">
                Configure
              </Link>
            )}
            {m.id === "nsfw" && <Tag tone="bad">18+</Tag>}
            <Switch checked={modules[m.id]} label={m.name} onChange={(next) => flip(m.id, m.name, next)} />
          </div>
        ))}
      </div>
    </Section>
  );
}

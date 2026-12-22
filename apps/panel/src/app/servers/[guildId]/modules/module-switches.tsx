"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toggleModule } from "@/app/servers/[guildId]/modules/actions";
import { MODULE_IDS, type ModuleId, type Modules } from "@/lib/panel-db/modules/modules-schema";
import { Icon, PageHeader, SaveStatus, Switch, Tag, Tile, useToast, type IconName, type SaveState } from "@/v2";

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
    name: "NSFW images",
    icon: "message",
    desc: "Adult images, age-restricted channels only.",
    off: "/nsfw refuses.",
    page: null,
  },
];

/** Switches move at once, then follow what the database saved (or go back with a message); every change can be undone from its toast. */
export function ModuleSwitches({ guildId, serverName, initial }: Readonly<{ guildId: string; serverName: string; initial: Modules }>) {
  const router = useRouter();
  const toast = useToast();
  const [modules, setModules] = useState(initial);
  const [saving, setSaving] = useState(0);
  const [failed, setFailed] = useState(false);
  const state: SaveState = saving > 0 ? "saving" : failed ? "error" : "saved";
  const onCount = MODULE_IDS.filter((id) => modules[id]).length;

  const flip = (id: ModuleId, name: string, enabled: boolean) => {
    const before = modules;
    setModules({ ...modules, [id]: enabled });
    setSaving((n) => n + 1);
    void toggleModule(guildId, id, enabled).then((result) => {
      setSaving((n) => n - 1);
      setFailed(!result.ok);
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
    <>
      <PageHeader title="Modules" description={`${serverName} · ${onCount} of ${MODULE_IDS.length} on · Changes apply in seconds`}>
        <SaveStatus state={state} />
      </PageHeader>
      <section className="mdl" aria-label="Modules">
        {MODULES.map((m) => (
          <div className={`mdr${modules[m.id] ? "" : " off"}`} key={m.id}>
            <Tile icon={m.icon} accent={modules[m.id]} />
            <span className="grow">
              <b>
                {m.name}
                {m.id === "nsfw" && <Tag tone="warn">18+</Tag>}
              </b>
              <small>{modules[m.id] ? m.desc : m.off}</small>
            </span>
            <span className="mds">
              <i />
              {modules[m.id] ? "On" : "Off"}
            </span>
            {m.page ? (
              <Link href={`/servers/${guildId}/${m.page}`} className="mdc">
                Configure <Icon name="right" />
              </Link>
            ) : (
              <span className="mdc none" aria-hidden="true" />
            )}
            <Switch checked={modules[m.id]} label={m.name} onChange={(next) => flip(m.id, m.name, next)} />
          </div>
        ))}
      </section>
    </>
  );
}

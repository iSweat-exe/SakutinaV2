"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveAdminPermissions } from "@/app/dev/permissions/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { AREA_INFO, type Area, type Level } from "@/lib/panel-db/permissions/areas";
import { levelOf, permissionList, type ManagedAdmin, type SupremePermissions } from "@/lib/panel-db/permissions/permissions-schema";
import { Dropdown, EmptyState, Section, Status, Switch, useToast } from "@/v2";

const LEVEL_LABEL: Readonly<Record<Level, string>> = { none: "No access", view: "View only", manage: "View and change" };
const LEVELS = (["none", "view", "manage"] as const).map((value) => ({ value, label: LEVEL_LABEL[value] }));

const ERRORS = {
  forbidden: "Only the panel's supreme administrator can change permissions.",
  invalid: "That change was refused.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

/** The supreme administrator's editor: pick a server, then give or take away each area of the panel, administrator by administrator. */
export function PermissionsView({ initial }: Readonly<{ initial: SupremePermissions }>) {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState(initial);
  const [savingId, setSavingId] = useState<string | null>(null);

  async function save(admin: ManagedAdmin, next: ReadonlyArray<string> | null, quiet?: boolean) {
    if (!data.guildId) return;
    const name = admin.name ?? `Member …${admin.discordId.slice(-6)}`;
    const before = admin.permissions;
    setSavingId(admin.discordId);
    const result = await saveAdminPermissions(data.guildId, admin.discordId, next);
    setSavingId(null);
    if (!result.ok) {
      toast.bad(ERRORS[result.error]);
      return;
    }
    setData(result.data);
    if (!quiet) {
      const updated = result.data.admins.find((a) => a.discordId === admin.discordId) ?? admin;
      toast.ok(`Permissions saved for ${name}`, { key: `perm-${admin.discordId}`, undo: () => void save(updated, before, true) });
    }
  }

  return (
    <Section
      title="Panel permissions"
      caption="By default every administrator of a server has access to the whole panel. Restrict one to give only some areas."
      aside={
        <Dropdown
          label="Server"
          placeholder="Choose a server"
          value={data.guildId}
          onChange={(id) => router.push(`/v2/dev/permissions?guild=${id}`)}
          options={data.guilds.map((guild) => ({ value: guild.id, label: guild.name ?? `Server ${guild.id}` }))}
        />
      }
    >
      {!data.guildId ? (
        <EmptyState icon="lock" title="Choose a server" hint="Permissions are set per server and per administrator." />
      ) : data.admins.length === 0 ? (
        <EmptyState icon="lock" title="No administrator found" hint="The bot has not synced this server's managers yet." />
      ) : (
        <div className="dv-list">
          {data.admins.map((admin) => (
            <AdminRow key={admin.discordId} admin={admin} areas={data.areas} saving={savingId === admin.discordId} onSave={save} />
          ))}
        </div>
      )}
    </Section>
  );
}

function AdminRow({
  admin,
  areas,
  saving,
  onSave,
}: Readonly<{
  admin: ManagedAdmin;
  areas: ReadonlyArray<Area>;
  saving: boolean;
  onSave: (admin: ManagedAdmin, permissions: ReadonlyArray<string> | null) => Promise<void>;
}>) {
  const restricted = admin.permissions !== null;
  const levels = Object.fromEntries(areas.map((area) => [area, levelOf(admin.permissions, area)])) as Record<Area, Level>;
  const name = admin.name ?? `Member …${admin.discordId.slice(-6)}`;
  const picture = memberAvatarUrl(admin.discordId, admin.avatar);

  return (
    <div className="dv-who-row">
      <div className="dv-who-head">
        <span className="dv-who">
          <span className="av">
            {/* eslint-disable-next-line @next/next/no-img-element -- a Discord CDN picture of unknown size */}
            {picture ? <img src={picture} alt="" /> : name.slice(0, 2).toUpperCase()}
          </span>
          <span>
            <b>{name}</b>
            <small>{admin.discordId}</small>
          </span>
        </span>
        <div className="dv-ctl">
          <span>{admin.role === "owner" ? "Server owner" : "Administrator"}</span>
          {admin.supreme ? (
            <Status>Supreme administrator · always full access</Status>
          ) : (
            <>
              <Switch
                label={`Restrict ${name}`}
                checked={restricted}
                disabled={saving}
                onChange={(on) => void onSave(admin, on ? permissionList(levels) : null)}
              />
              <b>{restricted ? "Restricted" : "Full access"}</b>
            </>
          )}
        </div>
      </div>
      {restricted && !admin.supreme && (
        <div className="dv-areas">
          {areas.map((area) => (
            <div className="dv-area" key={area}>
              <h3>{AREA_INFO[area]?.label ?? area}</h3>
              <p>{AREA_INFO[area]?.pages}</p>
              <Dropdown
                small
                disabled={saving}
                label={`${AREA_INFO[area]?.label ?? area} for ${name}`}
                value={levels[area]}
                options={LEVELS}
                onChange={(level) => void onSave(admin, permissionList({ ...levels, [area]: level }))}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

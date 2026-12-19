"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Lock, ShieldCheck } from "runeicons-react";
import { saveAdminPermissions } from "@/app/dev/permissions/actions";
import { Person } from "@/components/dashboard/person";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { Status } from "@/components/kit/status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { AREA_INFO, type Area, type Level } from "@/lib/panel-db/permissions/areas";
import { levelOf, permissionList, type ManagedAdmin, type SupremePermissions } from "@/lib/panel-db/permissions/permissions-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const LEVEL_LABEL: Readonly<Record<Level, string>> = { none: "No access", view: "View only", manage: "View and change" };

const ERRORS = {
  forbidden: "Only the panel's supreme administrator can change permissions.",
  invalid: "That change was refused.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

/** The supreme administrator's editor: pick a server, then give or take away each area of the panel, administrator by administrator. */
export function PermissionsView({ initial }: Readonly<{ initial: SupremePermissions }>) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [, start] = useTransition();

  function save(discordId: string, permissions: ReadonlyArray<string> | null) {
    if (!data.guildId) {
      return;
    }

    const guildId = data.guildId;
    setError(null);
    setSavingId(discordId);
    start(async () => {
      const result = await saveAdminPermissions(guildId, discordId, permissions);

      if (result.ok) {
        setData(result.data);
      } else {
        setError(ERRORS[result.error]);
      }

      setSavingId(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Section
        icon={ShieldCheck}
        tint="violet"
        title="Panel permissions"
        hint="By default every administrator of a server has access to the whole panel. Restrict one to give only some areas."
        action={
          <Select value={data.guildId ?? ""} onValueChange={(value) => router.push(`/dev/permissions?guild=${value}`)}>
            <SelectTrigger className="h-8 w-56" aria-label="Server">
              <SelectValue placeholder="Choose a server" />
            </SelectTrigger>
            <SelectContent>
              {data.guilds.map((guild) => (
                <SelectItem key={guild.id} value={guild.id}>
                  {guild.name ?? `Server ${guild.id}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
        flush
      >
        {error ? (
          <p role="status" className="border-b px-4 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {!data.guildId ? (
          <Empty icon={Lock} tint="violet" title="Choose a server" hint="Permissions are set per server and per administrator." />
        ) : data.admins.length === 0 ? (
          <Empty icon={Lock} tint="violet" title="No administrator found" hint="The bot has not synced this server's managers yet." />
        ) : (
          <ul className="divide-y">
            {data.admins.map((admin) => (
              <AdminRow
                key={`${admin.discordId}:${JSON.stringify(admin.permissions)}`}
                admin={admin}
                areas={data.areas}
                saving={savingId === admin.discordId}
                onSave={save}
              />
            ))}
          </ul>
        )}
      </Section>
    </div>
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
  onSave: (discordId: string, permissions: ReadonlyArray<string> | null) => void;
}>) {
  const [restricted, setRestricted] = useState(admin.permissions !== null);
  const [levels, setLevels] = useState<Readonly<Record<Area, Level>>>(
    () => Object.fromEntries(areas.map((area) => [area, levelOf(admin.permissions, area)])) as Record<Area, Level>,
  );
  // The database stores the list sorted: compare sorted lists so an untouched row is not "unsaved".
  const sorted = (list: ReadonlyArray<string> | null) => JSON.stringify(list === null ? null : [...list].sort());
  const saved = sorted(admin.permissions);
  const current = sorted(restricted ? permissionList(levels) : null);
  const name = admin.name ?? `Member …${admin.discordId.slice(-6)}`;

  return (
    <li className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <Person name={name} avatarUrl={memberAvatarUrl(admin.discordId, admin.avatar)} className="flex-1">
          <span className="text-xs text-muted-foreground">{admin.discordId}</span>
        </Person>
        <Status tint="neutral">{admin.role === "owner" ? "Server owner" : "Administrator"}</Status>
        {admin.supreme ? (
          <Status tint="violet" dot>
            Supreme administrator · always full access
          </Status>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <Switch aria-label={`Restrict ${name}`} checked={restricted} onCheckedChange={setRestricted} />
            {restricted ? "Restricted" : "Full access"}
          </label>
        )}
      </div>
      {restricted && !admin.supreme ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {areas.map((area) => (
            <div key={area} className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-3">
              <span className="text-sm font-medium">{AREA_INFO[area]?.label ?? area}</span>
              <span className="text-xs text-muted-foreground">{AREA_INFO[area]?.pages}</span>
              <Select value={levels[area]} onValueChange={(value) => setLevels({ ...levels, [area]: value as Level })}>
                <SelectTrigger className="h-8" aria-label={`${AREA_INFO[area]?.label ?? area} for ${name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["none", "view", "manage"] as const).map((level) => (
                    <SelectItem key={level} value={level}>
                      {LEVEL_LABEL[level]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      ) : null}
      {admin.supreme || current === saved ? null : (
        <div className="flex items-center gap-2">
          <Button size="sm" disabled={saving} onClick={() => onSave(admin.discordId, restricted ? permissionList(levels) : null)}>
            <SwapLabel active={saving} idle="Save" busy="Saving…" />
          </Button>
          <span className="text-xs text-muted-foreground">Unsaved changes</span>
        </div>
      )}
    </li>
  );
}

"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EVENT_CHANNEL } from "@/lib/automation/graph";
import type { Channel, Role } from "@/lib/panel-db/tools/tools-schema";

const ANY = "__any__";

/** A text-channel drop-down. `allowEvent` adds "the channel of the message"; `allowAny` adds an entry that means no restriction (`null`). */
export function ChannelPicker({
  label,
  value,
  channels,
  allowEvent,
  anyLabel,
  onChange,
}: Readonly<{
  label: string;
  value: string | null;
  channels: readonly Channel[];
  allowEvent?: boolean;
  anyLabel?: string;
  onChange: (id: string | null) => void;
}>) {
  const known = value === null || value === EVENT_CHANNEL || channels.some((channel) => channel.id === value);

  return (
    <Select value={value ?? (anyLabel ? ANY : "")} onValueChange={(next) => onChange(next === ANY ? null : next)}>
      <SelectTrigger aria-label={label} className="w-full">
        <SelectValue placeholder="Pick a channel" />
      </SelectTrigger>
      <SelectContent>
        {anyLabel ? <SelectItem value={ANY}>{anyLabel}</SelectItem> : null}
        {allowEvent ? <SelectItem value={EVENT_CHANNEL}>The channel of the message</SelectItem> : null}
        {channels.map((channel) => (
          <SelectItem key={channel.id} value={channel.id}>
            #{channel.name}
          </SelectItem>
        ))}
        {known ? null : <SelectItem value={value}>Unknown channel (deleted?)</SelectItem>}
      </SelectContent>
    </Select>
  );
}

/** A role drop-down. With `assignableOnly`, only the roles the bot can give are offered (plus the one already chosen). */
export function RolePicker({
  label,
  value,
  roles,
  assignableOnly,
  onChange,
}: Readonly<{ label: string; value: string | null; roles: readonly Role[]; assignableOnly?: boolean; onChange: (id: string) => void }>) {
  const offered = roles.filter((role) => !assignableOnly || role.assignable || role.id === value);
  const known = value === null || roles.some((role) => role.id === value);

  return (
    <Select value={value ?? ""} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full">
        <SelectValue placeholder="Pick a role" />
      </SelectTrigger>
      <SelectContent>
        {offered.map((role) => (
          <SelectItem key={role.id} value={role.id}>
            {role.name}
          </SelectItem>
        ))}
        {known ? null : <SelectItem value={value}>Unknown role (deleted?)</SelectItem>}
      </SelectContent>
    </Select>
  );
}

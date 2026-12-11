"use client";

import { SettingRow } from "@/components/settings/setting-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type ChannelOption = Readonly<{ id: string; name: string; category?: string | null }>;

const NONE = "__none__";

/** A text-channel picker for a setting row; `null` means no channel. */
export function ChannelSelect({
  id,
  label,
  hint,
  value,
  channels,
  disabled,
  required,
  onChange,
}: Readonly<{
  id: string;
  label: string;
  hint: React.ReactNode;
  value: string | null;
  channels: ReadonlyArray<ChannelOption>;
  disabled?: boolean;
  required?: boolean;
  onChange: (id: string | null) => void;
}>) {
  return (
    <SettingRow
      label={label}
      htmlFor={id}
      hint={required && value === null ? <span className="text-danger">Choose a channel first. {hint}</span> : hint}
    >
      <Select value={value ?? NONE} disabled={disabled} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>None</SelectItem>
          {channels.map((channel) => (
            <SelectItem key={channel.id} value={channel.id}>
              #{channel.name}
              {channel.category ? ` · ${channel.category}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

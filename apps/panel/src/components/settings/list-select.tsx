"use client";

import { SettingRow } from "@/components/settings/setting-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NONE = "__none__";

/** A setting row with a drop-down over a list of named entries; `null` means none. */
export function ListSelect({
  id,
  label,
  hint,
  value,
  options,
  noneLabel = "None",
  onChange,
}: Readonly<{
  id: string;
  label: string;
  hint: React.ReactNode;
  value: string | null;
  options: ReadonlyArray<Readonly<{ id: string; name: string }>>;
  noneLabel?: string;
  onChange: (id: string | null) => void;
}>) {
  return (
    <SettingRow label={label} htmlFor={id} hint={hint}>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

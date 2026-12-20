"use client";

import { Dropdown } from "./primitives";

export interface ChannelOption {
  id: string;
  name: string;
  category?: string | null;
}

const NONE = "__none__";

/** A text-channel picker; `null` means no channel. */
export function ChannelDropdown({
  label,
  value,
  channels,
  disabled,
  invalid,
  onChange,
}: Readonly<{
  label: string;
  value: string | null;
  channels: ReadonlyArray<ChannelOption>;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (id: string | null) => void;
}>) {
  return (
    <Dropdown
      label={label}
      value={value ?? NONE}
      disabled={disabled}
      invalid={invalid}
      onChange={(next) => onChange(next === NONE ? null : next)}
      options={[
        { value: NONE, label: "None" },
        ...channels.map((item) => ({ value: item.id, label: `#${item.name}`, hint: item.category ?? undefined })),
      ]}
    />
  );
}

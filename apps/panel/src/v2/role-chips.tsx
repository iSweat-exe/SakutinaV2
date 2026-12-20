"use client";

import type { Role } from "@/lib/panel-db/tools/tools-schema";

/** Pick several roles: each is a toggle chip with its colour. `assignableOnly` hides the roles the bot cannot give. */
export function RoleChips({
  roles,
  value,
  onChange,
  assignableOnly,
  max,
  label,
}: Readonly<{
  roles: readonly Role[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  assignableOnly?: boolean;
  max?: number;
  label: string;
}>) {
  const offered = roles.filter((role) => !assignableOnly || role.assignable || value.includes(role.id));

  if (offered.length === 0) {
    return <p className="when">The bot sees no role it can use here yet. It refreshes within a few minutes.</p>;
  }

  return (
    <div className="chps" role="group" aria-label={label}>
      {offered.map((role) => {
        const on = value.includes(role.id);
        return (
          <button
            key={role.id}
            type="button"
            className="chp"
            aria-pressed={on}
            disabled={!on && max !== undefined && value.length >= max}
            onClick={() => onChange(on ? value.filter((id) => id !== role.id) : [...value, role.id])}
          >
            <i aria-hidden="true" style={{ background: role.color ? `#${role.color.toString(16).padStart(6, "0")}` : "transparent" }} />
            <span title={role.name}>{role.name}</span>
          </button>
        );
      })}
    </div>
  );
}

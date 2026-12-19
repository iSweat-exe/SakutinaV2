"use client";

import type { Role } from "@/lib/panel-db/tools/tools-schema";
import { cn } from "@/lib/utils";

/** Pick several roles: each is a toggle button showing its colour. Roles the bot cannot give are not offered when `assignableOnly`. */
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
    return <p className="text-xs text-muted-foreground">The bot sees no role it can use here yet. It refreshes within a few minutes.</p>;
  }

  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-1 flex-wrap justify-start gap-1.5 @lg:justify-end">
      {offered.map((role) => {
        const on = value.includes(role.id);

        return (
          <button
            key={role.id}
            type="button"
            aria-pressed={on}
            disabled={!on && max !== undefined && value.length >= max}
            onClick={() => onChange(on ? value.filter((id) => id !== role.id) : [...value, role.id])}
            className={cn(
              "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full pointer-coarse:min-h-10 border px-3 text-xs transition-colors disabled:opacity-40",
              on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full border"
              style={{ backgroundColor: role.color ? `#${role.color.toString(16).padStart(6, "0")}` : "transparent" }}
            />
            <span className="min-w-0 truncate" title={role.name}>
              {role.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

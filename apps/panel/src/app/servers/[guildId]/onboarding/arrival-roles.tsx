"use client";

import { useState } from "react";
import type { Role } from "@/lib/panel-db/tools/tools-schema";
import { Icon, useToast } from "@/v2";

const MAX = 5;

/** The roles given on arrival as removable chips, plus a menu of those the bot can give. */
export function ArrivalRoles({
  roles,
  value,
  onChange,
}: Readonly<{ roles: readonly Role[]; value: readonly string[]; onChange: (next: (current: string[]) => string[]) => void }>) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const offered = roles.filter((role) => role.assignable || value.includes(role.id));
  const nameOf = (id: string) => roles.find((role) => role.id === id)?.name ?? "Unknown role";

  const toggle = (id: string) =>
    onChange((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, MAX)));

  const remove = (id: string) => {
    onChange((current) => current.filter((item) => item !== id));
    toast.info(`${nameOf(id)} removed from arrival roles`, {
      key: `role-${id}`,
      undo: () => onChange((current) => (current.includes(id) ? current : [...current, id].slice(0, MAX))),
    });
  };

  if (offered.length === 0) {
    return <p className="when">The bot sees no role it can use here yet. It refreshes within a few minutes.</p>;
  }

  return (
    <div className="obchips" onKeyDown={(event) => event.key === "Escape" && setOpen(false)}>
      {value.map((id) => (
        <span className="obchip" key={id}>
          {nameOf(id)}
          <button type="button" aria-label={`Remove ${nameOf(id)}`} onClick={() => remove(id)}>
            <Icon name="x" />
          </button>
        </span>
      ))}
      <span className="obrm">
        <button
          type="button"
          className="obadd"
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={value.length >= MAX}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="plus" />
          Add role
        </button>
        {open && (
          <>
            <button type="button" className="menu-bd" aria-label="Close" tabIndex={-1} onClick={() => setOpen(false)} />
            <div className="ddm" role="listbox" aria-label="Roles">
              {offered.map((role) => {
                const selected = value.includes(role.id);
                return (
                  <button
                    key={role.id}
                    type="button"
                    className="opt"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      toggle(role.id);
                      setOpen(false);
                    }}
                  >
                    <span className="grow">
                      <b>{role.name}</b>
                    </span>
                    {selected && <Icon name="check" className="tick" />}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </span>
    </div>
  );
}

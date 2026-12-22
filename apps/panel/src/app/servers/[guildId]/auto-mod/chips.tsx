"use client";

import { Dropdown, Icon } from "@/v2";

export type Named = Readonly<{ id: string; name: string }>;

/** The chosen roles or channels as removable chips, followed by a list to add another. */
export function Chips({
  items,
  value,
  add,
  onAdd,
  onRemove,
}: Readonly<{
  items: readonly Named[];
  value: readonly string[];
  add: string;
  onAdd: (item: Named) => void;
  onRemove: (item: Named) => void;
}>) {
  const chosen = items.filter((item) => value.includes(item.id));
  const left = items.filter((item) => !value.includes(item.id));

  return (
    <div className="chps">
      {chosen.map((item) => (
        <span key={item.id} className="chp">
          {item.name}
          <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item)}>
            <Icon name="x" />
          </button>
        </span>
      ))}
      <div className="nxdd">
        <Dropdown
          label={add}
          placeholder={add}
          value={null}
          disabled={left.length === 0}
          onChange={(id) => {
            const item = left.find((candidate) => candidate.id === id);

            if (item) onAdd(item);
          }}
          options={left.map((item) => ({ value: item.id, label: item.name }))}
        />
      </div>
    </div>
  );
}

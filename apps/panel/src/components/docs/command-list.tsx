"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { CommandGroup } from "@/content/docs/commands";
import { Icon } from "@/v2/icon";
import { CopyChip } from "./copy-chip";

function Filtered({ groups, initial }: Readonly<{ groups: readonly CommandGroup[]; initial: string }>) {
  const [query, setQuery] = useState(initial);
  const [category, setCategory] = useState("all");
  const needle = query.trim().toLowerCase();
  const shown = groups
    .filter((group) => category === "all" || group.id === category)
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => !needle || `${row.chips.join(" ")} ${row.text}`.toLowerCase().includes(needle)),
    }))
    .filter((group) => group.rows.length > 0);
  const count = shown.reduce((total, group) => total + group.rows.reduce((sum, row) => sum + row.chips.length, 0), 0);

  return (
    <>
      <div className="filter">
        <label className="find">
          <Icon name="search" />
          <span className="sr">Filter commands</span>
          <input type="search" placeholder="Filter commands…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <small aria-live="polite">{count} commands</small>
        </label>
        <div className="cats" role="group" aria-label="Category">
          {[{ id: "all", title: "All" }, ...groups].map((group) => (
            <button key={group.id} type="button" className="cat" aria-pressed={category === group.id} onClick={() => setCategory(group.id)}>
              {group.title}
            </button>
          ))}
        </div>
      </div>
      {shown.map((group) => (
        <section className="grp" key={group.id} id={group.id}>
          <h2>{group.title}</h2>
          {group.rows.map((row) => (
            <div className="row" key={row.chips.join()}>
              <div className="chips">
                {row.chips.map((chip) => (
                  <CopyChip key={chip} text={chip} />
                ))}
              </div>
              <span>
                {row.text}
                {row.who !== "Member" && ` · ${row.who}`}
              </span>
            </div>
          ))}
        </section>
      ))}
      {count === 0 && <div className="none">No command matches “{query}”.</div>}
    </>
  );
}

function FromAddress({ groups }: Readonly<{ groups: readonly CommandGroup[] }>) {
  const initial = useSearchParams().get("q") ?? "";
  return <Filtered key={initial} groups={groups} initial={initial} />;
}

/** The command list; `?q=` (set by the search box) pre-fills the filter. */
export function CommandList({ groups }: Readonly<{ groups: readonly CommandGroup[] }>) {
  return (
    <Suspense fallback={<Filtered groups={groups} initial="" />}>
      <FromAddress groups={groups} />
    </Suspense>
  );
}

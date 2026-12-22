"use client";

import { useEffect, useRef, useState } from "react";
import { searchMembers } from "@/app/servers/[guildId]/moderation/actions";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";
import { Icon } from "@/v2";

const SEARCH_DELAY_MS = 250;

/** The "Member" dropdown: a server has too many members to list, so the list opens on a search. */
export function MemberPicker({
  guildId,
  value,
  onChange,
}: Readonly<{ guildId: string; value: MemberHit | null; onChange: (member: MemberHit) => void }>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Readonly<{ query: string; hits: MemberHit[] }>>({ query: "", hits: [] });
  const latest = useRef("");
  const text = query.trim();

  useEffect(() => {
    latest.current = text;

    if (text.length < 2) return;

    const timer = window.setTimeout(() => {
      void searchMembers(guildId, text).then((hits) => {
        if (latest.current === text) setFound({ query: text, hits });
      });
    }, SEARCH_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [guildId, text]);

  const pick = (member: MemberHit) => {
    onChange(member);
    setOpen(false);
    setQuery("");
  };

  const hits = text.length >= 2 ? found.hits : [];
  const note =
    text.length < 2 ? "Type at least 2 letters." : found.query !== text ? "Searching…" : hits.length === 0 ? "No member found." : "";

  return (
    <div
      className="ddw"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="dd"
        aria-haspopup="listbox"
        aria-label="Member"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="v">{value?.name ?? "Choose a member"}</span>
        <Icon name="down" />
      </button>
      {open && (
        <>
          <button type="button" className="menu-bd" aria-label="Close list" tabIndex={-1} onClick={() => setOpen(false)} />
          <div className="ddm">
            <input
              className="nxin ddq"
              type="text"
              autoFocus
              aria-label="Search a member"
              placeholder="Search by name or id"
              maxLength={40}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && hits[0]) {
                  event.preventDefault();
                  pick(hits[0]);
                }
              }}
            />
            <div role="listbox" aria-label="Members">
              {hits.map((member) => (
                <button
                  key={member.memberId}
                  type="button"
                  className="opt"
                  role="option"
                  aria-selected={member.memberId === value?.memberId}
                  onClick={() => pick(member)}
                >
                  <span className="grow">
                    <b>{member.name}</b>
                  </span>
                </button>
              ))}
            </div>
            {note && (
              <p className="nxnote ddn" role="status">
                {note}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

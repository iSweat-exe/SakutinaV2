"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/v2";

export type ServerCard = Readonly<{ id: string; name: string; meta: string; iconUrl: string | null }>;

/** Above this the cards turn into a compact grid with a search field. */
const MANY = 8;

const href = (server: ServerCard) => `/servers/${server.id}/dashboard`;

function Go() {
  const { pending } = useLinkStatus();
  return (
    <span className={`svgo${pending ? " busy" : ""}`} aria-hidden="true">
      {pending ? <i /> : <Icon name="right" />}
    </span>
  );
}

export function ServerCards({ servers }: Readonly<{ servers: readonly ServerCard[] }>) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const many = servers.length > MANY;
  const wanted = query.trim().toLowerCase();
  const found = wanted ? servers.filter((server) => server.name.toLowerCase().includes(wanted)) : servers;

  return (
    <>
      {many && (
        <div className="svstick">
          <label className="svfind">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search servers"
              placeholder="Search servers…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && found[0]) router.push(href(found[0]));
                if (event.key === "Escape") setQuery("");
              }}
            />
            <small aria-live="polite">{wanted ? `${found.length} of ${servers.length}` : `${servers.length} servers`}</small>
          </label>
        </div>
      )}
      <ul className={`svlist${many ? " many" : ""}`}>
        {found.map((server) => (
          <li key={server.id}>
            <Link href={href(server)} className="svcard">
              <span className="svav" aria-hidden="true">
                {server.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Discord CDN icon, size fixed by the tile
                  <img src={server.iconUrl} alt="" />
                ) : (
                  server.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => Array.from(word)[0] ?? "")
                    .join("")
                    .toUpperCase()
                )}
              </span>
              <span className="svtx">
                <b>{server.name}</b>
                <small>{server.meta}</small>
              </span>
              <Go />
            </Link>
          </li>
        ))}
      </ul>
      {found.length === 0 && (
        <div className="svnone">
          <span>No server matches “{query}”.</span>
          <button type="button" onClick={() => setQuery("")}>
            Clear search
          </button>
        </div>
      )}
    </>
  );
}

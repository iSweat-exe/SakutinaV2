"use client";

import { memberAvatarUrl } from "@/lib/discord-guilds";
import { agoText, recentText, ruleName } from "@/lib/panel-db/automod/automod-format";
import type { RecentAction } from "@/lib/panel-db/automod/automod-schema";

export function Recent({ actions, now }: Readonly<{ actions: readonly RecentAction[]; now: number }>) {
  return (
    <section className="amlog" aria-label="Recent actions">
      <div className="sh">
        <div>
          <h2 className="t">Recent actions</h2>
          <p>The latest messages a rule stepped in on.</p>
        </div>
      </div>
      <div className="feed">
        {actions.map((action) => {
          const name = action.name ?? "Member";
          const url = memberAvatarUrl(action.memberId, action.avatar);

          return (
            <div key={`${action.memberId}-${action.createdAt}`} className="row">
              <span className="pfp" aria-hidden="true">
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                  <img src={url} alt="" />
                ) : (
                  name.slice(0, 2).toUpperCase()
                )}
              </span>
              <span className="grow">
                <b>{name}</b>
                <small>{recentText(action)}</small>
              </span>
              <span className="tag">{ruleName(action)}</span>
              <span className="when mono">{agoText(action.createdAt, now)}</span>
            </div>
          );
        })}
        {actions.length === 0 && <p className="nxnote">No rule has stepped in yet.</p>}
      </div>
    </section>
  );
}

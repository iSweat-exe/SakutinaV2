import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Banner, EmptyState, Icon, PageHeader, Skeleton, V2Root } from "@/v2";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";

export const metadata: Metadata = { title: "Servers" };

export default function ServersPage() {
  return (
    <V2Root>
      <div className="solo">
        <main>
          <span className="brandrow">
            <span className="mark">
              <Icon name="sparkle" />
            </span>
            Sakutina
          </span>
          <PageHeader title="Your servers" description="Pick the server you want to manage." />
          <Suspense
            fallback={
              <>
                <Skeleton height={72} />
                <Skeleton height={72} />
              </>
            }
          >
            <ServerList />
          </Suspense>
        </main>
      </div>
    </V2Root>
  );
}

/** The servers the signed-in person manages and the bot is on. Reads cookies: render it inside <Suspense>. */
async function ServerList() {
  const guilds = await getMyGuilds().catch(() => null);

  if (guilds === null) {
    return (
      <Banner tone="bad" title="Database unavailable">
        The servers could not be loaded. Try again in a moment.
      </Banner>
    );
  }

  if (guilds.length === 0) {
    return <EmptyState icon="grid" title="No server" hint="You manage no server the bot is on." />;
  }

  return (
    <div className="feed">
      {guilds.map((guild) => {
        const name = guild.name ?? `Server ${guild.id}`;
        const icon = guildIconUrl(guild);
        return (
          <Link key={guild.id} href={`/v2/servers/${guild.id}/dashboard`} className="row pick">
            <span className="av">
              {icon ? (
                // eslint-disable-next-line @next/next/no-img-element -- Discord CDN icon, size fixed by the tile
                <img src={icon} alt="" />
              ) : (
                name.slice(0, 2).toUpperCase()
              )}
            </span>
            <span className="grow">
              <b>{name}</b>
              <small>
                {guild.role === "owner" ? "Owner" : "Administrator"} ·{" "}
                {guild.memberCount === null ? "The bot is not on this server yet" : `${guild.memberCount.toLocaleString("en-GB")} members`}
              </small>
            </span>
            <Icon name="right" className="go" />
          </Link>
        );
      })}
    </div>
  );
}

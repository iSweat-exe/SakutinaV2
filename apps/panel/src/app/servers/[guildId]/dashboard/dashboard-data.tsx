import { Suspense } from "react";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { short } from "@/lib/format";
import { getBotHealth } from "@/lib/bot-health";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getActivityTrend } from "@/lib/panel-db/activity-trend/activity-trend";
import { isTrendPeriod, percentChange, type TrendPeriod } from "@/lib/panel-db/activity-trend/activity-trend-schema";
import { getRecentModeration } from "@/lib/panel-db/audit/audit";
import { memberLabel, toAuditLines } from "@/lib/panel-db/audit/audit-lines";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import { getModules } from "@/lib/panel-db/modules/modules";
import { getOverview } from "@/lib/panel-db/overview";
import { getPhaethonTop } from "@/lib/panel-db/phaethon/phaethon";
import { Banner, Button, PageHeader, SearchButton, Skeleton } from "@/v2";
import { BotPill } from "@/v2/bot-pill";
import { DashboardView, PeriodPicker, type FeedLine } from "./dashboard-view";

const VERSUS = { 1: "vs the previous 24 h", 7: "vs last week", 30: "vs the previous 30 days" } as const;

/** Loads the dashboard with the signed-in user's session (the database checks access). Reads cookies: inside <Suspense>. */
export async function DashboardData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<{ range?: string | string[] }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const range = Number((await searchParams).range);
  const days: TrendPeriod = isTrendPeriod(range) ? range : 7;
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <>
        <PageHeader title="Dashboard" description="Activity, moderation and modules of your server." />
        <Banner tone="bad" title={access.state === "denied" ? "Access denied" : "Data unavailable"}>
          {access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
        </Banner>
      </>
    );
  }

  const loaded = await Promise.all([
    getOverview(guildId),
    getRecentModeration(guildId, 6),
    getModules(guildId),
    getActivityTrend(guildId, days),
    getMyGuilds().catch(() => null),
  ]).then(
    ([overview, audit, modules, trend, guilds]) => ({ overview, audit, modules, trend, guilds }),
    () => null,
  );

  if (!loaded) {
    return (
      <>
        <PageHeader title="Dashboard" description="Activity, moderation and modules of your server." />
        <Banner tone="bad" title="Data unavailable">
          The figures could not be loaded.
        </Banner>
      </>
    );
  }

  const { overview, modules, trend } = loaded;
  // Optional: an administrator whose moderation area is locked simply gets no banner.
  const flagged = modules.phaethon
    ? await getPhaethonTop(guildId, 1).then(
        (watchlist) => watchlist.count,
        () => 0,
      )
    : 0;
  const serverName = loaded.guilds?.find((g) => g.id === guildId)?.name ?? `Server ${guildId}`;
  const messages = trend.buckets.reduce((sum, b) => sum + b.messages, 0);
  const voice = trend.buckets.reduce((sum, b) => sum + b.voiceMinutes, 0);
  const feed: FeedLine[] = toAuditLines(loaded.audit).map((line) => ({
    id: line.id,
    tag: line.tag,
    who: line.target ? memberLabel(line.target) : line.verb,
    avatarUrl: line.target ? memberAvatarUrl(line.target.memberId, line.target.avatar) : null,
    detail: `${line.tag}${line.detail}${line.source === "automod" ? " · by Automod" : line.actor ? ` · by ${memberLabel(line.actor)}` : line.source === "panel" ? " · by the panel" : ""}`,
    occurredAt: line.occurredAt.toISOString(),
  }));

  return (
    <>
      <PageHeader title="Dashboard" description={`${serverName} · ${days === 1 ? "Last 24 hours" : `Last ${days} days`} · UTC`}>
        <PeriodPicker days={days} />
        <SearchButton />
        <Suspense fallback={<Skeleton width={120} height={40} />}>
          <Bot />
        </Suspense>
      </PageHeader>

      {modules.raidActive && (
        <Banner
          tone="bad"
          title="Raid in progress"
          action={
            <Button variant="soft" href={`/servers/${guildId}/anti-raid`} icon="right">
              Review now
            </Button>
          }
        >
          Anti-Raid is responding.
        </Banner>
      )}

      {!modules.raidActive && flagged > 0 && (
        <Banner
          tone="warn"
          title={`Phaethon flagged ${flagged} suspicious ${flagged === 1 ? "account" : "accounts"}`}
          action={
            <Button variant="soft" href={`/servers/${guildId}/phaethon`} icon="right">
              Review now
            </Button>
          }
        >
          Open the watchlist to review them.
        </Banner>
      )}

      <DashboardView
        guildId={guildId}
        days={days}
        nowIso={new Date().toISOString()}
        kpis={[
          { label: "Messages", value: short(messages), change: percentChange(messages, trend.previous.messages), note: VERSUS[days] },
          { label: "Voice minutes", value: short(voice), change: percentChange(voice, trend.previous.voiceMinutes), note: VERSUS[days] },
          {
            label: "Active members",
            value: short(overview.activeMembers24h),
            change: null,
            note: `last 24 h, of ${short(overview.members)}`,
          },
          { label: "Coins", value: short(overview.coinsTotal), change: null, note: "wallets and banks" },
        ]}
        buckets={trend.buckets.map((b) => ({ at: b.at, messages: b.messages, voiceMinutes: b.voiceMinutes }))}
        feed={feed}
        modules={{
          antiraid: modules.antiraid,
          casino: modules.casino,
          phaethon: modules.phaethon,
          profiling: modules.profiling,
          nsfw: modules.nsfw,
        }}
      />
    </>
  );
}

async function Bot() {
  return <BotPill health={await getBotHealth()} />;
}

/** Same footprint as the loaded page (header, KPI strip, two columns): nothing shifts when the data arrives. */
export function DashboardFallback() {
  return (
    <>
      <div>
        <Skeleton width={220} height={36} />
      </div>
      <Skeleton height={128} />
      <Skeleton height={320} />
      <Skeleton height={220} />
    </>
  );
}

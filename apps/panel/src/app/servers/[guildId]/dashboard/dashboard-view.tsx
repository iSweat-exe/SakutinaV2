"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toggleModule } from "@/app/servers/[guildId]/modules/actions";
import { timeAgo } from "@/lib/format";
import type { ModuleId } from "@/lib/panel-db/modules/modules-schema";
import { TREND_PERIODS, type TrendPeriod } from "@/lib/panel-db/activity-trend/activity-trend-schema";
import { BarChart, EmptyState, Icon, KpiStrip, Segmented, Switch, Tile, useToast, type ChartDatum, type IconName } from "@/v2";

export interface KpiData {
  label: string;
  value: string;
  /** Percent against the previous period; `null`: nothing to compare. */
  change: number | null;
  note: string;
}
export interface FeedLine {
  id: string;
  tag: string;
  who: string;
  avatarUrl: string | null;
  detail: string;
  occurredAt: string;
}
type ModuleState = Readonly<Record<ModuleId, boolean>>;
interface Bucket {
  at: string;
  messages: number;
  voiceMinutes: number;
}

const MODULES: ReadonlyArray<{ id: ModuleId; name: string; icon: IconName; desc: string; page: string }> = [
  { id: "antiraid", name: "Anti-Raid", icon: "shield", desc: "Spots join bursts, locks down.", page: "anti-raid" },
  { id: "casino", name: "Casino", icon: "dice", desc: "Seven games, paid in server coins.", page: "casino" },
  { id: "phaethon", name: "Phaethon", icon: "eye", desc: "Flags suspicious accounts.", page: "phaethon" },
  { id: "profiling", name: "Profiling", icon: "user", desc: "Member profiles and activity.", page: "profiling" },
  { id: "nsfw", name: "NSFW images (18+)", icon: "message", desc: "Adult images, age-restricted channels only.", page: "modules" },
];

const PERIOD_LABEL: Record<TrendPeriod, string> = { 1: "24 h", 7: "7 days", 30: "30 days" };
const BADGE: Record<string, IconName> = { Warn: "alert", Mute: "mute", Kick: "logout", Ban: "gavel", Auto: "bolt", Purge: "trash" };

/** The period drives the figures and the chart, so it sits in the page header. */
export function PeriodPicker({ days }: Readonly<{ days: TrendPeriod }>) {
  const router = useRouter();
  const pathname = usePathname();
  const [picked, setPicked] = useState<TrendPeriod | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Segmented
      className="dbperiod"
      label="Period"
      value={String(pending && picked ? picked : days) as "1" | "7" | "30"}
      onChange={(value) => {
        setPicked(Number(value) as TrendPeriod);
        startTransition(() => router.replace(`${pathname}?range=${value}`, { scroll: false }));
      }}
      options={TREND_PERIODS.map((p) => ({ value: String(p) as "1" | "7" | "30", label: PERIOD_LABEL[p] }))}
    />
  );
}

const utc = (at: string, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString("en-GB", { ...options, timeZone: "UTC" });

function Change({ value }: Readonly<{ value: number }>) {
  const up = value > 0;
  const flat = value === 0;
  return (
    <span className={`chip${up ? " up" : ""}`}>
      {!flat && <Icon name={up ? "up" : "arrdown"} />}
      {flat ? "±" : ""}
      {Math.abs(value)}%<span className="sr-only">{flat ? " unchanged" : up ? " up" : " down"}</span>
    </span>
  );
}

export function DashboardView({
  guildId,
  days,
  nowIso,
  kpis,
  buckets,
  feed,
  modules: initialModules,
}: Readonly<{
  guildId: string;
  days: TrendPeriod;
  nowIso: string;
  kpis: readonly KpiData[];
  buckets: readonly Bucket[];
  feed: readonly FeedLine[];
  modules: ModuleState;
}>) {
  const router = useRouter();
  const toast = useToast();
  const [metric, setMetric] = useState<"messages" | "voiceMinutes">("messages");
  const [modules, setModules] = useState(initialModules);
  const [seen, setSeen] = useState(initialModules);

  // Follow the server's answer after a refresh.
  if (initialModules !== seen) {
    setSeen(initialModules);
    setModules(initialModules);
  }

  const data = useMemo<ChartDatum[]>(() => {
    const unit = metric === "messages" ? "messages" : "min of voice";
    return buckets.map((b) => {
      const value = b[metric];
      const when =
        days === 1
          ? `${utc(b.at, { hour: "2-digit", minute: "2-digit", hour12: false })} UTC`
          : utc(b.at, { weekday: "short", day: "numeric", month: "short" });
      return {
        label:
          days === 1
            ? utc(b.at, { hour: "2-digit", hour12: false })
            : days === 7
              ? new Date(b.at).toLocaleDateString("en-US", { day: "numeric", month: "short", timeZone: "UTC" })
              : utc(b.at, { day: "2-digit" }),
        value,
        tip: `${value.toLocaleString("en-GB")} ${unit} · ${when}`,
      };
    });
  }, [buckets, days, metric]);

  const now = new Date(nowIso);
  const onCount = MODULES.filter((m) => modules[m.id]).length;

  const flip = (id: ModuleId, name: string, enabled: boolean) => {
    const before = modules;
    setModules({ ...modules, [id]: enabled });
    void toggleModule(guildId, id, enabled).then((result) => {
      if (!result.ok) {
        setModules(before);
        toast.bad(result.error === "forbidden" ? "You no longer manage this server" : `Could not turn ${name} ${enabled ? "on" : "off"}`, {
          key: `mod-${id}`,
        });
        return;
      }
      setModules(result.modules);
      const undo = () => flip(id, name, !enabled);
      const say = enabled ? toast.ok : id === "antiraid" ? toast.bad : id === "phaethon" ? toast.warn : toast.info;
      say(`${name} turned ${enabled ? "on" : "off"}`, { key: `mod-${id}`, undo });
      router.refresh();
    });
  };

  return (
    <>
      <div className="rise" style={{ ["--d" as string]: "130ms" }}>
        <KpiStrip
          items={kpis.map((k) => ({
            label: k.label,
            value: k.value,
            context: (
              <>
                {k.change !== null && <Change value={k.change} />}
                {k.note}
              </>
            ),
          }))}
        />
      </div>

      <div className="cols2 rise" style={{ ["--d" as string]: "190ms" }}>
        <section className="col colA dbchart" aria-label="Activity">
          <div className="sh">
            <div>
              <h2 className="t">Activity</h2>
              <p>
                {metric === "messages" ? "Messages" : "Voice minutes"} per {days === 1 ? "hour" : "day"},{" "}
                {days === 1 ? "last 24 hours" : `last ${days} days`}
              </p>
            </div>
            <Segmented
              label="Metric"
              value={metric}
              onChange={setMetric}
              options={[
                { value: "messages", label: "Messages" },
                { value: "voiceMinutes", label: "Voice" },
              ]}
            />
          </div>
          <BarChart
            title="Activity"
            caption={`${metric === "messages" ? "Messages" : "Voice minutes"} per ${days === 1 ? "hour" : "day"}, UTC`}
            data={data}
          />
        </section>

        <section className="col colB" aria-label="Recent moderation">
          <div className="sh">
            <div>
              <h2 className="t">Recent moderation</h2>
              <p>Latest sanctions on the server</p>
            </div>
          </div>
          {feed.length === 0 ? (
            <EmptyState icon="gavel" title="No sanctions yet" hint="Warnings, mutes and bans show up here." />
          ) : (
            <div className="feed">
              {feed.map((line) => (
                <div className="row" key={line.id}>
                  <span className="pfp" role="img" aria-label={`${line.who}, ${line.tag}`}>
                    {line.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                      <img src={line.avatarUrl} alt="" />
                    ) : (
                      line.who.slice(0, 2).toUpperCase()
                    )}
                    <span className="sb">
                      <Icon name={BADGE[line.tag] ?? "alert"} />
                    </span>
                  </span>
                  <span className="grow">
                    <b>{line.who}</b>
                    <small>{line.detail}</small>
                  </span>
                  <span className="when">{timeAgo(new Date(line.occurredAt), now)}</span>
                </div>
              ))}
            </div>
          )}
          <Link href={`/servers/${guildId}/moderation`} className="link">
            View all sanctions
            <Icon name="right" />
          </Link>
        </section>
      </div>

      <section className="dbmods rise" style={{ ["--d" as string]: "250ms" }} aria-label="Modules">
        <div className="sh">
          <div>
            <h2 className="t">Modules</h2>
            <p>Changes apply within seconds.</p>
          </div>
          <span className="when">
            {onCount} of {MODULES.length} on
          </span>
        </div>
        <div className="mods">
          {MODULES.map((m) => (
            <div className="mod" key={m.id}>
              <Tile icon={m.icon} accent={modules[m.id]} />
              <span className="grow">
                <b>{m.name}</b>
                <small>{m.desc}</small>
              </span>
              <Link href={`/servers/${guildId}/${m.page}`} className="cfg">
                Configure
              </Link>
              <Switch checked={modules[m.id]} label={m.name} onChange={(next) => flip(m.id, m.name, next)} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

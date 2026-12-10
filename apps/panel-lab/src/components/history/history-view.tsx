"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loadTimeline } from "@/app/servers/[guildId]/history/actions";
import { MemberPicker } from "@/components/balance/pay-out-form";
import { Person } from "@/components/dashboard/person";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import { TIMELINE_CATEGORIES, describeEntry, type MemberTimeline, type TimelineCategory, type TimelineEntry } from "@/lib/panel-db/member-timeline/member-timeline-schema";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";

const CATEGORY_LABELS: Record<TimelineCategory, string> = { economy: "Money", xp: "XP", progress: "Progress", moderation: "Moderation" };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** Signed amount: "+120", "−40", or a dash when nothing moves. */
const signed = (value: number | null) => (value === null || value === 0 ? "–" : value > 0 ? `+${number(value)}` : `−${number(-value)}`);

function balanceAfter(entry: TimelineEntry): string | null {
  const wallet = entry.detail.wallet_after;
  const bank = entry.detail.bank_after;

  return typeof wallet === "number" && typeof bank === "number" ? `${number(wallet)} wallet · ${number(bank)} bank` : null;
}

/** A member's timeline for administrators: pick a member, read what they did, newest first, filter by kind, page back. */
export function HistoryView({ guildId, timeline }: Readonly<{ guildId: string; timeline: MemberTimeline | null }>) {
  const router = useRouter();
  const [chosen, setChosen] = useState<MemberHit | null>(null);
  const [entries, setEntries] = useState<readonly TimelineEntry[]>(timeline?.entries ?? []);
  const [hasMore, setHasMore] = useState(timeline?.hasMore ?? false);
  const [kinds, setKinds] = useState<readonly TimelineCategory[]>(TIMELINE_CATEGORIES);
  const [loading, startLoading] = useTransition();
  const [failed, setFailed] = useState(false);

  function choose(member: MemberHit | null) {
    setChosen(member);
    if (member) router.push(`/servers/${guildId}/history?member=${member.memberId}`);
  }

  function more() {
    const last = entries.at(-1);
    if (!timeline || !last) return;

    setFailed(false);
    startLoading(async () => {
      const page = await loadTimeline(guildId, timeline.memberId, last.at);

      if (!page.ok) {
        setFailed(true);
        return;
      }

      setEntries((current) => [...current, ...page.timeline.entries]);
      setHasMore(page.timeline.hasMore);
    });
  }

  const shown = entries.filter((entry) => kinds.includes(entry.category));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{timeline ? "Another member" : "Choose a member"}</CardTitle>
        </CardHeader>
        <CardContent>
          <MemberPicker guildId={guildId} chosen={chosen} onChoose={choose} />
          <p className="mt-2 text-sm text-muted-foreground">Reading a member&apos;s history is recorded in the audit trail with your name.</p>
        </CardContent>
      </Card>

      {timeline ? (
        <Card className="gap-0 py-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b py-4">
            <CardTitle className="flex items-center gap-3">
              <Person name={timeline.memberName ?? `Member …${timeline.memberId.slice(-4)}`} avatarUrl={memberAvatarUrl(timeline.memberId, timeline.memberAvatar)} />
              <Badge variant="secondary">{entries.length} entries loaded</Badge>
            </CardTitle>
            <ToggleGroup type="multiple" variant="outline" size="sm" value={[...kinds]} onValueChange={(value) => setKinds(value as TimelineCategory[])} aria-label="Kinds of entry">
              {TIMELINE_CATEGORIES.map((category) => (
                <ToggleGroupItem key={category} value={category}>
                  {CATEGORY_LABELS[category]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>What</TableHead>
                <TableHead className="text-right">Coins</TableHead>
                <TableHead className="text-right">XP</TableHead>
                <TableHead>Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">Nothing recorded for this member{kinds.length < TIMELINE_CATEGORIES.length ? " in the chosen kinds" : ""}.</TableCell>
                </TableRow>
              ) : (
                shown.map((entry, index) => (
                  <TableRow key={`${entry.at}-${index}`}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{when(entry.at)}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <Badge variant="outline">{CATEGORY_LABELS[entry.category]}</Badge>
                        {describeEntry(entry)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{signed(entry.coins)}</TableCell>
                    <TableCell className="text-right tabular-nums">{signed(entry.xp)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{balanceAfter(entry) ?? (typeof entry.detail.reason === "string" ? entry.detail.reason : "")}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
            <p role="status" className={`text-sm ${failed ? "text-danger" : "text-muted-foreground"}`}>
              {failed ? "The next page could not be loaded. Try again." : hasMore ? "There is more, going back in time." : "That is everything recorded."}
            </p>
            {hasMore ? (
              <Button variant="outline" disabled={loading} onClick={more}>
                {loading ? "Loading…" : "Load older entries"}
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

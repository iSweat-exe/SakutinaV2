"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ban, review, type ActionError } from "@/app/servers/[guildId]/phaethon/actions";
import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { CircleCheck, Eye, ShieldX, Users } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { TINT } from "@/components/kit/tint";

import { Button } from "@/components/ui/button";

import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FACTORS, CATEGORIES, band, toEntity, type Entity, type Filter } from "@/components/phaethon/model";
import { number } from "@/lib/format";
import { BAN_REASON_MAX, type Phaethon, type Review } from "@/lib/panel-db/phaethon/phaethon-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const ERRORS: Record<ActionError, string> = {
  forbidden: "Your Discord account cannot decide on this server's accounts.",
  invalid: "That decision was refused. Check it and try again.",
  unavailable: "The change could not be saved right now. Try again in a moment.",
};

function Dossier({ guildId, entity, onDone }: Readonly<{ guildId: string; entity: Entity; onDone: () => void }>) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState(entity.banReason);
  const [confirming, setConfirming] = useState(false);
  const waiting = entity.banStatus === "pending";

  function decide(status: Review | "clear") {
    setNotice(null);
    start(async () => {
      const result = await review(guildId, entity.id, status);

      if (result.ok) {
        router.refresh();
        if (status !== "watch") onDone();
      } else {
        setNotice(ERRORS[result.error]);
      }
    });
  }

  function confirmBan() {
    setNotice(null);
    start(async () => {
      const result = await ban(guildId, entity.id, reason);

      if (result.ok) {
        setConfirming(false);
        setNotice("Ban requested. The bot does it within seconds.");
        router.refresh();
      } else {
        setNotice(ERRORS[result.error]);
      }
    });
  }

  return (
    <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-6">
      <p className="text-sm">{entity.verdict}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Account created</dt>
        <dd>{entity.created}</dd>
        <dt className="text-muted-foreground">Joined</dt>
        <dd>{entity.joined}</dd>
        <dt className="text-muted-foreground">Activity</dt>
        <dd>{entity.status}</dd>
        <dt className="text-muted-foreground">Confidence</dt>
        <dd>{entity.conf}%</dd>
      </dl>
      <section aria-label="Score" className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Score by factor</h3>
        {FACTORS.map(([label, max], index) => (
          <div key={label} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <Progress value={((entity.pts[index] ?? 0) / max) * 100} />
            <span className="text-right tabular-nums">
              {entity.pts[index] ?? 0}/{max}
            </span>
          </div>
        ))}
      </section>
      {entity.links.length > 0 ? (
        <section aria-label="Linked accounts" className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">Linked accounts</h3>
          {entity.links.map((link) => (
            <p key={link.memberId} className="text-sm text-muted-foreground">
              {link.name ?? `Member …${link.memberId.slice(-4)}`} · {link.relations.join(", ")}
              {link.banned ? " · banned" : ""}
              {link.score !== null ? ` · score ${link.score}` : ""}
            </p>
          ))}
        </section>
      ) : null}
      {entity.eco ? (
        <section aria-label="Economy" className="flex flex-col gap-1 text-sm text-muted-foreground">
          <h3 className="text-sm font-medium text-foreground">Economy</h3>
          {entity.eco.transfers.map(([who, direction, coins]) => (
            <p key={`${who}-${direction}`}>
              {direction === "in" ? "Received" : "Sent"} {number(coins)} {direction === "in" ? "from" : "to"} {who}
            </p>
          ))}
          {entity.eco.casino ? (
            <p>
              Won {entity.eco.casino[0]} of {entity.eco.casino[1]} casino games
            </p>
          ) : null}
        </section>
      ) : null}
      <section aria-label="Evidence" className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Evidence</h3>
        {entity.events.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> : null}
        {entity.events.map(([time, kind, , text], index) => (
          <p key={index} className="text-sm">
            <span className="text-muted-foreground">
              {time} · {kind} ·{" "}
            </span>
            {text}
          </p>
        ))}
      </section>
      <section aria-label="Decision" className="flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          <Button variant={entity.review === "watch" ? "secondary" : "outline"} disabled={pending} onClick={() => decide("watch")}>
            Keep watching
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => decide("dismissed")}>
            Dismiss
          </Button>
          {entity.review ? (
            <Button variant="ghost" disabled={pending} onClick={() => decide("clear")}>
              Clear decision
            </Button>
          ) : null}
          <Button variant="destructive" disabled={pending || waiting} onClick={() => setConfirming((value) => !value)}>
            <SwapLabel active={waiting} idle="Ban" busy="Ban pending…" />
          </Button>
        </div>
        {entity.banStatus === "failed" ? <p className="text-sm text-danger">The bot could not ban this account.</p> : null}
        {confirming ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="ban-reason" className="text-sm font-medium">
              Reason (kept in the audit log)
            </label>
            <textarea
              id="ban-reason"
              rows={3}
              maxLength={BAN_REASON_MAX}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base outline-none md:text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <div className="flex gap-2">
              <Button variant="destructive" disabled={pending || reason.trim().length === 0} onClick={confirmBan}>
                Confirm ban
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
      </section>
    </div>
  );
}

export function PhaethonView({ guildId, phaethon }: Readonly<{ guildId: string; phaethon: Phaethon }>) {
  const now = Date.parse(phaethon.generatedAt);
  const entities = phaethon.entries.map((entry) => toEntity(entry, now)).sort((a, b) => b.score - a.score);
  const [filter, setFilter] = useState<Filter>("All");
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = entities.filter((entity) => filter === "All" || (entity.cats as readonly string[]).includes(filter));
  const open = entities.find((entity) => entity.id === openId) ?? null;

  return (
    <>
      <StatTiles
        tiles={[
          { icon: Eye, tint: "amber", label: "On the list", value: <CountUp value={entities.length} />, note: "worth a look" },
          { icon: Users, tint: "blue", label: "Members tracked", value: <CountUp value={phaethon.membersTracked} />, note: "scored" },
          { icon: ShieldX, tint: "rose", label: "Banned, last 7 days", value: <CountUp value={phaethon.banned7d} />, note: "decided here" },
          {
            icon: CircleCheck,
            tint: "green",
            label: "Dismissed, last 7 days",
            value: <CountUp value={phaethon.dismissed7d} />,
            note: "cleared",
          },
        ]}
      />
      <Section icon={Eye} tint="amber" title="Watchlist" hint="Click an account to review it" flush>
        <div className="flex flex-col">
          <div className="border-b p-3">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={filter}
              onValueChange={(value) => value && setFilter(value as Filter)}
              className="justify-start"
            >
              {CATEGORIES.map((category) => (
                <ToggleGroupItem key={category} value={category}>
                  {category}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          {shown.length === 0 ? (
            <Empty icon={CircleCheck} tint="green" title={entities.length === 0 ? "No account flagged" : "No match"} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Signals</TableHead>
                  <TableHead>Decision</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((entity) => (
                  <TableRow key={entity.id} className="cursor-pointer" onClick={() => setOpenId(entity.id)}>
                    <TableCell>
                      <button type="button" className="py-2 text-left" onClick={() => setOpenId(entity.id)}>
                        <Person name={entity.name} avatarUrl={entity.avatarUrl} />
                      </button>
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2 tabular-nums">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                          <span
                            className={`block h-full rounded-full ${TINT[entity.score >= 70 ? "rose" : entity.score >= 45 ? "amber" : "blue"].bar}`}
                            style={{ width: `${Math.min(100, entity.score)}%` }}
                          />
                        </span>
                        <span className="w-6 font-medium">{entity.score}</span>
                        {entity.delta !== 0 ? (
                          <span className={`text-xs ${entity.delta > 0 ? "text-tint-rose" : "text-tint-green"}`}>
                            {entity.delta > 0 ? "+" : "−"}
                            {Math.abs(entity.delta)}
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{entity.tags.join(" · ")}</TableCell>
                    <TableCell>
                      {entity.banStatus === "pending" ? (
                        <Status tint="rose" dot>
                          Ban pending
                        </Status>
                      ) : entity.review === "watch" ? (
                        <Status tint="amber" dot>
                          Watching
                        </Status>
                      ) : entity.review === "dismissed" ? (
                        <Status tint="green" dot>
                          Dismissed
                        </Status>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </Section>
      <Sheet open={open !== null} onOpenChange={(value) => !value && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle>{open.name}</SheetTitle>
                <SheetDescription>
                  {open.uid} · score {open.score} ({band(open.score).label})
                </SheetDescription>
              </SheetHeader>
              <Dossier key={open.id} guildId={guildId} entity={open} onDone={() => setOpenId(null)} />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

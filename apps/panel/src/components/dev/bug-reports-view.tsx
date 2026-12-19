"use client";

import { useState, useTransition } from "react";
import { CircleCheck, MessageCircleWarning, RotateCcw } from "runeicons-react";
import { changeBugStatus } from "@/app/dev/bugs/actions";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Status } from "@/components/kit/status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { number } from "@/lib/format";
import type { BugReport, BugReports } from "@/lib/panel-db/developer/bugs-schema";
import { utc } from "./dev-page";

type StatusFilter = "all" | "open" | "resolved";

const ALL_SERVERS = "all";

const ERRORS = {
  forbidden: "You are no longer a developer of the bot.",
  invalid: "That report no longer exists.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

/** The reports users sent with /bug report, filtered by status and by server. */
export function BugReportsView({ initial }: Readonly<{ initial: BugReports }>) {
  const [bugs, setBugs] = useState(initial);
  const [status, setStatus] = useState<StatusFilter>("open");
  const [server, setServer] = useState(ALL_SERVERS);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();

  const servers = [
    ...new Map(bugs.reports.map((report) => [report.guildId, report.guildName ?? `Server ${report.guildId}`])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const shown = bugs.reports.filter(
    (report) => (status === "all" || report.status === status) && (server === ALL_SERVERS || report.guildId === server),
  );

  function change(report: BugReport) {
    const next = report.status === "open" ? "resolved" : "open";
    setError(null);
    setPendingId(report.id);
    start(async () => {
      const result = await changeBugStatus(report.id, next);

      if (result.ok) {
        setBugs(result.bugs);
      } else {
        setError(ERRORS[result.error]);
      }

      setPendingId(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: MessageCircleWarning,
            tint: bugs.open > 0 ? "amber" : "green",
            label: "Open",
            value: number(bugs.open),
            note: "Waiting for a fix",
          },
          { icon: CircleCheck, tint: "green", label: "Resolved", value: number(bugs.resolved), note: "Deleted after 90 days" },
        ]}
      />
      <Section
        title="Reports"
        hint={`${number(shown.length)} shown · newest first, the 200 latest at most`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={status}
              onValueChange={(value) => value && setStatus(value as StatusFilter)}
              aria-label="Filter by status"
            >
              <ToggleGroupItem value="open">Open</ToggleGroupItem>
              <ToggleGroupItem value="resolved">Resolved</ToggleGroupItem>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
            </ToggleGroup>
            <Select value={server} onValueChange={setServer}>
              <SelectTrigger className="h-8 w-full sm:w-48" aria-label="Filter by server">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SERVERS}>All servers</SelectItem>
                {servers.map(([id, name]) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
        flush
      >
        {error ? (
          <p role="status" className="border-b px-4 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {shown.length === 0 ? (
          <Empty
            icon={MessageCircleWarning}
            tint="green"
            title={bugs.reports.length === 0 ? "No report yet" : "No report matches these filters"}
            hint={bugs.reports.length === 0 ? "Members send them with /bug report." : undefined}
          />
        ) : (
          <ul className="divide-y">
            {shown.map((report) => (
              <li key={report.id} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <div className="flex min-w-0 basis-full flex-col gap-0.5 sm:flex-1 sm:basis-0">
                    <span className="font-medium">{report.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {report.guildName ?? `Server ${report.guildId}`} · {report.area} ·{" "}
                      {report.appVersion ? `v${report.appVersion}` : "version unknown"} · {utc(report.createdAt)} · user {report.userId}
                    </span>
                  </div>
                  <Status tint={report.status === "open" ? "amber" : "green"} dot>
                    {report.status === "open" ? "Open" : `Resolved ${utc(report.resolvedAt)}`}
                  </Status>
                  <Button variant="outline" size="sm" disabled={pendingId === report.id} onClick={() => change(report)}>
                    {report.status === "open" ? <CircleCheck /> : <RotateCcw />}
                    {report.status === "open" ? "Mark resolved" : "Reopen"}
                  </Button>
                </div>
                <p className="text-sm whitespace-pre-wrap">{report.description}</p>
                {report.steps ? (
                  <p className="rounded-md bg-muted/50 px-3 py-2 text-xs whitespace-pre-wrap text-muted-foreground">{report.steps}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

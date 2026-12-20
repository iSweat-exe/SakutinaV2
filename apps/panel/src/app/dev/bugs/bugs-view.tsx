"use client";

import { useState } from "react";
import { changeBugStatus } from "@/app/dev/bugs/actions";
import { number } from "@/lib/format";
import type { BugReport, BugReports } from "@/lib/panel-db/developer/bugs-schema";
import { Button, Dropdown, EmptyState, Icon, KpiStrip, Section, Segmented, Status, useToast } from "@/v2";
import { utc } from "@/v2/dev-format";

type StatusFilter = "open" | "resolved" | "all";

const ALL_SERVERS = "all";

const ERRORS = {
  forbidden: "You are no longer a developer of the bot.",
  invalid: "That report no longer exists.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

/** The reports members sent with /bug report, filtered by status and server; resolving or reopening is undoable. */
export function BugsView({ initial }: Readonly<{ initial: BugReports }>) {
  const toast = useToast();
  const [bugs, setBugs] = useState(initial);
  const [status, setStatus] = useState<StatusFilter>("open");
  const [server, setServer] = useState(ALL_SERVERS);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const servers = [
    ...new Map(bugs.reports.map((report) => [report.guildId, report.guildName ?? `Server ${report.guildId}`])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const shown = bugs.reports.filter(
    (report) => (status === "all" || report.status === status) && (server === ALL_SERVERS || report.guildId === server),
  );

  async function change(report: BugReport, next: "open" | "resolved", quiet?: boolean) {
    setPendingId(report.id);
    const result = await changeBugStatus(report.id, next);
    setPendingId(null);
    if (!result.ok) {
      toast.bad(ERRORS[result.error]);
      return;
    }
    setBugs(result.bugs);
    if (!quiet) {
      toast.ok(next === "resolved" ? "Report resolved" : "Report reopened", {
        key: `bug-${report.id}`,
        undo: () => void change(report, report.status, true),
      });
    }
  }

  return (
    <>
      <KpiStrip
        items={[
          {
            label: "Open",
            value: <span className={bugs.open === 0 ? "dv-ok" : undefined}>{number(bugs.open)}</span>,
            context: "Waiting for a fix",
          },
          { label: "Resolved", value: number(bugs.resolved), context: "Deleted after 90 days" },
        ]}
      />
      <Section
        title="Reports"
        caption={`${number(shown.length)} shown · newest first, the 200 latest at most`}
        aside={
          <div className="dv-filters">
            <Segmented
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "open", label: "Open" },
                { value: "resolved", label: "Resolved" },
                { value: "all", label: "All" },
              ]}
            />
            <Dropdown
              small
              label="Server"
              value={server}
              onChange={setServer}
              options={[{ value: ALL_SERVERS, label: "All servers" }, ...servers.map(([id, name]) => ({ value: id, label: name }))]}
            />
          </div>
        }
      >
        {shown.length === 0 ? (
          <EmptyState
            icon="bug"
            title={bugs.reports.length === 0 ? "No report yet" : "No report matches these filters"}
            hint={bugs.reports.length === 0 ? "Members send them with /bug report." : "Try another status or server."}
          />
        ) : (
          <div className="dv-list">
            {shown.map((report) => (
              <div className="dv-rep" key={report.id}>
                <span className={`tile${report.status === "resolved" ? "" : " ac"}`}>
                  <Icon name={report.status === "resolved" ? "check" : "bug"} />
                </span>
                <div className="dv-rep-main">
                  <b>{report.title}</b>
                  <small>
                    {report.guildName ?? `Server ${report.guildId}`} · {report.area} ·{" "}
                    {report.appVersion ? `v${report.appVersion}` : "version unknown"} · {utc(report.createdAt)} · user {report.userId}
                  </small>
                  <p>{report.description}</p>
                  {report.steps && <p className="dv-steps">{report.steps}</p>}
                </div>
                <div className="dv-rep-side">
                  <Status tone={report.status === "open" ? "warn" : "ok"}>
                    {report.status === "open" ? "Open" : `Resolved · ${utc(report.resolvedAt)}`}
                  </Status>
                  <Button
                    variant="soft"
                    busy={pendingId === report.id}
                    onClick={() => void change(report, report.status === "open" ? "resolved" : "open")}
                  >
                    {report.status === "open" ? "Mark resolved" : "Reopen"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

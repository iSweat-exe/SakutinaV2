"use client";

import { useState } from "react";
import {
  Banner,
  Button,
  Dropdown,
  EmptyState,
  KpiStrip,
  PageHeader,
  SaveStatus,
  Section,
  Segmented,
  Skeleton,
  Status,
  Switch,
  Tile,
  useAutoSave,
  useToast,
} from "@/v2";

const CHANNELS = [
  { value: "general", label: "#general", hint: "Text" },
  { value: "announcements", label: "#announcements", hint: "Text" },
  { value: "voice", label: "Lounge", hint: "Voice" },
] as const;

export function ComponentsDemo() {
  const toast = useToast();
  const [polls, setPolls] = useState(true);
  const [view, setView] = useState<"messages" | "voice">("messages");
  const [filter, setFilter] = useState<"open" | "resolved" | "all">("open");
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]["value"] | null>("general");

  // Demo of the no-Save-button pattern: the "save" is simulated.
  const saveState = useAutoSave(channel, () => new Promise<void>((resolve) => setTimeout(resolve, 500)), { label: "channel" });

  return (
    <>
      <PageHeader title="Components" description="Every primitive of the design system, live.">
        <SaveStatus state={saveState} />
      </PageHeader>

      <KpiStrip
        items={[
          { label: "Members", value: "1 284", context: "+12 this week" },
          { label: "Messages", value: "48.2k", context: "Last 7 days" },
          { label: "Open reports", value: "3", context: "Oldest 2 h" },
        ]}
      />

      <Section title="Controls" caption="Custom controls only: no native select, checkbox or date input.">
        <div className="feed">
          <div className="row">
            <Tile icon="sparkle" accent={polls} />
            <span className="grow">
              <b>Polls</b>
              <small>Members can create polls with a command.</small>
            </span>
            <Switch
              checked={polls}
              label="Polls"
              onChange={(next) => {
                setPolls(next);
                toast.ok(next ? "Polls turned on" : "Polls turned off", { key: "polls", undo: () => setPolls(!next) });
              }}
            />
          </div>
          <div className="row">
            <Tile icon="message" />
            <span className="grow">
              <b>Announcement channel</b>
              <small>Changes save on their own.</small>
            </span>
            <div style={{ width: "clamp(140px, 40vw, 220px)", flexShrink: 0 }}>
              <Dropdown options={CHANNELS} value={channel} onChange={setChannel} label="Announcement channel" />
            </div>
          </div>
          <div className="row">
            <Tile icon="chart" />
            <span className="grow">
              <b>Activity view</b>
              <small>Two options.</small>
            </span>
            <Segmented
              label="Activity view"
              value={view}
              onChange={setView}
              options={[
                { value: "messages", label: "Messages" },
                { value: "voice", label: "Voice" },
              ]}
            />
          </div>
          <div className="row">
            <Tile icon="ticket" />
            <span className="grow">
              <b>Tickets</b>
              <small>Three options.</small>
            </span>
            <Segmented
              label="Tickets filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "open", label: "Open" },
                { value: "resolved", label: "Resolved" },
                { value: "all", label: "All" },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title="Buttons" caption="One primary per page.">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Button icon="right">Primary</Button>
          <Button variant="soft">Secondary</Button>
          <Button variant="quiet">Quiet</Button>
          <Button variant="danger">Danger</Button>
          <Button busy>Loading</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Section>

      <Section title="Toasts" caption="Newest on top, older ones compress behind it and unstack on hover. The same key replaces.">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Button variant="soft" onClick={() => toast.ok("Channel set to #general")}>
            Success
          </Button>
          <Button variant="soft" onClick={() => toast.info("Synced 19:10 UTC")}>
            Info
          </Button>
          <Button variant="soft" onClick={() => toast.warn("Slow mode is off")}>
            Warning
          </Button>
          <Button variant="soft" onClick={() => toast.bad("Could not reach the bot")}>
            Error
          </Button>
          <Button variant="soft" onClick={() => toast.ok("Polls turned on", { key: "demo", undo: () => toast.info("Undone") })}>
            With undo
          </Button>
        </div>
      </Section>

      <Section title="States" caption="Banner, status, skeleton and empty state.">
        <Banner title="Protection is on" action={<Button variant="soft">Review</Button>}>
          Joins are being watched.
        </Banner>
        <Banner tone="warn" title="Slow mode is off">
          Raids are easier without it.
        </Banner>
        <Banner tone="bad" title="The bot is unreachable">
          Changes are saved but not applied yet.
        </Banner>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <Status>Healthy</Status>
          <Status tone="warn">Restricted</Status>
          <Status tone="bad">Down</Status>
          <Status tone="idle">Unknown</Status>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Skeleton width="60%" height={20} />
          <Skeleton height={14} />
          <Skeleton width="80%" height={14} />
        </div>
        <EmptyState icon="ticket" title="No tickets yet" hint="They appear here when a member opens one." />
      </Section>
    </>
  );
}

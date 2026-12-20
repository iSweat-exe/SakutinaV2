"use client";

import { useState } from "react";
import {
  AreaChart,
  BarChart,
  Button,
  ConfirmDialog,
  DataTable,
  DatePicker,
  ExpandableRow,
  Field,
  Input,
  Modal,
  PageHeader,
  Section,
  Segmented,
  Status,
  Stepper,
  Tooltip,
  useToast,
  type ChartDatum,
  type Column,
} from "@/v2";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEK: ChartDatum[] = [1840, 2210, 1960, 2630, 2480, 3120, 2890].map((value, i) => ({ label: DAYS[i], value }));

const FORTNIGHT: ChartDatum[] = Array.from({ length: 14 }, (_, i) => {
  const value = i === 5 ? null : Math.round(40 + 28 * Math.sin(i / 2) + (i % 3) * 6);
  return { label: `${String(i + 7).padStart(2, "0")}`, value, flag: i === 9 };
});

const MONTH: ChartDatum[] = Array.from({ length: 30 }, (_, i) => ({
  label: String(i + 1).padStart(2, "0"),
  value: Math.round(120 + 60 * Math.sin(i / 4) + (i % 5) * 9),
}));

interface Command {
  name: string;
  uses: number;
  ms: number;
  state: "ok" | "warn" | "bad";
}
const COMMANDS: Command[] = [
  { name: "/daily", uses: 9124, ms: 41, state: "ok" },
  { name: "/casino roulette", uses: 3310, ms: 188, state: "warn" },
  { name: "/me card", uses: 1204, ms: 912, state: "bad" },
  { name: "/shop buy", uses: 876, ms: 63, state: "ok" },
];
const STATE_LABEL = { ok: "Healthy", warn: "Slow", bad: "Failing" } as const;

const COLUMNS: Column<Command>[] = [
  { key: "name", label: "Command", width: "1.6fr", role: "title", cell: (r) => <b>{r.name}</b> },
  { key: "uses", label: "Uses", width: "96px", numeric: true, cell: (r) => r.uses.toLocaleString("en-GB") },
  { key: "ms", label: "Median", width: "96px", numeric: true, cell: (r) => `${r.ms} ms` },
  { key: "state", label: "State", width: "120px", role: "status", cell: (r) => <Status tone={r.state}>{STATE_LABEL[r.state]}</Status> },
];

export function DataDemo() {
  const toast = useToast();
  const [range, setRange] = useState<"7" | "14" | "30">("14");
  const [date, setDate] = useState<string | null>(null);
  const [count, setCount] = useState(6);
  const [name, setName] = useState("");
  const [dialog, setDialog] = useState<"none" | "form" | "confirm">("none");
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const data = range === "7" ? WEEK : range === "14" ? FORTNIGHT : MONTH;

  return (
    <>
      <PageHeader title="Data and overlays" description="Charts, tables, pickers and dialogs, in both themes and at 390 px." />

      <Section title="Charts" caption="Hand-built, one accent; amber marks a problem day; days without data are hidden, not zero.">
        <Segmented
          label="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: "7", label: "7 days" },
            { value: "14", label: "14 days" },
            { value: "30", label: "30 days" },
          ]}
        />
        <BarChart title="Messages per day" caption={`Messages per day, last ${range} days, UTC`} data={data} />
        <AreaChart
          title="Latency"
          caption={`Median latency in ms, last ${range} days, UTC. Dashed line: Discord limit`}
          data={data}
          limit={{ value: 160, label: "Limit" }}
        />
      </Section>

      <Section title="Data table" caption="Hairline rows, mono figures on the right. Stacks under 760 px.">
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="soft" onClick={() => setLoading((l) => !l)}>
            {loading ? "Show data" : "Show loading"}
          </Button>
          <Button variant="soft" onClick={() => setEmpty((e) => !e)}>
            {empty ? "Show data" : "Show empty"}
          </Button>
        </div>
        <DataTable
          label="Top commands"
          columns={COLUMNS}
          rows={empty ? [] : COMMANDS}
          rowKey={(r) => r.name}
          loading={loading ? 4 : undefined}
          empty={{ icon: "term", title: "No commands used yet", hint: "They appear here once members run one." }}
          onRowClick={(r) => toast.info(`Opened ${r.name}`, { key: "row" })}
        />
      </Section>

      <Section title="Expandable rows" caption="Summary on one line; the details open on demand.">
        <div>
          <ExpandableRow
            rank="1"
            tag="shard-0"
            summary="DiscordAPIError[50013]: Missing Permissions while editing channel overwrites for a ticket"
            meta="12 times, last 3 min ago"
          >
            <span>
              <b>First seen</b> 2026-12-19 22:41 UTC
            </span>
            <span>
              <b>Where</b> tickets/close, guild 1317931106993180763
            </span>
          </ExpandableRow>
          <ExpandableRow rank="2" tag="jobs" summary="Bank interest failed: db down" meta="3 times, last 1 h ago">
            <span>
              <b>First seen</b> 2026-12-20 02:00 UTC
            </span>
          </ExpandableRow>
        </div>
      </Section>

      <Section title="Inputs and pickers">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 24, alignItems: "start" }}>
          <Field label="Search" hint="Leading icon on search inputs.">
            {(id) => <Input id={id} icon="search" placeholder="Search members" />}
          </Field>
          <Field
            label="Ticket name"
            error={name.length > 0 && name.length < 3 ? "Use at least 3 characters." : undefined}
            hint="Shown in the channel name."
          >
            {(id) => (
              <Input
                id={id}
                value={name}
                invalid={name.length > 0 && name.length < 3}
                onChange={(e) => setName(e.target.value)}
                placeholder="support"
              />
            )}
          </Field>
          <div className="fld">
            <span className="lb">Deadline</span>
            <DatePicker label="Deadline" value={date} onChange={setDate} />
          </div>
          <div className="fld">
            <span className="lb">Daily limit</span>
            <Stepper label="daily limit" value={count} onChange={setCount} min={1} max={12} />
          </div>
        </div>
      </Section>

      <Section title="Tooltip and dialogs">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Tooltip text="Opens the server list">
            <Button variant="soft">Hover or focus me</Button>
          </Tooltip>
          <Button variant="soft" onClick={() => setDialog("form")}>
            Open dialog
          </Button>
          <Button variant="danger" onClick={() => setDialog("confirm")}>
            Delete…
          </Button>
        </div>
        <Modal
          open={dialog === "form"}
          onClose={() => setDialog("none")}
          title="Rename ticket category"
          description="Members see this name when they open a ticket."
          actions={
            <>
              <Button variant="quiet" onClick={() => setDialog("none")}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setDialog("none");
                  toast.ok("Category renamed");
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <Field label="Name">{(id) => <Input id={id} data-autofocus defaultValue="Support" />}</Field>
        </Modal>
        <ConfirmDialog
          open={dialog === "confirm"}
          title="Delete this automation?"
          description="Its history is kept for 30 days, then removed. This cannot be undone."
          confirmLabel="Delete"
          danger
          onClose={() => setDialog("none")}
          onConfirm={() => {
            setDialog("none");
            toast.ok("Automation deleted", { undo: () => toast.info("Restored") });
          }}
        />
      </Section>
    </>
  );
}

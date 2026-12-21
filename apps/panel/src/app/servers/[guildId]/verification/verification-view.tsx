"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createGate, setGateEnabled } from "@/app/servers/[guildId]/verification/actions";
import { number } from "@/lib/format";
import type { Gate, GateStatus, RiskReason, Verification, Verified } from "@/lib/panel-db/verification/verification-schema";
import {
  AutoRefresh,
  Banner,
  Button,
  ChannelDropdown,
  DataTable,
  Dropdown,
  EmptyState,
  Flag,
  Icon,
  Input,
  KpiStrip,
  PageHeader,
  Section,
  Status,
  Switch,
  Tag,
  Tile,
  useToast,
} from "@/v2";

const MAX_GATES = 10;
const STATUS: Record<GateStatus, string> = { pending: "Publishing…", posted: "Live", failed: "Failed" };
const hex = (color: number) => (color ? `#${color.toString(16).padStart(6, "0")}` : "var(--ink-3)");

const REASONS: Record<string, (count: number | null) => string> = {
  raid: (n) => `Took part in a raid ×${n ?? 1}`,
  nuke: (n) => `Mass-deleted channels or roles ×${n ?? 1}`,
  ban: (n) => `Banned from a server ×${n ?? 1}`,
  shared_ip: (n) => `${n ?? "Several"} other accounts verified from the same connection`,
  shared_fingerprint: (n) => `${n ?? "Several"} other accounts with the same browser`,
  proxy: () => "Connected through a VPN or proxy",
  automation: () => "Client looks like an automated tool",
};

const reasonText = (reason: RiskReason) => (REASONS[reason.code] ?? (() => reason.code))(reason.count);

/** "FR" → "France". Falls back to the code when the runtime does not know it. */
function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function RiskCell({ row }: Readonly<{ row: Verified }>) {
  if (row.riskScore < 40) {
    return <Status tone="ok">Low · {row.riskScore}</Status>;
  }

  return (
    <span title={row.riskReasons.map(reasonText).join("\n")}>
      <Status tone={row.riskScore >= 70 ? "bad" : "warn"}>
        {row.riskScore >= 70 ? "High" : "Medium"} · {row.riskScore}
      </Status>
    </span>
  );
}

function RoleChip({ name, color }: Readonly<{ name: string | null; color: number }>) {
  return (
    <span className="vf-role">
      <i style={{ background: hex(color) }} aria-hidden="true" />
      {name ? name : <em>Deleted role</em>}
    </span>
  );
}

/** The server's gates (create, close or reopen one) and the latest verifications with their risk. */
export function VerificationView({
  guildId,
  serverName,
  verification,
}: Readonly<{ guildId: string; serverName: string; verification: Verification }>) {
  const toast = useToast();
  const [data, setData] = useState(verification);
  const [pending, start] = useTransition();
  const [now] = useState(() => Date.parse(verification.generatedAt));
  const { totals } = data;
  const open = data.gates.filter((gate) => gate.enabled).length;
  const assignable = data.roles.filter((role) => role.assignable);

  const [title, setTitle] = useState("Verification");
  const [label, setLabel] = useState("Verify");
  const [channelId, setChannelId] = useState<string | null>(data.channels[0]?.id ?? null);
  const [roleId, setRoleId] = useState<string | null>(null);
  const role = assignable.find((candidate) => candidate.id === roleId);
  const valid = title.trim() !== "" && label.trim() !== "" && channelId !== null && roleId !== null;

  function toggle(gate: Gate, enabled: boolean) {
    start(async () => {
      const result = await setGateEnabled(guildId, gate.id, enabled);

      if (result.ok) {
        setData(result.verification);
        toast.ok(enabled ? "Gate reopened" : "Gate closed", { key: gate.id });
      } else {
        toast.bad(result.error === "forbidden" ? "You cannot change this" : "The change could not be saved", { key: gate.id });
      }
    });
  }

  function create() {
    if (!valid || channelId === null || roleId === null) return;

    start(async () => {
      const result = await createGate(guildId, { title, buttonLabel: label, channelId, roleId });

      if (result.ok) {
        setData(result.verification);
        toast.ok("Gate created. The bot posts it within seconds", { key: "gate" });
      } else {
        toast.bad(
          result.error === "invalid"
            ? "Check the channel and the role: the bot must be able to write there and give that role"
            : "The gate could not be created",
          { key: "gate" },
        );
      }
    });
  }

  return (
    <div className="pg-verification">
      <AutoRefresh ms={data.gates.some((gate) => gate.status === "pending") ? 3000 : 30000} />
      <PageHeader
        title="Verification"
        description={`${serverName} · Anti-bot gate with a CAPTCHA, and the risk of each member who passes it`}
      />

      {totals.roleFailed > 0 && (
        <Banner
          tone="warn"
          title={`${number(totals.roleFailed)} verified ${totals.roleFailed === 1 ? "member" : "members"} did not get the role`}
        >
          The bot&apos;s role must sit above the gate&apos;s role and have Manage Roles.
        </Banner>
      )}

      <KpiStrip
        items={[
          { label: "Verified", value: number(totals.total), context: "since the gates were opened" },
          { label: "Last 30 days", value: number(totals.last30Days), context: "members who passed a gate" },
          { label: "Flagged at risk", value: number(totals.flagged), context: "score 40 or more, staff alerted" },
        ]}
      />

      <div className="cols2">
        <section className="col colA" aria-label="Gates">
          <div className="sh">
            <div>
              <h2 className="t">Gates</h2>
              <p>A gate is a message with a button. Closing it stops the button at once.</p>
            </div>
          </div>
          {data.gates.length === 0 ? (
            <EmptyState icon="shield" title="No gate yet" hint="Create one on the right and the bot posts it in the channel you choose." />
          ) : (
            <div className="feed">
              {data.gates.map((gate) => (
                <div className="row" key={gate.id}>
                  <Tile icon="shield" accent={gate.enabled && gate.status === "posted"} />
                  <span className="grow">
                    <b>{gate.title}</b>
                    <small className="vf-meta">
                      <span>{gate.channelName ? `#${gate.channelName}` : "Deleted channel"}</span>
                      <RoleChip name={gate.roleName} color={gate.roleColor} />
                      <span>{number(gate.verified)} verified</span>
                    </small>
                  </span>
                  {gate.status !== "posted" ? <Tag tone={gate.status === "failed" ? "bad" : undefined}>{STATUS[gate.status]}</Tag> : null}
                  <Switch
                    checked={gate.enabled}
                    disabled={pending || gate.status !== "posted"}
                    label={`${gate.title} is open`}
                    onChange={(next) => toggle(gate, next)}
                  />
                </div>
              ))}
            </div>
          )}
          {data.gates.some((gate) => gate.status === "failed") && (
            <p className="vf-hint bad">
              The bot cannot write in the channel of a failed gate. Create it again in another channel or fix its permissions.
            </p>
          )}
        </section>

        <section className="col colB" aria-label="New gate">
          <div className="sh">
            <div>
              <h2 className="t">New gate</h2>
              <p>
                {open} of {MAX_GATES} open gates used.
              </p>
            </div>
          </div>
          <div className="vf-form">
            <div className="vf-field">
              <div className="vf-lr">
                <span className="vf-lb">Title</span>
                <span className="vf-hn">{title.length}/80</span>
              </div>
              <Input
                aria-label="Title"
                maxLength={80}
                invalid={title.trim() === ""}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="vf-field">
              <div className="vf-lr">
                <span className="vf-lb">Button label</span>
                <span className="vf-hn">{label.length}/40</span>
              </div>
              <Input
                aria-label="Button label"
                maxLength={40}
                invalid={label.trim() === ""}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </div>
            <div className="vf-field">
              <span className="vf-lb">Channel</span>
              <ChannelDropdown label="Channel" value={channelId} channels={data.channels} onChange={setChannelId} />
            </div>
            <div className="vf-field">
              <div className="vf-lr">
                <span className="vf-lb">Role given</span>
                <span className="vf-hn">Only roles the bot can give</span>
              </div>
              <Dropdown
                label="Role given"
                placeholder="Choose a role"
                value={roleId}
                options={assignable.map((candidate) => ({ value: candidate.id, label: candidate.name }))}
                onChange={setRoleId}
              />
              {assignable.length === 0 && (
                <p className="vf-hint">
                  The bot cannot give any role yet. Give it Manage Roles and place its role above the role to give; this list updates within
                  a few minutes.
                </p>
              )}
            </div>
            <div className="vf-preview" aria-label="Preview of the message">
              <b>{title.trim() || "Verification"}</b>
              <span>
                Members press <em>{label.trim() || "Verify"}</em>, pass a CAPTCHA on a web page
                {role ? (
                  <>
                    {" "}
                    and get <RoleChip name={role.name} color={role.color} />
                  </>
                ) : null}
                .
              </span>
            </div>
            <Button icon="plus" disabled={!valid || pending || open >= MAX_GATES} onClick={create}>
              Create gate
            </Button>
          </div>
        </section>
      </div>

      <Section
        title="Latest verifications"
        caption="Member, date and risk only. IP addresses, browsers and fingerprints are never shown to staff."
      >
        <DataTable
          label="Latest verifications"
          rows={data.recent}
          rowKey={(row) => `${row.memberId}-${row.verifiedAt}`}
          empty={{ icon: "shield", title: "Nobody has passed a gate yet", hint: "Members appear here as soon as they pass one." }}
          columns={[
            { key: "member", label: "Member", role: "title", width: "1.4fr", cell: (row) => row.name ?? row.memberId },
            { key: "risk", label: "Risk", role: "status", cell: (row) => <RiskCell row={row} /> },
            {
              key: "role",
              label: "Role",
              width: "110px",
              cell: (row) => (row.roleGiven ? "Given" : <Status tone="bad">Not given</Status>),
            },
            {
              key: "country",
              label: "Country",
              width: "1fr",
              cell: (row) =>
                row.country ? (
                  <span className="vf-country">
                    <Flag code={row.country} />
                    {countryName(row.country)}
                  </span>
                ) : (
                  "—"
                ),
            },
            {
              key: "when",
              label: "When",
              numeric: true,
              width: "140px",
              cell: (row) => {
                const minutes = Math.max(0, Math.round((now - Date.parse(row.verifiedAt)) / 60_000));
                return minutes < 60
                  ? `${minutes} min ago`
                  : minutes < 1_440
                    ? `${Math.round(minutes / 60)} h ago`
                    : `${Math.round(minutes / 1_440)} d ago`;
              },
            },
          ]}
        />
      </Section>

      <p className="vf-foot">
        <Icon name="shield" /> Verification data is kept for one year and is never erased by /me forget. See the{" "}
        <Link href="/docs/privacy-policy">Privacy Policy</Link> for who can read what.
      </p>
    </div>
  );
}

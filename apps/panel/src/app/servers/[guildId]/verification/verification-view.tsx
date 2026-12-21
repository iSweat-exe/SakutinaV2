"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setGateEnabled } from "@/app/servers/[guildId]/verification/actions";
import { number } from "@/lib/format";
import type { Gate, RiskReason, Verification, Verified } from "@/lib/panel-db/verification/verification-schema";
import { AutoRefresh, Banner, DataTable, KpiStrip, PageHeader, Section, Status, Switch, Tag, useToast } from "@/v2";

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

/** The server's gates (close or reopen one) and the latest verifications with their risk. */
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

  return (
    <div className="pg-verification">
      <AutoRefresh ms={30000} />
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
          { label: "Last 30 days", value: number(totals.last30Days) },
          { label: "Flagged at risk", value: number(totals.flagged), context: "score 40 or more, staff alerted" },
        ]}
      />

      <Section title="Gates" caption="Create one with /verification create. Closing a gate stops its button at once.">
        <DataTable
          label="Verification gates"
          rows={data.gates}
          rowKey={(gate) => gate.id}
          empty={{ icon: "shield", title: "No gate yet", hint: "Run /verification create in Discord to publish the first one." }}
          columns={[
            { key: "title", label: "Gate", role: "title", width: "1.4fr", cell: (gate) => gate.title },
            { key: "role", label: "Role given", cell: (gate) => <Tag>{gate.roleId}</Tag> },
            { key: "verified", label: "Verified", numeric: true, width: "100px", cell: (gate) => number(gate.verified) },
            {
              key: "open",
              label: "Open",
              role: "status",
              width: "100px",
              cell: (gate) => (
                <Switch checked={gate.enabled} disabled={pending} label={`${gate.title} is open`} onChange={(next) => toggle(gate, next)} />
              ),
            },
          ]}
        />
      </Section>

      <Section
        title="Latest verifications"
        caption="Member, date and risk only. IP addresses, browsers and fingerprints are never shown to staff."
      >
        <DataTable
          label="Latest verifications"
          rows={data.recent}
          rowKey={(row) => `${row.memberId}-${row.verifiedAt}`}
          empty={{ icon: "shield", title: "Nobody has passed a gate yet" }}
          columns={[
            { key: "member", label: "Member", role: "title", width: "1.4fr", cell: (row) => row.name ?? row.memberId },
            { key: "risk", label: "Risk", role: "status", cell: (row) => <RiskCell row={row} /> },
            {
              key: "role",
              label: "Role",
              width: "110px",
              cell: (row) => (row.roleGiven ? "Given" : <Status tone="bad">Not given</Status>),
            },
            { key: "country", label: "Country", width: "90px", cell: (row) => row.country ?? "—" },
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

      <p className="sub">
        Verification data is kept for one year and is never erased by /me forget. See the{" "}
        <Link href="/docs/privacy-policy">Privacy Policy</Link> for who can read what.
      </p>
    </div>
  );
}

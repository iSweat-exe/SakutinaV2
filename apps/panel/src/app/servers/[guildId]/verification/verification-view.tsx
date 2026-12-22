"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createGate, setGateEnabled } from "@/app/servers/[guildId]/verification/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import type { Gate, GateStatus, RiskReason, Verification, Verified } from "@/lib/panel-db/verification/verification-schema";
import {
  AutoRefresh,
  Banner,
  Button,
  ChannelDropdown,
  Dropdown,
  EmptyState,
  Flag,
  Icon,
  Input,
  KpiStrip,
  PageHeader,
  SaveStatus,
  Status,
  Switch,
  Tag,
  Tile,
  useToast,
} from "@/v2";
import { useDialog } from "@/v2/modal";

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

function MemberPicture({ row }: Readonly<{ row: Verified }>) {
  const url = memberAvatarUrl(row.memberId, row.avatar);

  return (
    <span className="pfp">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={url} alt="" />
      ) : (
        (row.name ?? row.memberId).slice(0, 2).toUpperCase()
      )}
    </span>
  );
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

/** The server's gates (create, close or reopen one) and the latest verifications with their risk. */
export function VerificationView({
  guildId,
  serverName,
  verification,
}: Readonly<{ guildId: string; serverName: string; verification: Verification }>) {
  const toast = useToast();
  const [data, setData] = useState(verification);
  const [pending, start] = useTransition();
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => Date.parse(verification.generatedAt));
  const { totals } = data;
  const open = data.gates.filter((gate) => gate.enabled).length;
  const assignable = data.roles.filter((role) => role.assignable);

  const [title, setTitle] = useState("Verification");
  const [label, setLabel] = useState("Verify");
  const [channelId, setChannelId] = useState<string | null>(data.channels[0]?.id ?? null);
  const [roleId, setRoleId] = useState<string | null>(null);
  const why =
    open >= MAX_GATES
      ? `Close a gate first: ${MAX_GATES} are open`
      : title.trim() === ""
        ? "Give the gate a title"
        : label.trim() === ""
          ? "Give the button a label"
          : channelId === null
            ? "Choose a channel"
            : roleId === null
              ? "Choose a role to continue"
              : "";
  const valid = why === "";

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
        setCreating(false);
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
      >
        <Button onClick={() => setCreating(true)}>
          <Icon name="plus" />
          New gate
        </Button>
        <SaveStatus state={pending ? "saving" : "saved"} />
      </PageHeader>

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

      <section aria-label="Gates">
        <div className="sh">
          <div>
            <h2 className="t">Gates</h2>
            <p>A gate is a message with a button. Closing it stops the button at once.</p>
          </div>
          <div className="quota">
            <span>
              {open} of {MAX_GATES} open gates used
            </span>
            <span className="qb">
              <i style={{ width: `${Math.min(100, (open / MAX_GATES) * 100)}%` }} />
            </span>
          </div>
        </div>
        {data.gates.length === 0 ? (
          <EmptyState icon="shield" title="No gate yet" hint="Create one and the bot posts it in the channel you choose." />
        ) : (
          <div className="gates">
            {data.gates.map((gate) => (
              <article className="gate" key={gate.id}>
                <div className="gi">
                  <Tile icon="shield" accent={gate.enabled && gate.status === "posted"} />
                  <div className="grow">
                    <b>{gate.title}</b>
                    <small>{gate.channelName ? `#${gate.channelName}` : "Deleted channel"}</small>
                  </div>
                  <span className={gate.status === "failed" ? "tag bad" : gate.enabled ? "tag ac" : "tag"}>
                    {gate.status !== "posted" ? STATUS[gate.status] : gate.enabled ? "Open" : "Closed"}
                  </span>
                  <Switch
                    checked={gate.enabled}
                    disabled={pending || gate.status !== "posted"}
                    label={`Gate open: ${gate.title}`}
                    onChange={(next) => toggle(gate, next)}
                  />
                </div>
                <dl className="gfacts">
                  <div>
                    <dt>Role given</dt>
                    <dd>
                      <i className="rdot" style={{ background: hex(gate.roleColor) }} aria-hidden="true" />
                      {gate.roleName ?? "Deleted role"}
                    </dd>
                  </div>
                  <div>
                    <dt>Verified</dt>
                    <dd>{number(gate.verified)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
        {data.gates.some((gate) => gate.status === "failed") && (
          <p className="vf-hint bad">
            The bot cannot write in the channel of a failed gate. Create it again in another channel or fix its permissions.
          </p>
        )}
      </section>

      <section className="sub2" aria-label="Latest verifications">
        <div className="sh">
          <div>
            <h2 className="t">Latest verifications</h2>
            <p>Member, date and risk only. IP addresses, browsers and fingerprints are never shown to staff.</p>
          </div>
        </div>
        {data.recent.length === 0 ? (
          <EmptyState icon="shield" title="Nobody has passed a gate yet" hint="Members appear here as soon as they pass one." />
        ) : (
          <div className="vxvt" role="table">
            <div className="vxvr vxvh" role="row">
              <span role="columnheader">Member</span>
              <span role="columnheader">Risk</span>
              <span role="columnheader">Role</span>
              <span role="columnheader">Country</span>
              <span role="columnheader">When</span>
            </div>
            {data.recent.map((row) => (
              <div className="vxvr" role="row" key={`${row.memberId}-${row.verifiedAt}`}>
                <span className="vxvm" role="cell">
                  <MemberPicture row={row} />
                  <span className="vxid">
                    <b>{row.name ?? "Unknown member"}</b>
                    <small title="Discord user ID">{row.memberId}</small>
                  </span>
                </span>
                <span role="cell">
                  <RiskCell row={row} />
                </span>
                <span role="cell">
                  <span className={row.roleGiven ? "tag ac" : "tag bad"}>{row.roleGiven ? "Given" : "Not given"}</span>
                </span>
                <span className="vxvc" role="cell">
                  {row.country ? (
                    <>
                      <Flag code={row.country} />
                      {countryName(row.country)}
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <time role="cell" dateTime={row.verifiedAt}>
                  {ago(now, row.verifiedAt)}
                </time>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="vf-foot">
        <Icon name="shield" />
        <span>
          Verification data is kept for one year and is never erased by /me forget. See the{" "}
          <Link href="/docs/privacy-policy">Privacy Policy</Link> for who can read what.
        </span>
      </p>
      {creating && (
        <Drawer title="New gate" description={`${open} of ${MAX_GATES} open gates used.`} onClose={() => setCreating(false)}>
          <div className="vxvb">
            <div className="vf-field">
              <div className="vf-lr">
                <span className="vf-lb">Title</span>
                <span className="vf-hn">{title.length}/80</span>
              </div>
              <Input
                data-autofocus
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
          </div>
          <footer>
            <span className="why" role="status">
              {why}
            </span>
            <Button variant="quiet" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button disabled={!valid || pending} onClick={create}>
              <Icon name="plus" />
              Create gate
            </Button>
          </footer>
        </Drawer>
      )}
    </div>
  );
}

function ago(now: number, iso: string): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1_440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1_440)} d ago`;
}

/** The side panel of the mockup: the gate form slides in from the right. */
function Drawer({
  title,
  description,
  onClose,
  children,
}: Readonly<{ title: string; description: string; onClose: () => void; children: React.ReactNode }>) {
  const { dialog, onKeyDown } = useDialog(onClose);
  return (
    <div className="ov vov" onKeyDown={onKeyDown} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="vdr" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog}>
        <header>
          <div className="grow">
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          <button type="button" className="icb" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

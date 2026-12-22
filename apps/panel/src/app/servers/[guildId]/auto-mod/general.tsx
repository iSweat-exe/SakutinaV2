"use client";

import { ChannelDropdown, type ChannelOption } from "@/v2/channel-dropdown";
import { Chips, type Named } from "./chips";

/** What applies to every rule. Not in the mockup: the settings existed before and are still honoured by the bot. */
export function General({
  logChannelId,
  exemptRoleIds,
  channels,
  roles,
  onChange,
}: Readonly<{
  logChannelId: string | null;
  exemptRoleIds: readonly string[];
  channels: readonly ChannelOption[];
  roles: readonly Named[];
  onChange: (logChannelId: string | null, exemptRoleIds: readonly string[], message: string) => void;
}>) {
  return (
    <section className="amgen" aria-label="Reports and exemptions">
      <div className="sh">
        <div>
          <h2 className="t">Reports and exemptions</h2>
          <p>Moderators and administrators are never affected.</p>
        </div>
      </div>
      <div className="set">
        <span className="grow">
          <b>Report channel</b>
          <small>Each removal is reported there: member, channel and rule, never the message.</small>
        </span>
        <div className="amgen-pick">
          <ChannelDropdown
            label="Report channel"
            value={logChannelId}
            channels={channels}
            onChange={(next) => onChange(next, exemptRoleIds, "Report channel saved")}
          />
        </div>
      </div>
      <div className="set">
        <span className="grow">
          <b>Skipped by every rule</b>
          <small>Members with these roles are never filtered.</small>
        </span>
        <Chips
          items={roles}
          value={exemptRoleIds}
          add="Add role"
          onAdd={(role) => onChange(logChannelId, [...exemptRoleIds, role.id], `${role.name} skipped by every rule`)}
          onRemove={(role) =>
            onChange(
              logChannelId,
              exemptRoleIds.filter((id) => id !== role.id),
              `${role.name} no longer skipped`,
            )
          }
        />
      </div>
    </section>
  );
}

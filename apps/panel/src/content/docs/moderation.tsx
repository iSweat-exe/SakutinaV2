import { Code, P, Table, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const moderation: DocPage = {
  slug: "moderation",
  title: "Moderation and security",
  summary: "Tools for moderators, an auto-moderator and an anti-raid lockdown, all logged.",
  sections: [
    {
      id: "commands",
      title: "Moderator commands",
      body: (
        <Table
          head={["Command", "Minimum role", "What it does"]}
          rows={[
            [<Code key="a">/mod warn</Code>, "Moderator", "Warns a member (kept one year, or until /mod unwarn)"],
            [<Code key="b">/mod timeout</Code>, "Moderator", "Silences a member for a duration"],
            [<Code key="c">/mod kick</Code>, "Moderator", "Removes a member"],
            [<Code key="d">/mod ban</Code>, "Administrator", "Bans a member, optionally deleting recent messages"],
            [<Code key="e">/mod purge</Code>, "Moderator", "Deletes recent messages (those older than 14 days cannot be deleted)"],
          ]}
        />
      ),
    },
    {
      id: "guardrails",
      title: "Guardrails",
      body: (
        <UL>
          <li>Nobody can sanction a member whose highest role is equal to or above theirs, the server owner, or the bot.</li>
          <li>The target receives a private message when possible; a closed inbox never blocks the sanction.</li>
          <li>Every moderation action is written in the audit log with its author, target and reason.</li>
        </UL>
      ),
    },
    {
      id: "automod",
      title: "Auto-Mod",
      body: (
        <P>
          The auto-moderator removes spam, links, invites, excessive capitals and forbidden words, and can time the author out. You choose
          each rule, the exempt roles and a log channel on the Auto-Mod page. The bot reads a message to apply the rules and never keeps it.
        </P>
      ),
    },
    {
      id: "anti-raid",
      title: "Anti-Raid",
      body: (
        <P>
          The anti-raid detects a burst of arrivals and can remove the new accounts and <strong>lock the server down</strong>: it records
          the channel permissions, limits who can write, and restores exactly what it changed afterwards (<Code>/server lockdown</Code> and{" "}
          <Code>/server unlock</Code>).
        </P>
      ),
    },
    {
      id: "phaethon",
      title: "Phaethon",
      body: (
        <P>
          Phaethon gives administrators a profile of a member made only of metadata (counters, durations, public names and dates): when they
          are active, who they talk to, how recent their account is. It can alert on suspicious newcomers. It never reads or stores what
          members write. See the <Code>/phaethon</Code> commands, reserved for administrators.
        </P>
      ),
    },
  ],
};

import { Code, P, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const community: DocPage = {
  slug: "community",
  title: "Community tools",
  summary: "Tickets, welcome messages, role panels, polls, invite counters and presence statistics.",
  sections: [
    {
      id: "tickets",
      title: "Tickets",
      body: (
        <P>
          <Code>/ticket panel</Code> posts a button that opens a private channel with your support team. <Code>/ticket close</Code>,{" "}
          <Code>add</Code> and <Code>remove</Code> manage it. Closed tickets are deleted after 30 days and no transcript is kept.
        </P>
      ),
    },
    {
      id: "onboarding",
      title: "Onboarding",
      body: (
        <>
          <P>
            Automatic roles, a welcome message in a channel, a private welcome message and a farewell message. Messages accept these
            variables:
          </P>
          <UL>
            <li>
              <Code>{"{user}"}</Code>: mention of the member
            </li>
            <li>
              <Code>{"{name}"}</Code>: display name
            </li>
            <li>
              <Code>{"{server}"}</Code>: server name
            </li>
            <li>
              <Code>{"{count}"}</Code>: number of members
            </li>
          </UL>
        </>
      ),
    },
    {
      id: "role-panels",
      title: "Role panels",
      body: (
        <P>
          Buttons that let members give themselves or remove a role. You compose the panel in the dashboard and the bot publishes it, in
          “toggle” mode or “one role only” mode.
        </P>
      ),
    },
    {
      id: "polls",
      title: "Polls",
      body: (
        <P>
          <Code>/poll create</Code> starts a native Discord poll with up to 6 choices, for 1 hour to 7 days, with optional multiple answers.
        </P>
      ),
    },
    {
      id: "invites",
      title: "Invite counter",
      body: (
        <>
          <P>
            The bot knows <strong>who invited whom</strong>. When a member joins, it compares the server’s invite usage with the previous
            snapshot and records which invite, and so which member, brought them. For every inviter it keeps three numbers: how many members
            arrived thanks to them, how many are still on the server, and how many left.
          </P>
          <UL>
            <li>
              <Code>/invites show</Code>: your counter (or another member’s), who invited you, and your latest invitees.
            </li>
            <li>
              <Code>/invites top</Code>: the ten members who brought the most people who stayed.
            </li>
            <li>
              Dashboard, <strong>Invites</strong> page: the full leaderboard, and a reset for one member or for the whole server (logged in
              the audit log).
            </li>
          </UL>
          <P>
            A member counts once, even if they leave and come back. When the bot cannot tell which invite was used (several at the same
            moment, or a vanity URL), it prefers to attribute nothing rather than attribute wrongly. The bot needs the Manage Server
            permission, and only counts arrivals that happen while it is on the server.
          </P>
        </>
      ),
    },
    {
      id: "presence",
      title: "Presence tracking",
      body: (
        <P>
          When the operator enables the Presence intent, the dashboard <strong>Presence</strong> page shows, over the last 14 days, how many
          hours your members spend online, idle, on do-not-disturb or offline, day by day, and the most played activities. Only totals are
          shown: no member is named on this page.
        </P>
      ),
    },
    {
      id: "changelog",
      title: "Release notes",
      body: (
        <P>
          Choose a channel on the Changelog page and the bot announces each new version once. Only the latest announcement stays: the bot
          deletes the previous one, so the channel always shows the current notes. Older notes remain readable with{" "}
          <Code>/bot changelog</Code>.
        </P>
      ),
    },
  ],
};

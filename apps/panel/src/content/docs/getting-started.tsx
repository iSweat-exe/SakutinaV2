import { A, Callout, Code, OL, P, Table, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const gettingStarted: DocPage = {
  slug: "getting-started",
  title: "Getting started",
  summary: "Add Sakutina to your server and set it up in a few minutes.",
  sections: [
    {
      id: "add-the-bot",
      title: "Add the bot",
      body: (
        <>
          <OL>
            <li>
              Invite Sakutina with the link its owner publishes. You need the <strong>Manage Server</strong> permission on the server.
            </li>
            <li>
              Keep the permissions the invite proposes. Each one has a reason (see below), and a missing one only disables the feature that
              needs it.
            </li>
            <li>
              Type <Code>/config start</Code> in any channel: the bot answers you privately with a link to the dashboard.
            </li>
          </OL>
          <Table
            head={["Permission", "What it is used for"]}
            rows={[
              ["Manage Server", "Reading invites to count who invited whom."],
              ["Manage Roles", "Welcome roles, role panels, shop roles and the anti-nuke."],
              ["Manage Channels", "Tickets, temporary voice channels and rebuilding channels after a nuke."],
              ["View Audit Log", "The anti-nuke: knowing who deleted or banned."],
              ["Manage Webhooks", "Deleting the webhooks an attacker creates."],
              ["Moderate Members, Kick, Ban", "Moderation commands, the auto-moderator and the anti-raid."],
              ["Manage Messages", "Deleting messages caught by the auto-moderator and /mod purge."],
              ["Send Messages, Embed Links, Use Application Commands", "Everything the bot says."],
            ]}
          />
        </>
      ),
    },
    {
      id: "sign-in",
      title: "Open the dashboard",
      body: (
        <>
          <P>
            Open the dashboard from <Code>/config start</Code>, or go to <A href="/servers">your servers</A>, and sign in with Discord. The
            dashboard lists the servers where the bot is present <em>and</em> where you can manage the server (Administrator or Manage
            Server). Anyone else sees nothing.
          </P>
          <Callout title="Who can change settings?">
            <P>
              The database itself checks your Discord identity on every request, so a page cannot be opened by someone who does not manage
              the server. Every change is written in the server’s audit log with its author.
            </P>
          </Callout>
        </>
      ),
    },
    {
      id: "first-steps",
      title: "Recommended first steps",
      body: (
        <UL>
          <li>
            <strong>Alerts channel</strong>: pick the channel that receives security alerts, from the Modules page or with{" "}
            <Code>/server alerts</Code>.
          </li>
          <li>
            <strong>Roles</strong>: tell the bot which roles are administrators and moderators.
          </li>
          <li>
            <strong>Onboarding</strong>: write a welcome message and choose the roles given to new members.
          </li>
          <li>
            <strong>Tickets</strong>: choose a support role and a category, then run <Code>/ticket panel</Code> in the channel where members
            should open tickets.
          </li>
          <li>
            <strong>Auto-Mod and Anti-Raid</strong>: turn on the filters you want. Nothing is on until you choose.
          </li>
          <li>
            <strong>Economy</strong>: the defaults work as they are. Adjust the currency name, salaries and casino limits when you are
            ready.
          </li>
          <li>
            <strong>Changelog</strong>: choose a channel to receive the bot’s release notes. Only the latest note stays posted: the bot
            deletes the previous one.
          </li>
        </UL>
      ),
    },
    {
      id: "intents",
      title: "Privileged intents (self-hosting)",
      body: (
        <P>
          If you run your own copy of the bot, enable the <strong>Server Members</strong> and <strong>Message Content</strong> intents in
          the Discord developer portal. Presence tracking is optional and needs the <strong>Presence</strong> intent plus{" "}
          <Code>TRACK_PRESENCE=true</Code>.
        </P>
      ),
    },
  ],
};

import { A, Code, P, Table, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const privacy: DocPage = {
  slug: "privacy-policy",
  title: "Privacy Policy",
  summary: "What Sakutina collects, why, how long it keeps it, and how you can erase it. Last updated: 11 December 2026.",
  sections: [
    {
      id: "overview",
      title: "Overview",
      body: (
        <>
          <P>
            Sakutina follows a simple principle: <strong>the content of your messages is never written to the database</strong>. The bot
            keeps counts, dates and identifiers, only for the features that need them, and only for as long as listed below. This policy
            explains the data of the bot and of its dashboard.
          </P>
          <P>
            The Operator of the bot is the data controller for the data described here. Server administrators decide which modules are
            active on their server and are responsible for informing their members.
          </P>
        </>
      ),
    },
    {
      id: "what-we-collect",
      title: "What we collect",
      body: (
        <Table
          head={["Data", "Why", "How long"]}
          rows={[
            [
              "Discord identifiers (user, server, channel, role) and public profile data: username, display name, avatar, role names",
              "To run every feature and show members in the dashboard",
              "While you are on the server; the profile of a member who left is deleted after 30 days",
            ],
            [
              "Activity counters: number of messages, length of messages, replies, attachments, mentions, reactions, time in voice, joins and leaves, per day and per channel",
              "Statistics, rankings, XP, quests and the activity analysis",
              "30 days (older detail is summarised by month, without content)",
            ],
            [
              "Economy: balance, bank, shares, transactions, shop purchases, inventory, boosts",
              "The game economy and its history",
              "Until you use /me forget or the server removes the bot",
            ],
            [
              "Progression: XP, level, achievements, quests, jobs",
              "Progression features",
              "Until /me forget; the event history is purged after a limited time",
            ],
            [
              "Invites: who invited a member (identifiers), the invite code, the date of arrival and of departure",
              "The invite counter and leaderboard",
              "Until reset by an administrator, until /me forget, or until the bot is removed",
            ],
            [
              "Presence, only if the operator enabled it: time online, idle, do-not-disturb or offline per day, and the names of games and activities",
              "Presence statistics and the Phaethon profile",
              "30 days. Custom status text and activity details are ignored",
            ],
            [
              "Moderation: warnings, timeouts, kicks, bans, with author, target, reason and date",
              "Moderation memory and accountability",
              "Warnings: one year or until removed. Audit log: 30 days. Neither is erased by /me forget",
            ],
            ["Tickets: number, author, dates (never a transcript)", "Support", "30 days after the ticket is closed"],
            [
              "Social: counters of interactions received, blocks, privacy choice, marriage (global)",
              "The social features",
              "Until reset by an administrator or /me forget",
            ],
            ["Suggestions: author identifier (never shown to anyone)", "Finding abuse", "30 days"],
            [
              "Dashboard sign-in: your Discord identity through Supabase Auth, session cookies",
              "To prove you manage a server",
              "While your session lasts",
            ],
          ]}
        />
      ),
    },
    {
      id: "messages",
      title: "Your messages",
      body: (
        <>
          <P>
            The bot receives messages to react to commands, keywords, games and the auto-moderator. It measures their length and counts
            attachments and mentions, then forgets the content. <strong>The content of a message is not stored.</strong>
          </P>
          <P>
            One exception, only on a server whose administrators turned on the <em>message log</em>: deleted and edited messages are copied
            in the <strong>memory of the bot</strong> (never in the database), up to 1,000 messages per server and 24 hours at most, then
            reposted in the log channel the administrators chose. This memory is wiped on restart, when the message is deleted, when the log
            is closed, and by <Code>/me forget</Code>.
          </P>
        </>
      ),
    },
    {
      id: "no-sale",
      title: "No sale, no advertising",
      body: (
        <UL>
          <li>We do not sell your data, rent it, or use it for advertising.</li>
          <li>We do not build profiles for anyone outside the server administrators of the servers you are on.</li>
          <li>Data is stored per server and is never shown to another server.</li>
        </UL>
      ),
    },
    {
      id: "who-sees",
      title: "Who can see your data",
      body: (
        <UL>
          <li>
            <strong>You</strong>, through the commands (<Code>/me stats</Code>, <Code>/economy balance</Code>…).
          </li>
          <li>
            <strong>Administrators</strong> of a server you are in, through the dashboard and a few admin commands (
            <Code>/server stats</Code>, <Code>/phaethon</Code>), for that server only.
          </li>
          <li>
            <strong>Moderators</strong> see the warnings and sanctions of the server they moderate.
          </li>
          <li>
            The <strong>Operator</strong>, to run and maintain the Service.
          </li>
          <li>
            The <strong>providers that host the Service</strong> (database, authentication, hosting, Discord itself), which process data for
            us.
          </li>
        </UL>
      ),
    },
    {
      id: "security",
      title: "Security",
      body: (
        <P>
          The dashboard has no database secret and reads no table directly: it calls functions that check your Discord identity and your
          right to manage the server on every request, and every change is logged with its author. All tables are protected by row-level
          security. No system is perfectly secure, and we cannot promise absolute security.
        </P>
      ),
    },
    {
      id: "your-rights",
      title: "Your rights and how to erase your data",
      body: (
        <>
          <P>
            Run <Code>/me forget</Code> and confirm. It erases, on every server where the bot is present, your counters, profile, economy
            (your balance returns to the server’s reserve), shop, progression, tickets, suggestions author, social counters, marriage and
            invite record, and your messages in the message-log memory. A short list in the dialog says what is kept and why: warnings and
            the audit log, which are needed for moderation and expire on their own.
          </P>
          <P>
            If you are in the European Union or the United Kingdom, you can also ask for access, correction, portability or erasure, or
            object to the processing, by contacting the Operator through the official Sakutina Discord server. You can complain to your data
            protection authority (the CNIL in France).
          </P>
        </>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: (
        <P>
          Discord requires users to be at least 13 years old (or the age required by their country). Sakutina does not knowingly collect
          data from anyone younger. Age-restricted commands are limited to channels marked age-restricted by Discord.
        </P>
      ),
    },
    {
      id: "changes",
      title: "Changes and contact",
      body: (
        <P>
          This policy can change; the date at the top shows the latest version and significant changes are announced in the release notes.
          See also the <A href="/docs/terms-of-service">Terms of Service</A>. Contact the Operator through the official Sakutina Discord
          server.
        </P>
      ),
    },
  ],
};

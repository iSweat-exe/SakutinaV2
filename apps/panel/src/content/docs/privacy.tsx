import { A, Code, P, Table, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const privacy: DocPage = {
  slug: "privacy-policy",
  title: "Privacy Policy",
  summary: "What Sakutina collects, why, how long it keeps it, and how you can erase it. Last updated: 21 December 2026.",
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
              "Anti-bot verification, only if you press a verification button: your Discord identifier, a keyed hash of your IP address, your user-agent, the time zone, language, platform, screen size and processor cores your browser reports, a hash of those fields, your country, a risk score with its reasons, the date, and whether you got the role. See “Anti-bot verification” below",
              "To tell humans from bots, and to warn server staff before a known raider or nuker can do harm",
              "One year, then deleted automatically. Not erased by /me forget",
            ],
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
      id: "verification",
      title: "Anti-bot verification",
      body: (
        <>
          <P>
            Server administrators can publish a verification button. Nothing below happens unless you press it, open the personal link the
            bot shows only to you, and press <em>Accept and verify</em> on that page, which lists the same information. The link works once
            and expires after 10 minutes.
          </P>
          <Table
            head={["Data", "Why", "How it is kept"]}
            rows={[
              [
                "Discord identifier of the member who pressed the button",
                "To give the role and to link the verification to an account",
                "Stored with the date and result",
              ],
              [
                "IP address",
                "To notice many accounts coming from one connection, and accounts already known for a raid, a nuke or a ban",
                "Never stored as is: it is turned into a keyed hash (HMAC-SHA256 with a secret salt only the bot holds) that cannot be read back, and the address is dropped. IPv6 addresses are reduced to their /64 prefix first. The address is also sent to Cloudflare to check the CAPTCHA",
              ],
              ["User-agent", "To spot scripts and automated tools", "Stored as your browser sent it"],
              [
                "Time zone, language, platform, screen size, number of processor cores",
                "To tell whether several accounts use the very same browser",
                "Stored as sent, and combined with the user-agent into a hash (fingerprint)",
              ],
              ["Country (deduced from the IP address by the hosting network)", "To explain a risk score", "Stored as a two-letter code"],
              [
                "Risk score (0–100) and reasons",
                "To alert the staff of the server when a member who passes a gate is tied to raids, nukes or bans",
                "Computed once and stored with the verification",
              ],
            ]}
          />
          <P>
            <strong>Risk is shared between servers.</strong> When the bot itself detects a raid it acted against, a ban, or a mass deletion
            of channels or roles, it records the fact against the Discord account. A fact weighs less as it ages (half after 120 days),
            counts at most 35 points per server, and also applies, at a lower weight, to other accounts verified from the same IP hash. If
            you later pass a gate on any server with a score of 40 or more, that server&apos;s staff receive an alert with the score and the
            kinds of facts (for example “raid ×2”). The alert names no server and no other account. Staff cannot add a fact by hand, and an
            owner of the bot can cancel a wrong one. <strong>No sanction is ever applied automatically</strong>: the staff decides.
          </P>
          <P>
            <strong>Who can read what.</strong> The staff of a server see, in the dashboard, only the member, the date, the risk score and
            its reasons, the country and whether the role was given: never the IP hash, the user-agent or the fingerprint. The Operator can
            read everything stored, and because the Operator holds the salt, they could check whether a given IP address matches a stored
            hash, but cannot list the addresses. Cloudflare (CAPTCHA) and our hosting and database providers process data on our behalf.
          </P>
          <P>
            <strong>Retention and erasure.</strong> Everything is deleted automatically after one year. <Code>/me forget</Code> does not
            erase it, so that an account known for a raid cannot wipe its history to escape detection. You can still ask the Operator for
            access to it, or for its erasure, as described in “Your rights”; such a request is examined against the security purpose above.
          </P>
        </>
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
          <li>
            Data is stored per server and is never shown to another server, with one exception: the anti-bot risk score described above,
            which warns staff of other servers without naming any server or account.
          </li>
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
            Administrators of a server see the members who passed its anti-bot gates (date, risk score and reasons, country), never their IP
            hash, user-agent or fingerprint.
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
            invite record, and your messages in the message-log memory. A short list in the dialog says what is kept and why: warnings, the
            audit log and the anti-bot verification records, which are needed for moderation and security and expire on their own.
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

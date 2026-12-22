import { Callout, Cards, P, Paths } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const introduction: DocPage = {
  slug: "introduction",
  title: "Introduction",
  summary:
    "Sakutina is a Discord bot with a web dashboard: economy, casino, quests, tickets, moderation and a community toolbox for your server.",
  sections: [
    {
      id: "about",
      title: "About Sakutina",
      body: (
        <>
          <P>
            Sakutina is a multi-server Discord bot: every server that invites it gets its own settings, its own economy and its own data,
            managed from slash commands and from a web dashboard.
          </P>
          <P>
            The bot does the work inside Discord. The dashboard is where administrators set it up: turn modules on and off, write the
            welcome message, choose the roles, read the statistics. Nothing is shared between servers.
          </P>
        </>
      ),
    },
    {
      id: "features",
      title: "Features",
      body: (
        <Cards
          items={[
            {
              title: "Economy and casino",
              icon: "coins",
              text: "Wallet, bank, daily reward, jobs, a shop and a stock market, plus slots, blackjack, roulette, poker and more.",
              href: "/docs/economy",
            },
            {
              title: "Progression",
              icon: "trophy",
              text: "XP and levels, achievements, daily and weekly quests, and a weekly quest the whole server completes together.",
              href: "/docs/progression",
            },
            {
              title: "Moderation and security",
              icon: "shield",
              text: "Warnings, timeouts, bans, an auto-moderator and an anti-raid lockdown, with a log of every action.",
              href: "/docs/moderation",
            },
            {
              title: "Community tools",
              icon: "users",
              text: "Tickets, welcome messages, role panels, polls, invite counters and presence statistics.",
              href: "/docs/community",
            },
            {
              title: "Custom messages",
              icon: "message",
              text: "Automatic replies to a keyword, with variables such as ${userBalance} that read the bot’s data.",
              href: "/docs/custom-messages",
            },
            {
              title: "Your data",
              icon: "lock",
              text: "How your data is handled, and how to erase it.",
              href: "/privacy",
            },
          ]}
        />
      ),
    },
    {
      id: "where-to-start",
      title: "Where to start",
      body: (
        <>
          <Paths
            items={[
              { who: "I run a server", text: "Set the bot up and turn modules on.", href: "/docs/getting-started" },
              { who: "I am a member", text: "See every command you can use.", href: "/docs/commands" },
              { who: "I have a question", text: "Read the frequently asked questions.", href: "/docs/faq" },
              { who: "I want the rules", text: "Read the Terms of Service.", href: "/terms" },
            ]}
          />
          <Callout title="Your data stays yours.">
            Message content is never stored, activity is kept 30 days, and /me forget erases your data.
          </Callout>
        </>
      ),
    },
  ],
};

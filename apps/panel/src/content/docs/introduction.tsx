import { A, Cards, P } from "@/components/docs/prose";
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
            Hello and welcome to the <strong>Sakutina</strong> documentation. Sakutina is a multi-server Discord bot: every server that
            invites it gets its own settings, its own economy and its own data, managed from slash commands and from a web dashboard.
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
      title: "Our top features",
      body: (
        <Cards
          items={[
            {
              title: "Economy and casino",
              text: "Wallet, bank, daily reward, jobs, a shop and a stock market, plus slots, blackjack, roulette, poker and more.",
              href: "/docs/economy",
            },
            {
              title: "Progression",
              text: "XP and levels, achievements, daily and weekly quests, and a weekly quest the whole server completes together.",
              href: "/docs/progression",
            },
            {
              title: "Moderation and security",
              text: "Warnings, timeouts, bans, an auto-moderator and an anti-raid lockdown, with a log of every action.",
              href: "/docs/moderation",
            },
            {
              title: "Community tools",
              text: "Tickets, welcome messages, role panels, polls, invite counters and presence statistics.",
              href: "/docs/community",
            },
            {
              title: "Custom messages",
              text: "Automatic replies to a keyword, with variables such as ${userBalance} that read the bot’s data.",
              href: "/docs/custom-messages",
            },
            {
              title: "Your data stays yours",
              text: "Message content is never stored, activity is kept 30 days, and /me forget erases what the bot knows about you.",
              href: "/docs/privacy-policy",
            },
          ]}
        />
      ),
    },
    {
      id: "where-to-start",
      title: "Where to start",
      body: (
        <P>
          Server owners and administrators: read <A href="/docs/getting-started">Getting started</A>. Members: the{" "}
          <A href="/docs/commands">command list</A> shows everything you can type. Questions and answers are in the{" "}
          <A href="/docs/faq">FAQ</A>, and the rules of use are in the <A href="/docs/terms-of-service">Terms of Service</A> and the{" "}
          <A href="/docs/privacy-policy">Privacy Policy</A>.
        </P>
      ),
    },
  ],
};

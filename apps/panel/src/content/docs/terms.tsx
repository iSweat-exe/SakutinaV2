import { A, Code, OL, P, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const terms: DocPage = {
  slug: "terms-of-service",
  title: "Terms of Service",
  summary: "The rules that apply when you add or use Sakutina. Last updated: 21 December 2026.",
  sections: [
    {
      id: "acceptance",
      title: "1. Acceptance",
      body: (
        <>
          <P>
            These Terms govern your use of the Sakutina Discord bot, its web dashboard and its documentation (the “Service”), operated by
            its owner (the “Operator”). By adding the bot to a server, using a command, or signing in to the dashboard, you accept these
            Terms. If you do not accept them, do not use the Service.
          </P>
          <P>
            You must also follow the <A href="/docs/privacy-policy">Privacy Policy</A>, Discord’s Terms of Service and Community Guidelines,
            and the age requirements of Discord. Discord is a separate service; the Operator is not affiliated with it.
          </P>
        </>
      ),
    },
    {
      id: "the-service",
      title: "2. The Service",
      body: (
        <P>
          Sakutina offers, per Discord server, a game economy, a casino, quests and jobs, moderation and security tools, tickets, welcome
          messages, role panels, polls, invite counters, presence statistics and custom messages. Features can be added, changed or removed
          at any time, and some depend on permissions you grant the bot.
        </P>
      ),
    },
    {
      id: "servers-administrators",
      title: "3. Servers and administrators",
      body: (
        <UL>
          <li>
            Only people who manage a server (Administrator or Manage Server) can add the bot and change its settings in the dashboard.
          </li>
          <li>
            Administrators are responsible for how the bot is configured on their server, for the roles they give it, and for informing
            their members of the data it processes.
          </li>
          <li>
            Administrators must obey the law and Discord’s rules. In particular, age-restricted features such as <Code>/nsfw</Code> must
            only be used in channels marked age-restricted, and must stay off on servers with minors.
          </li>
          <li>
            Removing the bot from a server stops the processing for that server. Settings and data of that server may be deleted afterwards.
          </li>
        </UL>
      ),
    },
    {
      id: "acceptable-use",
      title: "4. Acceptable use",
      body: (
        <>
          <P>You agree not to:</P>
          <UL>
            <li>use the Service to harass, threaten, doxx or discriminate against anyone, or to break the law or Discord’s rules;</li>
            <li>
              exploit bugs, use scripts or multiple accounts to gain coins, XP or rewards unfairly, or interfere with other members’
              enjoyment;
            </li>
            <li>
              attempt to access data of another server or another member, probe or overload the Service, or work around its limits and
              permissions;
            </li>
            <li>reverse engineer the Service beyond what the law allows, or use it to build a competing service from its data;</li>
            <li>
              use the moderation tools to abuse members, or use the invite and presence statistics to profile people in ways that are
              unlawful.
            </li>
          </UL>
        </>
      ),
    },
    {
      id: "verification",
      title: "Anti-bot verification",
      body: (
        <>
          <P>
            A server may require you to pass an anti-bot verification to get a role. It is optional for you: if you do not accept it, close
            the page and you will not get the role. By pressing “Accept and verify” you confirm that you have read the{" "}
            <A href="/docs/privacy-policy">Privacy Policy</A>, which lists what is recorded, why, who can read it and for how long, and that
            you accept it.
          </P>
          <UL>
            <li>You must not try to get around the verification: automated tools, shared or sold links, or several accounts on purpose.</li>
            <li>A risk score is an indication given to the server staff. It is not a sanction and it can be wrong; the staff decides.</li>
            <li>
              The records are kept for one year and are not erased by <Code>/me forget</Code>, as the Privacy Policy explains.
            </li>
          </UL>
        </>
      ),
    },
    {
      id: "virtual-items",
      title: "5. Virtual coins and items",
      body: (
        <P>
          Coins, items, XP, rewards and casino results are virtual and exist only inside a server’s game. They have no monetary value,
          cannot be bought with or exchanged for money, and are not property of the member. Administrators can adjust or reset them, and the
          Operator can correct balances after a bug or an abuse. Casino games use virtual coins only; the Service is not a gambling service.
        </P>
      ),
    },
    {
      id: "moderation-enforcement",
      title: "6. Suspension",
      body: (
        <P>
          The Operator can restrict a member, remove the bot from a server, or deny access to the Service, with or without notice, if these
          Terms are broken, if the law requires it, or to protect the Service and other users.
        </P>
      ),
    },
    {
      id: "availability",
      title: "7. Availability and warranty",
      body: (
        <P>
          The Service is provided “as is” and “as available”, without warranty of any kind, to the extent allowed by law. It can be
          interrupted for maintenance, updates, or because of Discord or hosting providers. Data can be lost despite reasonable care: do not
          rely on the Service for anything critical.
        </P>
      ),
    },
    {
      id: "liability",
      title: "8. Liability",
      body: (
        <P>
          To the extent allowed by law, the Operator is not liable for indirect or consequential damage, for the content members post on
          Discord, for actions of server administrators or moderators, or for the loss of virtual items. Nothing in these Terms limits a
          liability that cannot be limited by law.
        </P>
      ),
    },
    {
      id: "changes",
      title: "9. Changes to these Terms",
      body: (
        <P>
          These Terms can change. The date at the top shows the latest version. Significant changes are announced in the release notes (
          <Code>/bot changelog</Code>). Using the Service after a change means you accept it.
        </P>
      ),
    },
    {
      id: "law",
      title: "10. Governing law and contact",
      body: (
        <OL>
          <li>These Terms are governed by French law, without affecting the mandatory consumer rights of your country of residence.</li>
          <li>Questions, reports and requests about these Terms go to the Operator through the official Sakutina Discord server.</li>
        </OL>
      ),
    },
  ],
};

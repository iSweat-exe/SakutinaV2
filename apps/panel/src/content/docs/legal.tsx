import type { ReactNode } from "react";
import type { DocPage } from "./types";

/** The legal pages, with the texts of the design. The bracketed fields are still to be filled in by the publisher. */

const Fill = ({ children }: Readonly<{ children: ReactNode }>) => <span className="fill">[{children}]</span>;
const draft = (
  <p className="draft">
    <b>Draft.</b> Complete the fields in brackets and have the text checked before publishing.
  </p>
);
const Out = ({ href, children }: Readonly<{ href: string; children: ReactNode }>) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

export const legalNotice: DocPage = {
  slug: "legal-notice",
  href: "/legal-notice",
  title: "Legal notice",
  summary: "Who publishes and hosts this site.",
  custom: draft,
  sections: [
    {
      id: "publisher",
      title: "Publisher",
      body: (
        <>
          <p>
            This website is published by <Fill>Name or company name</Fill>, <Fill>legal form, registration number, if any</Fill>.
          </p>
          <p>
            Address: <Fill>postal address</Fill>
            <br />
            Email: <Fill>contact email</Fill>
            <br />
            Phone: <Fill>phone number</Fill>
          </p>
          <p>
            Publication director: <Fill>full name</Fill>
          </p>
        </>
      ),
    },
    {
      id: "hosting",
      title: "Hosting",
      body: (
        <p>
          The website is hosted by <Fill>host name</Fill>, <Fill>host address</Fill>, <Fill>host phone number</Fill>.
        </p>
      ),
    },
    {
      id: "intellectual-property",
      title: "Intellectual property",
      body: (
        <>
          <p>
            The Sakutina name, its interface and the content of this site belong to the publisher unless stated otherwise. Do not copy them
            without permission.
          </p>
          <p>Sakutina is an independent bot. It is not affiliated with, or endorsed by, Discord Inc.</p>
        </>
      ),
    },
    {
      id: "report",
      title: "Report content",
      body: (
        <p>
          To report unlawful content or an abuse of the bot, write to <Fill>contact email</Fill> with the server, the message concerned and
          why you are reporting it.
        </p>
      ),
    },
  ],
};

export const termsOfUse: DocPage = {
  slug: "terms",
  href: "/terms",
  title: "Terms of Service",
  summary: "The rules for using Sakutina. Last updated December 21, 2026.",
  custom: draft,
  sections: [
    {
      id: "using",
      title: "Using the service",
      body: (
        <p>
          By adding Sakutina to a server or using its commands, you accept these terms and{" "}
          <Out href="https://discord.com/terms">Discord’s own terms</Out>. If you do not, remove the bot and stop using it.
        </p>
      ),
    },
    {
      id: "administrators",
      title: "Server administrators",
      body: (
        <>
          <p>
            You are responsible for how the bot is configured on your server: the modules you switch on, the sanctions you set and telling
            your members what applies.
          </p>
          <p>
            Automatic protection and restoration can fail or act by mistake. Keep your own backup of anything you cannot afford to lose.
            Deleted messages cannot be restored.
          </p>
        </>
      ),
    },
    {
      id: "coins",
      title: "Virtual coins and casino",
      body: (
        <>
          <p>Coins, items and casino winnings have no monetary value. They cannot be bought, sold or exchanged for money.</p>
          <p>Virtual trading uses market quotes as a game. It is not financial advice.</p>
        </>
      ),
    },
    {
      id: "forbidden",
      title: "Forbidden use",
      body: (
        <>
          <ul>
            <li>Using the bot to harass, spam or break the law.</li>
            <li>Exploiting a bug or automating commands to gain an advantage.</li>
            <li>Trying to disrupt the service or reach data that is not yours.</li>
          </ul>
          <p>Access can be restricted for a user or a server that breaks these rules.</p>
        </>
      ),
    },
    {
      id: "changes",
      title: "Availability and changes",
      body: (
        <>
          <p>
            The service is provided as it is, with no guarantee of uninterrupted availability. These terms may change; the date above shows
            the latest version.
          </p>
          <p>
            Governing law: <Fill>country</Fill>. Questions: <Fill>contact email</Fill>.
          </p>
        </>
      ),
    },
  ],
};

export const privacySummary: DocPage = {
  slug: "privacy",
  href: "/privacy",
  title: "Privacy Policy",
  summary: "What the bot stores, why, and how to erase it. Last updated December 21, 2026.",
  custom: draft,
  sections: [
    {
      id: "who",
      title: "Who is responsible",
      body: (
        <p>
          The controller of your data is <Fill>Name or company name</Fill>, <Fill>contact email</Fill>.
        </p>
      ),
    },
    {
      id: "data",
      title: "What is processed",
      body: (
        <>
          <ul>
            <li>Discord identifiers, names and avatars.</li>
            <li>Server settings, economy balances, levels and sanctions.</li>
            <li>Activity statistics, kept for 30 days.</li>
            <li>
              Verification: result, risk score, country, and technical data such as IP address and browser fingerprint, used to detect
              abuse.
            </li>
          </ul>
          <p>Messages are read to apply moderation rules and replies. Their content is not stored.</p>
        </>
      ),
    },
    {
      id: "why",
      title: "Why",
      body: (
        <>
          <p>To run the features a server switches on and to protect it against raids, spam and abuse.</p>
          <p>
            Legal basis: <Fill>to confirm: legitimate interest, performance of the service</Fill>.
          </p>
        </>
      ),
    },
    {
      id: "access",
      title: "Who can see it",
      body: (
        <>
          <p>Server staff see what they need to moderate. IP addresses, browsers and fingerprints are never shown to them.</p>
          <p>
            Data is hosted by <Fill>host name and country</Fill>. It is not sold.
          </p>
        </>
      ),
    },
    {
      id: "retention",
      title: "How long",
      body: (
        <>
          <p>
            Activity statistics: 30 days. Verification data: one year. Everything else: until you erase it or the server removes the bot.
          </p>
          <p>
            <Fill>to confirm: retention after the bot is removed</Fill>
          </p>
        </>
      ),
    },
    {
      id: "rights",
      title: "Your rights",
      body: (
        <>
          <p>
            Run <code>/me forget</code> to erase the data the bot stores about you. Verification data is not erased by this command and is
            kept for its one-year period.
          </p>
          <p>
            You can also ask to access, correct, erase or object to the use of your data by writing to <Fill>contact email</Fill>. In
            France, you can complain to the <Out href="https://www.cnil.fr/fr/plaintes">CNIL</Out>.
          </p>
        </>
      ),
    },
  ],
};

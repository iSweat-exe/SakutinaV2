import { A, Code, P } from "@/components/docs/prose";
import type { DocPage } from "./types";

const qa = (id: string, title: string, body: React.ReactNode) => ({ id, title, body: <P>{body}</P> });

export const faq: DocPage = {
  slug: "faq",
  title: "Frequently asked questions",
  summary: "Short answers to the questions members and administrators ask most.",
  sections: [
    qa(
      "slash-commands-missing",
      "The slash commands do not show up",
      <>
        The bot publishes its commands by itself when it starts. Check that the bot was invited with the <Code>applications.commands</Code>{" "}
        scope, then reload Discord (Ctrl R). Commands can also be hidden by the server’s integration settings.
      </>,
    ),
    qa(
      "dashboard-empty",
      "The dashboard does not list my server",
      <>
        You must manage the server (Administrator or Manage Server) and the bot must be on it. After changing your roles, wait a few
        seconds: the bot refreshes the list of managers when roles change.
      </>,
    ),
    qa(
      "invites-zero",
      "The invite counter stays at zero",
      <>
        The bot needs the <strong>Manage Server</strong> permission to read invites, and it only counts arrivals that happen while it is
        present. Arrivals through a vanity URL, or when several invites were used at once, cannot be attributed and are shown as “unknown
        invite”.
      </>,
    ),
    qa(
      "lose-coins",
      "Can I lose real money or be sanctioned for the economy?",
      <>
        No. The coins are a game currency of each server and have no value outside it. An economic action never triggers a Discord sanction.
      </>,
    ),
    qa(
      "forget",
      "How do I erase my data?",
      <>
        Run <Code>/me forget</Code> and confirm. It erases your counters, profile, economy, shop, tickets, social counters and invite record
        on every server of the bot. Warnings and the audit log are kept for moderation and are explained in the dialog. Details in the{" "}
        <A href="/docs/privacy-policy">Privacy Policy</A>.
      </>,
    ),
    qa(
      "messages-stored",
      "Does the bot read or store my messages?",
      <>
        It reads a message to react to a command, a keyword or a game, then forgets it. The content is never written to the database. The
        only exception is the optional message log of a server, kept in memory for 24 hours at most.
      </>,
    ),
    qa(
      "presence",
      "What does presence tracking record?",
      <>
        Only when the operator enabled it: how long you are online, idle, away or offline, and the name of the games or activities shown by
        Discord. Custom status text and details such as a track title are ignored.
      </>,
    ),
    qa(
      "support",
      "Where can I get help?",
      <>
        Ask a server administrator first: they see your server’s settings. For anything about the bot itself, contact its operator through
        the official Sakutina server.
      </>,
    ),
  ],
};

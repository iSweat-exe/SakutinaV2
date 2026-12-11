import { Callout, Code, P, Table, UL } from "@/components/docs/prose";
import { MESSAGE_VARIABLES } from "@/lib/message-variables";
import type { DocPage } from "./types";

export const customMessages: DocPage = {
  slug: "custom-messages",
  title: "Custom messages and variables",
  summary: "Make the bot answer a keyword, with the member’s own data written into the reply.",
  sections: [
    {
      id: "how-it-works",
      title: "How it works",
      body: (
        <>
          <P>
            On the <strong>Messages</strong> page of the dashboard you write a trigger (a word or a phrase), choose how it is matched
            (exact, starts with, contains) and write the reply. A cooldown stops one word from flooding a channel: the same reply is not
            sent again before it ends.
          </P>
          <UL>
            <li>Matching ignores capitals and extra spaces.</li>
            <li>The message of the member is compared, then forgotten: it is never stored.</li>
            <li>Replies never ping anyone, even when they contain a mention.</li>
          </UL>
        </>
      ),
    },
    {
      id: "variables",
      title: "Variables",
      body: (
        <>
          <P>
            Write <Code>{"${name}"}</Code> in a reply and the bot replaces it, at the moment it answers, by the data of the member who
            triggered it. This lets you build useful commands that read the bot’s data.
          </P>
          <Table
            head={["Variable", "Replaced by"]}
            rows={MESSAGE_VARIABLES.map((variable) => [
              <Code key={variable.name}>{"${" + variable.name + "}"}</Code>,
              variable.description,
            ])}
          />
          <Callout title="Unknown variables stay as written">
            <P>
              A name the bot does not know, or a value it could not read, is left as typed so that the mistake is easy to see. The bot only
              reads the data your reply actually uses.
            </P>
          </Callout>
        </>
      ),
    },
    {
      id: "examples",
      title: "Examples",
      body: (
        <Table
          head={["Trigger", "Reply"]}
          rows={[
            [
              <Code key="a">!balance</Code>,
              <Code key="a2">{"${userMention}, you hold ${userBalance} in your wallet and ${userBank} in the bank."}</Code>,
            ],
            [<Code key="b">!level</Code>, <Code key="b2">{"${userName} is level ${userLevel} (${userXp} XP, ${userRank})."}</Code>],
            [
              <Code key="c">!invites</Code>,
              <Code key="c2">{"You brought ${userInvites} members who are still here (${userInvitesTotal} in total)."}</Code>,
            ],
            [
              <Code key="d">!server</Code>,
              <Code key="d2">{"${serverName} has ${serverMembers} members. Reserve: ${serverReserve}."}</Code>,
            ],
          ]}
        />
      ),
    },
  ],
};

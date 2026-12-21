import { Code, P, Table } from "@/components/docs/prose";
import type { DocPage } from "./types";

const c = (text: string) => <Code key={text}>{text}</Code>;
const group = (id: string, title: string, intro: string, rows: ReadonlyArray<readonly [string, string, string]>) => ({
  id,
  title,
  body: (
    <>
      <P>{intro}</P>
      <Table head={["Command", "Who", "What it does"]} rows={rows.map(([command, who, text]) => [c(command), who, text])} />
    </>
  ),
});

export const commands: DocPage = {
  slug: "commands",
  title: "Commands",
  summary: "Every slash command of the bot. “Who” is the minimum role: members can use the others too.",
  sections: [
    group("economy", "Economy", "Money, work and payments.", [
      ["/economy balance", "Member", "Your wallet and bank, or another member’s"],
      ["/economy work", "Member", "Work a shift for a salary"],
      ["/economy daily", "Member", "Claim the daily reward"],
      ["/economy deposit · withdraw", "Member", "Move coins between wallet and bank"],
      ["/economy pay", "Member", "Send coins to another member"],
      ["/economy history", "Member", "Your recent operations"],
    ]),
    group("casino", "Casino and market", "Games of chance with virtual coins, and the stock market.", [
      ["/casino slots · blackjack · roulette", "Member", "Classic casino games"],
      ["/casino coinflip · dice · wheel · plinko", "Member", "Quick games with a chosen risk"],
      ["/casino des · poker", "Member", "Dice table and video poker"],
      ["/market view · buy · sell", "Member", "The Casino share"],
      ["/market nasdaq · nasdaq-buy · nasdaq-sell", "Member", "A real Nasdaq quote, played with coins"],
    ]),
    group("shop", "Shop and inventory", "What members can buy, and how administrators stock it.", [
      ["/shop view · buy · sell", "Member", "Browse, buy and resell items"],
      ["/player inventory · use · gift", "Member", "Manage and share your items"],
      ["/shop-admin add · edit · remove · stock", "Administrator", "Manage the catalogue"],
      ["/shop-admin give · take", "Administrator", "Give an item to a member or take it back"],
    ]),
    group("progression", "You", "Statistics, progression and your data.", [
      ["/me stats", "Member", "Your activity over the last days"],
      ["/me xp · achievements · quests · job", "Member", "Level, achievements, quests and job"],
      ["/me card", "Member", "Your profile card as an image"],
      ["/me forget", "Member", "Erase the data the bot holds about you"],
    ]),
    group("social", "Social", "Interactions, marriage and the community.", [
      ["/interact <action>", "Member", "24 reactions with a GIF: hug, pat, kiss, wave, cry, laugh…"],
      ["/marry propose · divorce · status", "Member", "Marriage"],
      ["/social stats · top", "Member", "Interaction counters and ranking"],
      ["/social privacy · block · unblock · blocked", "Member", "Choose who can interact with you"],
      ["/suggestion send", "Member", "Send an anonymous suggestion to the server"],
      ["/poll create", "Member", "Start a poll of up to 6 choices"],
      ["/invites show · top", "Member", "Invite counter, who invited whom, leaderboard"],
    ]),
    group("server", "Server and information", "Information about the server and the bot.", [
      ["/server info · leaderboard · treasury", "Member", "Server card, rankings and the reserve"],
      ["/server channels · stats · inactive · health", "Administrator", "Activity analysis and bot health"],
      ["/server lockdown · unlock", "Administrator", "Anti-raid lockdown"],
      ["/server alerts", "Administrator", "Choose the alerts channel"],
      ["/info user · avatar · ping", "Member", "A member’s card, an avatar, the bot’s latency"],
      ["/bot help · changelog", "Member", "Help and release notes (work in private messages)"],
      ["/config start", "Administrator", "A link to the dashboard and the getting started guide"],
    ]),
    group("moderation", "Moderation and support", "Reserved for the team.", [
      ["/mod warn · warnings · timeout · untimeout · kick · purge", "Moderator", "Sanction and clean up"],
      ["/mod unwarn · ban · unban", "Administrator", "Remove a warning, ban or unban"],
      ["/ticket panel", "Administrator", "Post the ticket button in the current channel"],
      ["/verification create", "Administrator", "Post an anti-bot gate: members pass a CAPTCHA on a web page and get a role"],
      ["/ticket close · add · remove", "Member", "Close a ticket you own, or manage who is in it (support team)"],
      ["/phaethon profile · search", "Administrator", "Metadata profile of a member and criteria search"],
    ]),
  ],
};

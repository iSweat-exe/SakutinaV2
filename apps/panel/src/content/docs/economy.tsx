import { A, Callout, Code, P, Table, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const economy: DocPage = {
  slug: "economy",
  title: "Economy and casino",
  summary: "A closed game economy per server: earn coins, save them, spend them, and gamble within limits the administrators set.",
  sections: [
    {
      id: "coins",
      title: "Wallet and bank",
      body: (
        <>
          <P>
            Every member has a <strong>wallet</strong> and a <strong>bank</strong> on each server. Coins in the bank earn daily interest and
            are safe from a few risks; coins in the wallet are the ones you spend and bet. The currency name is chosen by the server.
          </P>
          <UL>
            <li>
              <Code>/economy work</Code> and <Code>/economy daily</Code> pay a salary and a streak-based reward.
            </li>
            <li>
              <Code>/economy deposit</Code> and <Code>/economy withdraw</Code> move coins between wallet and bank.
            </li>
            <li>
              <Code>/economy pay</Code> sends coins to another member. <Code>/economy history</Code> lists your recent operations.
            </li>
          </UL>
        </>
      ),
    },
    {
      id: "closed-economy",
      title: "A closed economy",
      body: (
        <>
          <P>
            Coins are never created from nothing: salaries, interest and rewards are paid from the server’s <strong>reserve</strong> (see{" "}
            <Code>/server treasury</Code>), and spending flows back to it. A weekly tax on very large and idle fortunes also feeds the
            reserve. This keeps the economy balanced whatever the size of the server.
          </P>
          <Callout title="Safety rule">
            <P>An economic action never triggers a Discord sanction: a negative balance or a lost bet only affects the game.</P>
          </Callout>
        </>
      ),
    },
    {
      id: "shop-market",
      title: "Shop, inventory and stock market",
      body: (
        <UL>
          <li>
            <Code>/shop view</Code>, <Code>buy</Code> and <Code>sell</Code>: roles, items, boosts and consumables defined by the
            administrators (dashboard, Shop page).
          </li>
          <li>
            <Code>/player inventory</Code>, <Code>use</Code> and <Code>gift</Code> manage what you own.
          </li>
          <li>
            <Code>/market</Code> trades the in-game Casino share and a real Nasdaq quote. Prices are for play only: nothing here is
            financial advice.
          </li>
        </UL>
      ),
    },
    {
      id: "casino",
      title: "Casino",
      body: (
        <>
          <P>
            Slots, blackjack, roulette, coin flip, dice, wheel, plinko, dice table and poker, all with <Code>/casino &lt;game&gt;</Code>.
            Each game has its own maximum bet, capped by what the casino reserve can pay. Games can also be played with other members in the
            Discord Activity.
          </P>
          <Table
            head={["Command", "Game"]}
            rows={[
              [<Code key="a">/casino slots</Code>, "Slot machine"],
              [<Code key="b">/casino blackjack</Code>, "Blackjack against the dealer"],
              [<Code key="c">/casino roulette</Code>, "Roulette: colour, parity or a number"],
              [<Code key="d">/casino coinflip</Code>, "Heads or tails"],
              [<Code key="e">/casino dice</Code>, "Choose your chance to roll over or under"],
              [<Code key="f">/casino wheel</Code>, "Wheel of fortune"],
              [<Code key="g">/casino plinko</Code>, "Plinko with three risk levels"],
              [<Code key="h">/casino des</Code>, "Dice table"],
              [<Code key="i">/casino poker</Code>, "Video poker"],
            ]}
          />
          <P>
            Gambling here uses virtual coins with no cash value. Administrators can switch the casino, or a single game, off from the{" "}
            <A href="/servers">Casino page</A>.
          </P>
        </>
      ),
    },
  ],
};

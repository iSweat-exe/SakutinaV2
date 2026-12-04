import { Card, CardTitle } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { Locked } from "@/components/ui/locked";

/**
 * Preview of the player side: the layout members will use from the browser, locked until it exists. The numbers are
 * made up. The rule that will hold when it is built: the panel calls the bot's own economy and casino code, so rewards,
 * cooldowns, odds and limits are exactly those of the Discord commands. It brings comfort, never an advantage.
 */
function SameRules() {
  return (
    <Card className="flex-row items-start gap-3 px-5 py-4" label="Same rules as Discord">
      <Icon name="check" size={20} className="mt-0.5 flex-none text-fg-soft" />
      <p className="m-0 max-w-[70ch] text-sm leading-normal text-muted">
        <strong className="text-fg">Same rules as on Discord.</strong> What you do here uses the bot&apos;s own economy and games: same rewards and cooldowns, same odds, same limits. Playing from the panel is more comfortable, never more profitable.
      </p>
    </Card>
  );
}

const BUTTON = "min-h-11 rounded-xl border border-transparent bg-accent px-5 text-sm font-semibold text-on-accent";

export function WalletPreview() {
  return (
    <>
      <SameRules />
      <Locked feature="player" className="flex flex-col gap-4">
        <StatGrid>
          <StatCard label="Wallet" value="1,250" sub="coins you can spend" />
          <StatCard label="Bank" value="8,400" sub="earns interest every day" />
          <StatCard label="Total" value="9,650" sub="wallet + bank" />
        </StatGrid>
        <Card labelledBy="h-recent" className="gap-3 px-5 pt-[18px] pb-4">
          <CardTitle id="h-recent">Recent activity</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-fg-soft">
            <li>Daily reward · +150</li>
            <li>Work · +85</li>
            <li>Slots · −50</li>
          </ul>
        </Card>
      </Locked>
    </>
  );
}

export function RewardsPreview() {
  return (
    <>
      <SameRules />
      <Locked feature="player" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
        <Card labelledBy="h-daily" className="gap-3 px-5 pt-[18px] pb-5">
          <CardTitle id="h-daily" icon="gift">Daily reward</CardTitle>
          <p className="m-0 text-sm text-muted">Once a day, with your streak and your boosts. Same as /economy daily.</p>
          <button type="button" className={BUTTON}>Claim 150 coins</button>
        </Card>
        <Card labelledBy="h-work" className="gap-3 px-5 pt-[18px] pb-5">
          <CardTitle id="h-work" icon="clock">Work</CardTitle>
          <p className="m-0 text-sm text-muted">A job every few hours, with its own cooldown. Same as /economy work.</p>
          <button type="button" className={BUTTON}>Work now</button>
        </Card>
      </Locked>
    </>
  );
}

const GAMES = [
  { name: "Slots", text: "Three reels, one bet. Same as /casino slots." },
  { name: "Blackjack", text: "Beat the dealer to 21. Same as /casino blackjack." },
  { name: "Roulette", text: "Colours, parity or a number. Same as /casino roulette." },
  { name: "Coinflip", text: "Heads or tails, double or nothing. Same as /casino coinflip." },
  { name: "Dice", text: "Pick your odds from 10% to 90%, the payout follows. Same as /casino dice." },
  { name: "Wheel", text: "Twenty segments, from nothing to times ten. Same as /casino wheel." },
  { name: "Plinko", text: "Drop the ball, choose the risk. Same as /casino plinko." },
] as const;

export function CasinoPreview() {
  return (
    <>
      <SameRules />
      <Locked feature="player" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
        {GAMES.map((game) => (
          <Card key={game.name} label={game.name} className="gap-3 px-5 pt-[18px] pb-5">
            <CardTitle icon="dice">{game.name}</CardTitle>
            <p className="m-0 text-sm text-muted">{game.text}</p>
            <button type="button" className={BUTTON}>Play</button>
          </Card>
        ))}
      </Locked>
    </>
  );
}

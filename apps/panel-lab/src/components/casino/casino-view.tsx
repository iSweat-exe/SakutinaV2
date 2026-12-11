"use client";

import { useState, useTransition } from "react";
import { saveCasinoGame, type SaveGameResult } from "@/app/servers/[guildId]/casino/actions";
import { useModules } from "@/components/modules/use-modules";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { number, signed } from "@/lib/format";
import type { Casino, CasinoGame, GameName } from "@/lib/panel-db/casino/casino-schema";
import type { Modules } from "@/lib/panel-db/modules/modules-schema";

const GAME_INFO: Record<GameName, Readonly<{ title: string; command: string; blurb: string }>> = {
  slots: { title: "Slots", command: "/casino slots", blurb: "Three reels, up to 120 times the bet" },
  blackjack: { title: "Blackjack", command: "/casino blackjack", blurb: "Against the dealer, blackjack pays 3 to 2" },
  roulette: { title: "Roulette", command: "/casino roulette", blurb: "European wheel: a colour, a half or a number" },
  coinflip: { title: "Coinflip", command: "/casino coinflip", blurb: "Heads or tails, 49% chance to double" },
  dice: { title: "Dice", command: "/casino dice", blurb: "Choose your own odds, 97% of the fair payout" },
  wheel: { title: "Wheel", command: "/casino wheel", blurb: "Twenty segments, up to 10 times the bet" },
  plinko: { title: "Plinko", command: "/casino plinko", blurb: "Low, medium or high risk, up to 20 times the bet" },
};

/** Games also playable at a shared table in the Discord Activity: same rules, same limits and same figures as /casino (apps/bot/src/tables). */
const IN_ACTIVITY: ReadonlySet<GameName> = new Set(["slots", "blackjack", "roulette"]);

const MESSAGES: Record<Extract<SaveGameResult, { ok: false }>["error"], string> = {
  forbidden: "Your Discord account cannot change this server's casino.",
  invalid: "That bet limit is out of range. Check it and try again.",
  unavailable: "The change could not be saved right now. Try again in a moment.",
};

function GameCard({ guildId, game, casino, casinoOn, onSaved }: Readonly<{ guildId: string; game: CasinoGame; casino: Casino; casinoOn: boolean; onSaved: (casino: Casino) => void }>) {
  const info = GAME_INFO[game.game];
  const unit = casino.currencyName.toLowerCase();
  const [draft, setDraft] = useState(String(game.maxBet));
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const value = Number(draft);
  const valid = Number.isInteger(value) && value >= casino.minBet && value <= casino.betCeiling;
  const dirty = value !== game.maxBet;

  function save(change: Readonly<{ enabled?: boolean; maxBet?: number }>, done: string) {
    setNotice(null);
    start(async () => {
      const result = await saveCasinoGame(guildId, game.game, change);

      if (result.ok) {
        onSaved(result.casino);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: MESSAGES[result.error] });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          {info.title}
          <span className="flex items-center gap-2">
            {IN_ACTIVITY.has(game.game) ? <Badge variant="outline">Activity</Badge> : null}
            <Badge variant={game.enabled && casinoOn ? "secondary" : "outline"}>{!casinoOn ? (game.enabled ? "Reopens" : "Closed") : game.enabled ? "Open" : "Closed"}</Badge>
            <Switch
              aria-label={`${info.title} is ${game.enabled ? "open" : "closed"}`}
              checked={game.enabled}
              disabled={pending}
              onCheckedChange={(next) => save({ enabled: next }, next ? `${info.title} is open.` : `${info.title} is closed. Members get a message instead of a game.`)}
            />
          </span>
        </CardTitle>
        <CardDescription>{info.blurb}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 px-6">
        <Label htmlFor={`bet-${game.game}`}>Maximum bet ({unit})</Label>
        <div className="flex gap-2">
          <Input id={`bet-${game.game}`} type="number" inputMode="numeric" min={casino.minBet} max={casino.betCeiling} step={50} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <Button disabled={!dirty || !valid || pending} onClick={() => save({ maxBet: value }, `${info.title} now accepts bets up to ${number(value)} ${unit}.`)}>
            {pending ? "Saving…" : "Save"}
          </Button>
          {dirty && !pending ? (
            <Button
              variant="outline"
              onClick={() => {
                setDraft(String(game.maxBet));
                setNotice(null);
              }}
            >
              Discard
            </Button>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          From {number(casino.minBet)}. Default {number(game.defaultMaxBet)}, never more than {number(casino.betCeiling)}.
          {game.coveredBet !== null && game.coveredBet < value ? ` The casino account covers ${number(game.coveredBet)} for now: the bot refuses more.` : ""}
        </p>
        <p role="status" className={`min-h-5 text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          {notice?.text ?? (dirty && !valid ? `The minimum bet is ${number(casino.minBet)}.` : "")}
        </p>
      </div>
      <p className="border-t px-6 pt-4 text-sm text-muted-foreground">
        {game.rounds24h === 0 ? `No rounds in the last 24 h · ${info.command}` : `${number(game.rounds24h)} ${game.rounds24h === 1 ? "round" : "rounds"} in the last 24 h · casino ${game.houseNet24h === 0 ? "even" : `${signed(game.houseNet24h)} ${unit}`}`}
      </p>
    </Card>
  );
}

export function CasinoView({ guildId, casino: initial, modules: initialModules }: Readonly<{ guildId: string; casino: Casino; modules: Modules }>) {
  const [casino, setCasino] = useState(initial);
  const { modules, toggle, error, pending } = useModules(guildId, initialModules);
  const on = modules.casino;
  const open = on ? casino.games.filter((game) => game.enabled).length : 0;
  const rounds = casino.games.reduce((sum, game) => sum + game.rounds24h, 0);
  const net = casino.games.reduce((sum, game) => sum + game.houseNet24h, 0);
  const unit = casino.currencyName.toLowerCase();

  return (
    <>
      <Card className="flex-row items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{on ? "The casino is open" : "The casino is closed for everyone"}</span>
          <span className="text-sm text-muted-foreground">
            {on ? "Switch it off to close every game at once. Each game keeps its own setting." : "Every game refuses new bets. Turning it back on reopens the games that were open before."}
          </span>
          {error ? <span className="text-sm text-danger">{error}</span> : null}
        </div>
        <Switch aria-label="Casino" checked={on} disabled={pending} onCheckedChange={(next) => toggle("casino", next)} />
      </Card>
      <StatStrip
        stats={[
          { label: "Games open", value: open, note: !on ? "Casino switched off" : `of ${casino.games.length}` },
          { label: "Rounds, last 24 h", value: rounds, note: "All games together" },
          { label: `Casino result, last 24 h`, value: net, note: net > 0 ? `The casino account kept ${number(net)} ${unit}` : net < 0 ? `The casino account paid ${number(-net)} ${unit} in winnings` : "Stakes and winnings cancel out" },
        ]}
      />
      <p className="text-sm text-muted-foreground">
        Every bet is at least {number(casino.minBet)} {unit}. A closed game refuses new bets; hands already in progress finish. Lost bets go to the casino account (5% to the jackpot), which pays the winnings. Slots, blackjack and roulette are also played together in the Discord Activity: it uses these same switches, limits and figures, so nothing here is set twice.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {casino.games.map((game) => (
          <GameCard key={game.game} guildId={guildId} game={game} casino={casino} casinoOn={on} onSaved={setCasino} />
        ))}
      </div>
    </>
  );
}

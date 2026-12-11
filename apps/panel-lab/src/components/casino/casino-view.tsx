"use client";

import { useState, useTransition } from "react";
import { saveCasinoGame, type SaveGameResult } from "@/app/servers/[guildId]/casino/actions";
import { useModules } from "@/components/modules/use-modules";
import type { IconComponent } from "runeicons-react";
import { Box, Layers2, Sparkles, Star, TrendingUp, Wallet, Zap } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Pill } from "@/components/kit/pill";
import { StatTiles } from "@/components/kit/stat-tiles";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { number, signed } from "@/lib/format";
import type { Casino, CasinoGame, GameName } from "@/lib/panel-db/casino/casino-schema";
import type { Modules } from "@/lib/panel-db/modules/modules-schema";

const GAME_INFO: Record<GameName, Readonly<{ title: string; command: string; blurb: string; icon: IconComponent; tint: Tint }>> = {
  slots: { title: "Slots", command: "/casino slots", blurb: "Up to ×120", icon: Star, tint: "amber" },
  blackjack: { title: "Blackjack", command: "/casino blackjack", blurb: "Pays 3 to 2", icon: Layers2, tint: "rose" },
  roulette: { title: "Roulette", command: "/casino roulette", blurb: "Colour, half or number", icon: Sparkles, tint: "green" },
  coinflip: { title: "Coinflip", command: "/casino coinflip", blurb: "49% to double", icon: Zap, tint: "blue" },
  dice: { title: "Dice", command: "/casino dice", blurb: "Pick your odds", icon: Box, tint: "violet" },
  wheel: { title: "Wheel", command: "/casino wheel", blurb: "Up to ×10", icon: Star, tint: "teal" },
  plinko: { title: "Plinko", command: "/casino plinko", blurb: "Up to ×20", icon: Wallet, tint: "amber" },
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

  const live = game.enabled && casinoOn;

  return (
    <div className={`flex flex-col gap-4 rounded-xl border bg-card p-4 ${live ? "" : "opacity-70"}`}>
      <div className="flex items-center gap-3">
        <IconTile icon={info.icon} tint={info.tint} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-semibold">
            {info.title}
            {IN_ACTIVITY.has(game.game) ? <Pill tint="violet">Activity</Pill> : null}
          </span>
          <span className="text-xs text-muted-foreground">{info.blurb}</span>
        </div>
        <Switch
          aria-label={`${info.title} is ${game.enabled ? "open" : "closed"}`}
          checked={game.enabled}
          disabled={pending}
          onCheckedChange={(next) => save({ enabled: next }, next ? `${info.title} is open.` : `${info.title} is closed.`)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`bet-${game.game}`} className="text-xs text-muted-foreground">
          Max bet
        </Label>
        <div className="flex gap-2">
          <Input id={`bet-${game.game}`} type="number" inputMode="numeric" min={casino.minBet} max={casino.betCeiling} step={50} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <Button disabled={!dirty || !valid || pending} onClick={() => save({ maxBet: value }, `Max bet is now ${number(value)} ${unit}.`)}>
            {pending ? "…" : "Save"}
          </Button>
        </div>
        <p role="status" className={`min-h-4 text-xs ${notice?.tone === "error" ? "text-danger" : game.coveredBet !== null && game.coveredBet < value ? "text-tint-amber" : "text-muted-foreground"}`}>
          {notice?.text ?? (dirty && !valid ? `Min ${number(casino.minBet)}, max ${number(casino.betCeiling)}.` : game.coveredBet !== null && game.coveredBet < value ? `Reserve covers only ${number(game.coveredBet)}.` : `${number(casino.minBet)} to ${number(casino.betCeiling)} · default ${number(game.defaultMaxBet)}`)}
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span className="tabular-nums">{game.rounds24h === 0 ? "No rounds today" : `${number(game.rounds24h)} ${game.rounds24h === 1 ? "round" : "rounds"} / 24 h`}</span>
        {game.rounds24h === 0 ? <code>{info.command}</code> : <span className={game.houseNet24h >= 0 ? "text-tint-green" : "text-tint-rose"}>{signed(game.houseNet24h)} {unit}</span>}
      </div>
    </div>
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
      <div className={`flex items-center gap-4 rounded-xl border p-4 ${on ? "border-tint-green/30 bg-tint-green/10" : "border-tint-rose/30 bg-tint-rose/10"}`}>
        <IconTile icon={Star} tint={on ? "green" : "rose"} size="lg" />
        <div className="flex flex-1 flex-col">
          <span className="font-semibold">{on ? "Casino open" : "Casino closed"}</span>
          <span className="text-xs text-muted-foreground">{on ? "Every game follows its own switch." : "All games refuse bets."}</span>
          {error ? <span className="text-xs text-danger">{error}</span> : null}
        </div>
        <Switch aria-label="Casino" checked={on} disabled={pending} onCheckedChange={(next) => toggle("casino", next)} />
      </div>
      <StatTiles
        tiles={[
          { icon: Zap, tint: "green", label: "Games open", value: `${open}/${casino.games.length}` },
          { icon: TrendingUp, tint: "blue", label: "Rounds, 24 h", value: number(rounds) },
          { icon: Wallet, tint: net >= 0 ? "amber" : "rose", label: "House result, 24 h", value: `${signed(net)}`, note: unit },
        ]}
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {casino.games.map((game) => (
          <GameCard key={game.game} guildId={guildId} game={game} casino={casino} casinoOn={on} onSaved={setCasino} />
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <span className="flex items-center gap-2 font-semibold">
          Activity table games <Pill tint="violet">Activity</Pill>
        </span>
        <p className="text-sm text-muted-foreground">
          Poker (2 to 6 players, buy-in 200 to 1,000, 5% rake from the flop) and Dice (shared 3D throw) are played at a shared table in the Discord Activity, with no switch of their own.
          Their Discord versions follow the games above: <code>/casino des</code> uses Dice, <code>/casino poker</code> (×1.9 against the bank) uses Blackjack.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Min bet {number(casino.minBet)} {unit} · Lost bets feed the casino account (5% to the jackpot).
      </p>
    </>
  );
}

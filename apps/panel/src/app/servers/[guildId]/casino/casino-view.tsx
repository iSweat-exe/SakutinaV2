"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveCasinoGame } from "@/app/servers/[guildId]/casino/actions";
import { toggleModule } from "@/app/servers/[guildId]/modules/actions";
import { number, short, signed } from "@/lib/format";
import { effectiveMaxBet, type Casino, type CasinoGame, type GameName } from "@/lib/panel-db/casino/casino-schema";
import type { Modules } from "@/lib/panel-db/modules/modules-schema";
import { Icon, KpiStrip, PageHeader, SaveStatus, Switch, useToast, type IconName, type SaveState } from "@/v2";

const GAME_INFO: Record<GameName, Readonly<{ title: string; command: string; blurb: string; icon: IconName }>> = {
  slots: { title: "Slots", command: "/casino slots", blurb: "Up to ×120", icon: "star" },
  blackjack: { title: "Blackjack", command: "/casino blackjack", blurb: "Pays 3 to 2", icon: "box" },
  roulette: { title: "Roulette", command: "/casino roulette", blurb: "Colour, half or number", icon: "target" },
  coinflip: { title: "Coinflip", command: "/casino coinflip", blurb: "49% to double", icon: "coins" },
  dice: { title: "Dice", command: "/casino dice", blurb: "Pick your odds", icon: "dice" },
  wheel: { title: "Wheel", command: "/casino wheel", blurb: "Up to ×10", icon: "sparkle" },
  plinko: { title: "Plinko", command: "/casino plinko", blurb: "Up to ×20", icon: "chart" },
};

/** The house switch, the seven games and what each one is allowed to take; every switch can be undone from its toast. */
export function CasinoView({
  guildId,
  serverName,
  casino: initial,
  modules: initialModules,
  account,
}: Readonly<{ guildId: string; serverName: string; casino: Casino; modules: Modules; account: number | null }>) {
  const router = useRouter();
  const toast = useToast();
  const [casino, setCasino] = useState(initial);
  const [houseOn, setHouseOn] = useState(initialModules.casino);
  const [openGame, setOpenGame] = useState<GameName | null>(null);
  const [saving, setSaving] = useState<SaveState>("saved");
  const unit = casino.currencyName;

  const open = houseOn ? casino.games.filter((game) => game.enabled).length : 0;
  const rounds = casino.games.reduce((sum, game) => sum + game.rounds24h, 0);
  const net = casino.games.reduce((sum, game) => sum + game.houseNet24h, 0);

  const flipHouse = (enabled: boolean) => {
    const before = houseOn;
    setHouseOn(enabled);
    void toggleModule(guildId, "casino", enabled).then((result) => {
      if (!result.ok) {
        setHouseOn(before);
        toast.bad(`Could not ${enabled ? "open" : "close"} the casino`, { key: "casino-house" });
        return;
      }
      (enabled ? toast.ok : toast.info)(enabled ? "Casino opened" : "Casino closed", {
        key: "casino-house",
        undo: () => flipHouse(!enabled),
      });
      router.refresh();
    });
  };

  const flipGame = (game: CasinoGame, enabled: boolean) => {
    const title = GAME_INFO[game.game].title;
    setCasino((current) => ({
      ...current,
      games: current.games.map((item) => (item.game === game.game ? { ...item, enabled } : item)),
    }));
    setSaving("saving");
    void saveCasinoGame(guildId, game.game, { enabled }).then((result) => {
      setSaving(result.ok ? "saved" : "error");
      if (!result.ok) {
        setCasino((current) => ({
          ...current,
          games: current.games.map((item) => (item.game === game.game ? { ...item, enabled: !enabled } : item)),
        }));
        toast.bad(`Could not ${enabled ? "open" : "close"} ${title}`, { key: `casino-${game.game}` });
        return;
      }
      setCasino(result.casino);
      (enabled ? toast.ok : toast.info)(`${title} ${enabled ? "opened" : "closed"}`, {
        key: `casino-${game.game}`,
        undo: () => flipGame({ ...game, enabled }, !enabled),
      });
    });
  };

  return (
    <div className="pg-casino">
      <PageHeader title="Casino" description={`${serverName} · ${casino.games.length} games, played with server coins`}>
        <SaveStatus state={saving} />
      </PageHeader>
      <section className="house" aria-label="Casino">
        <div className="hs">
          <span className="hl2">The house is</span>
          <b className={houseOn ? "hv2" : "hv2 off"}>{houseOn ? "open" : "closed"}</b>
          <span className="hd">{houseOn ? "Every game follows its own switch." : "All games refuse bets."}</span>
        </div>
        <Switch checked={houseOn} label="Casino open" onChange={flipHouse} />
      </section>
      <KpiStrip
        items={[
          {
            label: "Games open",
            value: (
              <>
                {open}
                <small className="of">/ {casino.games.length}</small>
              </>
            ),
            context: "each has its own switch",
          },
          { label: "Rounds, 24 h", value: number(rounds), context: "across all games" },
          {
            label: "House result, 24 h",
            value: (
              <span className={net < 0 ? "neg" : undefined}>
                {signed(net)}
                <small className="of">{unit}</small>
              </span>
            ),
            context: net < 0 ? "players are ahead" : "the house is ahead or even",
          },
          ...(account === null
            ? []
            : [
                {
                  label: "Casino account",
                  value: (
                    <>
                      {short(account)}
                      <small className="of">{unit}</small>
                    </>
                  ),
                  context: "covers every bet",
                },
              ]),
        ]}
      />
      <section className={houseOn ? "gm" : "gm off"} aria-label="Games">
        <div className="sh">
          <div>
            <h2 className="t">Games</h2>
            <p>Open a game to see its bet range.</p>
          </div>
        </div>
        <div className="cth" aria-hidden="true">
          <span>Game</span>
          <span>Bet range</span>
          <span className="r">Rounds, 24 h</span>
          <span className="r">House</span>
          <span />
        </div>
        {casino.games.map((game) => {
          const info = GAME_INFO[game.game];
          const limit = effectiveMaxBet(game);
          const capped = game.coveredBet !== null && game.coveredBet < game.maxBet;
          const expanded = openGame === game.game;
          const live = game.enabled && houseOn;
          return (
            <div className={live ? "gr on" : "gr"} key={game.game}>
              <div className="cgl">
                <button
                  type="button"
                  className="gb"
                  aria-expanded={expanded}
                  aria-label={`${info.title}, details`}
                  onClick={() => setOpenGame(expanded ? null : game.game)}
                >
                  <span className="tile">
                    <Icon name={info.icon} />
                  </span>
                  <span className="gn">
                    <b>{info.title}</b>
                    <small>{info.blurb}</small>
                  </span>
                  <span className="gbet">
                    <b className="mono">
                      {number(casino.minBet)} – {number(limit)}
                    </b>
                    <small className={capped ? "warn" : ""}>{capped ? "Capped by the casino account" : "The game’s own cap"}</small>
                  </span>
                  <span className="gx mono">{number(game.rounds24h)}</span>
                  <span className={game.houseNet24h < 0 ? "gx mono bad" : "gx mono"}>
                    {game.rounds24h === 0 ? "—" : signed(game.houseNet24h)}
                  </span>
                  <Icon name="down" />
                </button>
                <Switch checked={game.enabled} label={info.title} onChange={(next) => flipGame(game, next)} />
              </div>
              <div className={expanded ? "gd open" : "gd"} inert={!expanded}>
                <div className="gdi">
                  <div className="gdc">
                    <Detail title="Smallest bet" hint="Players can’t bet less">
                      <label className="inp">
                        <input type="text" aria-label={`${info.title} smallest bet`} value={casino.minBet} readOnly />
                        <em>{unit}</em>
                      </label>
                    </Detail>
                    <Detail
                      title="Largest bet"
                      hint={
                        capped ? `Capped at ${number(game.coveredBet ?? 0)} by the casino account; it grows with it.` : "The game’s own cap"
                      }
                    >
                      <label className="inp">
                        <input type="text" aria-label={`${info.title} largest bet`} value={limit} readOnly />
                        <em>{unit}</em>
                      </label>
                    </Detail>
                    <Detail title="Command" hint="Players type it in any channel">
                      <button
                        type="button"
                        className="cmd mono"
                        onClick={() => {
                          void navigator.clipboard?.writeText(info.command);
                          toast.info("Command copied", { key: "casino-copy" });
                        }}
                      >
                        {info.command}
                        <Icon name="doc" />
                      </button>
                    </Detail>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

function Detail({ title, hint, children }: Readonly<{ title: string; hint: string; children: React.ReactNode }>) {
  return (
    <div className="cfld">
      <span className="fl">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      {children}
    </div>
  );
}

import { EconomyError } from "@/domain/economy/economy-error.ts";
import type { EconomyService } from "@/domain/economy/economy-service.ts";
import type { Account } from "@/domain/economy/economy-types.ts";
import { dealerPlay, deal, decidedAtDeal, doubleDown, isBust, outcomeOf, payoutOutcome, type Outcome, type Round } from "./blackjack.ts";
import { BET_CEILING, MIN_BET, WORST_NET, defaultCasinoSettings, secureRandom, type CasinoSettings, type Game, type Random } from "./casino-rules.ts";
import { flipCoin, type CoinflipResult, type Side } from "./coinflip.ts";
import { isValidChance, rollDice, type DiceResult, type DiceSide } from "./dice.ts";
import { SPOT_BY_ID, payoutOf, spotMax, throwDice, type Throw } from "./dice-table.ts";
import { dropBall, type PlinkoResult, type Risk } from "./plinko.ts";
import { playVersus, type VersusResult } from "./poker-versus.ts";
import { BUY_IN_MAX, BUY_IN_MIN } from "./poker-table.ts";
import { isValidBet, spinRoulette, type RouletteBet, type RouletteResult } from "./roulette.ts";
import { playSlots, type SlotsResult } from "./slots.ts";
import { spinWheel, type WheelResult } from "./wheel.ts";

/** Résultat d'un jeu à issue immédiate : le tirage, et ce que l'économie en a fait. */
export type Played<T> = Readonly<{
  result: T;
  bet: number;
  /** Gain net : positif, négatif ou nul. */
  net: number;
  account: Account;
  /** Cagnotte gagnée en plus (machine à sous, trois 7) ; 0 sinon. */
  jackpot: number;
  /** `true` si l'opération avait déjà été enregistrée (même interaction) : rien n'a été rejoué. */
  replayed: boolean;
}>;

/** Réglages du casino d'un serveur (ouverts ou fermés, mise maximale) ; sans eux, les valeurs par défaut. */
export type CasinoSettingsOf = (guildId: string) => Promise<CasinoSettings>;

export type BlackjackEnd = Readonly<{ outcome: Outcome; payout: number; bet: number; net: number; account: Account }>;

/**
 * Les jeux d'argent. Les règles et le tirage sont dans les fichiers de ce dossier (purs) ; ce service ne fait que
 * valider la mise et faire passer l'argent par l'économie, dans le grand livre, de façon atomique : les pertes vont au
 * compte du casino (5 % à la cagnotte du jackpot), qui paie les gains sans jamais passer sous zéro. La mise maximale
 * est la plus petite de celle réglée par le serveur et de celle que le compte du casino couvre. Jamais de sanction
 * Discord : un jeu ne touche qu'au portefeuille.
 */
export class CasinoService {
  constructor(
    private readonly economy: EconomyService,
    private readonly random: Random = secureRandom,
    private readonly settingsOf: CasinoSettingsOf = async () => defaultCasinoSettings(),
  ) {}

  /**
   * Refuse avant tout tirage une partie sur un jeu fermé par les administrateurs du serveur, une mise hors des limites
   * du jeu (minimum commun, maximum réglé par le serveur), ou que le compte du casino ne couvre pas (`casino_limit`).
   */
  async assertPlayable(guildId: string, game: Game, bet: number): Promise<void> {
    const rules = (await this.settingsOf(guildId))[game];

    if (!rules.enabled) {
      throw new EconomyError("game_closed", { game });
    }

    const max = Math.min(rules.maxBet, BET_CEILING);

    if (!Number.isSafeInteger(bet) || bet < MIN_BET || bet > max) {
      throw new EconomyError("bet_limits", { min: MIN_BET, max });
    }

    const covered = await this.economy.casinoBetCeiling(guildId, WORST_NET[game]);

    if (covered.closedToday || bet > covered.max) {
      throw new EconomyError("casino_limit", { max: covered.closedToday ? 0 : covered.max });
    }
  }

  async slots(guildId: string, memberId: string, bet: number, key: string): Promise<Played<SlotsResult>> {
    await this.assertPlayable(guildId, "slots", bet);
    const result = playSlots(this.random, bet);

    const jackpot = result.reels.every((symbol) => symbol === "seven");

    return this.finish(guildId, memberId, "slots", bet, result.payout, key, result, jackpot);
  }

  async coinflip(guildId: string, memberId: string, bet: number, side: Side, key: string): Promise<Played<CoinflipResult>> {
    await this.assertPlayable(guildId, "coinflip", bet);
    const result = flipCoin(this.random, side, bet);

    return this.finish(guildId, memberId, "coinflip", bet, result.payout, key, result);
  }

  async roulette(guildId: string, memberId: string, bet: number, on: RouletteBet, key: string): Promise<Played<RouletteResult>> {
    await this.assertPlayable(guildId, "roulette", bet);

    if (!isValidBet(on)) {
      throw new EconomyError("invalid_amount");
    }

    const result = spinRoulette(this.random, on, bet);

    return this.finish(guildId, memberId, "roulette", bet, result.payout, key, result);
  }

  /** Dés : le joueur choisit « moins » ou « plus » et sa chance (10 à 90 %) ; le gain est 97 % du multiple équitable. */
  async dice(guildId: string, memberId: string, bet: number, side: DiceSide, chance: number, key: string): Promise<Played<DiceResult>> {
    await this.assertPlayable(guildId, "dice", bet);

    if (!isValidChance(chance)) {
      throw new EconomyError("invalid_amount");
    }

    const result = rollDice(this.random, side, chance, bet);

    return this.finish(guildId, memberId, "dice", bet, result.payout, key, result);
  }

  /** `/casino des`: one spot of the shared-dice layout, played alone on a fresh throw (same payouts as the table). */
  async diceSpot(guildId: string, memberId: string, bet: number, spotId: string, key: string): Promise<Played<Readonly<{ dice: Throw; spot: string }>>> {
    const spot = SPOT_BY_ID.get(spotId);

    if (!spot) throw new EconomyError("invalid_amount");

    const { enabled, min, max } = await this.diceTableLimits(guildId);
    const ceiling = Math.min(max, spotMax(spot));

    if (!enabled) throw new EconomyError("game_closed", { game: "dice" });
    if (!Number.isSafeInteger(bet) || bet < min || bet > ceiling) throw new EconomyError("bet_limits", { min, max: ceiling });

    const worst = Math.max(1, Math.ceil(spot.mult10 / 10) - 1);
    const covered = await this.economy.casinoBetCeiling(guildId, worst);

    if (covered.closedToday || bet > covered.max) throw new EconomyError("casino_limit", { max: covered.closedToday ? 0 : covered.max });

    const dice = throwDice(this.random);
    const payout = payoutOf({ [spot.id]: bet }, dice);
    const settled = await this.economy.settle(guildId, memberId, bet, payout, "casino:dice-spot", key, { maxNet: worst });

    return { result: { dice, spot: spot.id }, bet, net: payout - bet, account: settled.account, jackpot: 0, replayed: settled.replayed };
  }

  /**
   * `/casino poker`: hold'em against the bank. It has no switch of its own (poker is not a `Game` of the panel), so it
   * follows the blackjack setting, the closest card game: closed there means closed here, same maximum stake.
   */
  async pokerVersus(guildId: string, memberId: string, bet: number, key: string): Promise<Played<VersusResult>> {
    await this.assertPlayable(guildId, "blackjack", bet);

    const result = playVersus(this.random, bet);
    const settled = await this.economy.settle(guildId, memberId, bet, result.payout, "casino:poker-versus", key, { maxNet: 1 });

    return { result, bet, net: result.payout - bet, account: settled.account, jackpot: 0, replayed: settled.replayed };
  }

  /** Roue : vingt cases de 0 à 5 fois la mise, 95 % de rendement. */
  async wheel(guildId: string, memberId: string, bet: number, key: string): Promise<Played<WheelResult>> {
    await this.assertPlayable(guildId, "wheel", bet);
    const result = spinWheel(this.random, bet);

    return this.finish(guildId, memberId, "wheel", bet, result.payout, key, result);
  }

  /** Plinko : une bille tombe dans l'une des 9 cases, dont le multiple dépend du risque choisi. */
  async plinko(guildId: string, memberId: string, bet: number, risk: Risk, key: string): Promise<Played<PlinkoResult>> {
    await this.assertPlayable(guildId, "plinko", bet);
    const result = dropBall(this.random, risk, bet);

    return this.finish(guildId, memberId, "plinko", bet, result.payout, key, result);
  }

  /**
   * Début d'une main de blackjack : la mise quitte le portefeuille pour le compte du casino tout de suite (elle est en
   * jeu), puis les cartes sont distribuées. `gameId` identifie la main dans le grand livre.
   */
  async startBlackjack(guildId: string, memberId: string, bet: number, gameId: string): Promise<Round> {
    await this.assertPlayable(guildId, "blackjack", bet);
    await this.economy.casinoStake(guildId, memberId, bet, "casino:blackjack:bet", `bj:${gameId}:bet`, WORST_NET.blackjack);

    return deal(this.random, bet);
  }

  /**
   * « Doubler » : une seconde mise égale à la première quitte le portefeuille, une carte est tirée, la main s'arrête.
   * Le pire cas d'une main doublée était déjà couvert à la donne.
   */
  async doubleBlackjack(guildId: string, memberId: string, round: Round, gameId: string): Promise<Round> {
    await this.economy.casinoStake(guildId, memberId, round.bet, "casino:blackjack:double", `bj:${gameId}:double`, null);

    return doubleDown(round);
  }

  /** Fin d'une main : le croupier joue (sauf si le joueur a dépassé 21), puis le gain éventuel est versé. */
  async finishBlackjack(guildId: string, memberId: string, round: Round, gameId: string): Promise<BlackjackEnd & { round: Round }> {
    // Le croupier ne joue pas si le joueur a dépassé 21 ou si la main était décidée à la donne.
    const finished = isBust(round.player) || decidedAtDeal(round) ? round : dealerPlay(round);
    const outcome = outcomeOf(finished);
    const payout = payoutOutcome(outcome, finished.bet);

    if (payout > 0) {
      await this.economy.casinoReturn(guildId, memberId, payout, `casino:blackjack:${outcome}`, `bj:${gameId}:out`);
    }

    return {
      round: finished,
      outcome,
      payout,
      bet: finished.bet,
      net: payout - finished.bet,
      account: await this.economy.getAccount(guildId, memberId),
    };
  }

  /** Open or closed, plus the effective bet range (server setting capped by the absolute ceiling). */
  async blackjackLimits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>> {
    const rules = (await this.settingsOf(guildId)).blackjack;

    return { enabled: rules.enabled, min: MIN_BET, max: Math.min(rules.maxBet, BET_CEILING) };
  }

  /** Open or closed, plus the effective bet range of the slot machine. */
  async slotsLimits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>> {
    const rules = (await this.settingsOf(guildId)).slots;

    return { enabled: rules.enabled, min: MIN_BET, max: Math.min(rules.maxBet, BET_CEILING) };
  }

  /** The jackpot pot: what three 7s win on top of their multiple. */
  async jackpotPot(guildId: string): Promise<number> {
    return (await this.economy.pools(guildId)).jackpot;
  }

  async walletOf(guildId: string, memberId: string): Promise<number> {
    return (await this.economy.getAccount(guildId, memberId)).wallet;
  }

  /** Same checks and debit as a solo hand; `key` makes the write idempotent (one round, one player, one stake). */
  async stakeSeat(guildId: string, memberId: string, bet: number, key: string): Promise<void> {
    await this.assertPlayable(guildId, "blackjack", bet);
    await this.economy.casinoStake(guildId, memberId, bet, "casino:blackjack:bet", key, WORST_NET.blackjack);
  }

  /** The worst case was already covered by the first stake, so no casino check here. */
  async doubleSeat(guildId: string, memberId: string, bet: number, key: string): Promise<void> {
    await this.economy.casinoStake(guildId, memberId, bet, "casino:blackjack:double", key, null);
  }

  /** A lost hand writes nothing: its stake already sits in the casino pool. */
  async paySeat(guildId: string, memberId: string, outcome: Outcome, payout: number, key: string): Promise<void> {
    if (payout > 0) {
      await this.economy.casinoReturn(guildId, memberId, payout, `casino:blackjack:${outcome}`, key);
    }
  }

  /** For a stake that was placed but never played (the player left before the deal, or the bot stopped). */
  async refundSeat(guildId: string, memberId: string, bet: number, key: string): Promise<void> {
    await this.economy.casinoReturn(guildId, memberId, bet, "casino:blackjack:refund", key);
  }

  /** Open or closed, plus the effective total-stake range of a roulette spin. */
  async rouletteLimits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>> {
    const rules = (await this.settingsOf(guildId)).roulette;

    return { enabled: rules.enabled, min: MIN_BET, max: Math.min(rules.maxBet, BET_CEILING) };
  }

  /** One stake for a whole slip, covered for the worst case (a straight-up number pays 35 times). */
  async stakeRoulette(guildId: string, memberId: string, total: number, key: string): Promise<void> {
    await this.assertPlayable(guildId, "roulette", total);
    await this.economy.casinoStake(guildId, memberId, total, "casino:roulette:bet", key, WORST_NET.roulette);
  }

  /** A spin that loses everywhere writes nothing: the stake already sits in the casino pool. */
  async payRoulette(guildId: string, memberId: string, payout: number, key: string): Promise<void> {
    if (payout > 0) {
      await this.economy.casinoReturn(guildId, memberId, payout, "casino:roulette:win", key);
    }
  }

  async refundRoulette(guildId: string, memberId: string, total: number, key: string): Promise<void> {
    await this.economy.casinoReturn(guildId, memberId, total, "casino:roulette:refund", key);
  }

  /** Open or closed, plus the effective total-stake range of a throw of the shared dice (the setting of the `dice` game). */
  async diceTableLimits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>> {
    const rules = (await this.settingsOf(guildId)).dice;

    return { enabled: rules.enabled, min: MIN_BET, max: Math.min(rules.maxBet, BET_CEILING) };
  }

  /**
   * One stake for a whole slip. The casino is checked against this very slip (`worstMultiple`: its worst net gain as a
   * multiple of the stake), not against the biggest payout of the layout, so a prudent slip is not refused for a bold one.
   */
  async stakeDiceTable(guildId: string, memberId: string, total: number, worstMultiple: number, key: string): Promise<void> {
    const { enabled, min, max } = await this.diceTableLimits(guildId);

    if (!enabled) throw new EconomyError("game_closed", { game: "dice" });

    if (!Number.isSafeInteger(total) || total < min || total > max) {
      throw new EconomyError("bet_limits", { min, max });
    }

    await this.economy.casinoStake(guildId, memberId, total, "casino:dice-table:bet", key, worstMultiple);
  }

  async payDiceTable(guildId: string, memberId: string, payout: number, key: string): Promise<void> {
    if (payout > 0) {
      await this.economy.casinoReturn(guildId, memberId, payout, "casino:dice-table:win", key);
    }
  }

  async refundDiceTable(guildId: string, memberId: string, total: number, key: string): Promise<void> {
    await this.economy.casinoReturn(guildId, memberId, total, "casino:dice-table:refund", key);
  }

  /**
   * Poker sets players against each other: chips taken to the table are paid back when the player leaves, minus
   * what they lost to the others and the rake. The casino account only ever keeps the rake, so there is no worst case.
   */
  async buyInPoker(guildId: string, memberId: string, amount: number, key: string): Promise<void> {
    if (!Number.isSafeInteger(amount) || amount < BUY_IN_MIN || amount > BUY_IN_MAX) {
      throw new EconomyError("bet_limits", { min: BUY_IN_MIN, max: BUY_IN_MAX });
    }

    await this.economy.casinoStake(guildId, memberId, amount, "casino:poker:buyin", key, null);
  }

  /** Chips leaving the table (cash-out, or the table closing). A player with no chips left writes nothing. */
  async cashOutPoker(guildId: string, memberId: string, amount: number, key: string): Promise<void> {
    if (amount > 0) {
      await this.economy.casinoReturn(guildId, memberId, amount, "casino:poker:cashout", key);
    }
  }

  /** Snake Battle sets players against each other: a fixed range, no house edge, and the pot is only ever what players put in. */
  snakeLimits(): Readonly<{ min: number; max: number }> {
    return { min: MIN_BET, max: 100 };
  }

  async stakeSnake(guildId: string, memberId: string, bet: number, key: string): Promise<void> {
    const { min, max } = this.snakeLimits();

    if (!Number.isSafeInteger(bet) || bet < min || bet > max) {
      throw new EconomyError("bet_limits", { min, max });
    }

    // No worst case against the casino: it hands back exactly what the players paid in.
    await this.economy.casinoStake(guildId, memberId, bet, "casino:snake:bet", key, null);
  }

  async paySnake(guildId: string, memberId: string, payout: number, key: string): Promise<void> {
    if (payout > 0) {
      await this.economy.casinoReturn(guildId, memberId, payout, "casino:snake:win", key);
    }
  }

  async refundSnake(guildId: string, memberId: string, bet: number, key: string): Promise<void> {
    await this.economy.casinoReturn(guildId, memberId, bet, "casino:snake:refund", key);
  }

  private async finish<T>(
    guildId: string,
    memberId: string,
    game: Game,
    bet: number,
    payout: number,
    key: string,
    result: T,
    jackpot = false,
  ): Promise<Played<T>> {
    const settled = await this.economy.settle(guildId, memberId, bet, payout, `casino:${game}`, key, { maxNet: WORST_NET[game], jackpot });

    return { result, bet, net: payout - bet, account: settled.account, jackpot: settled.jackpot, replayed: settled.replayed };
  }
}

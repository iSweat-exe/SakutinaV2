import {
  coinflipPanel,
  desPanel,
  dicePanel,
  pokerPanel,
  plinkoPanel,
  roulettePanel,
  slotsPanel,
  wheelPanel,
} from "@/discord/casino/panels.ts";
import { encodeId } from "@/discord/components/custom-id.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import type { Panel } from "@/discord/ui/panels.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";
import { SIDES, type Side } from "@/domain/casino/coinflip.ts";
import { DICE_SIDES, MAX_CHANCE, MIN_CHANCE, type DiceSide } from "@/domain/casino/dice.ts";
import { SPOT_BY_ID } from "@/domain/casino/dice-table.ts";
import { RISKS, type Risk } from "@/domain/casino/plinko.ts";
import type { RouletteBet } from "@/domain/casino/roulette.ts";

/** Une partie à rejouer : le jeu, la mise et le choix du joueur, tels qu'ils voyagent dans le bouton « Rejouer ». */
export type Round =
  | Readonly<{ game: "slots" | "wheel"; bet: number }>
  | Readonly<{ game: "coinflip"; bet: number; side: Side }>
  | Readonly<{ game: "roulette"; bet: number; on: RouletteBet }>
  | Readonly<{ game: "dice"; bet: number; side: DiceSide; chance: number }>
  | Readonly<{ game: "plinko"; bet: number; risk: Risk }>
  | Readonly<{ game: "des"; bet: number; spot: string }>
  | Readonly<{ game: "poker"; bet: number }>;

const ROULETTE_KINDS = ["red", "black", "even", "odd", "low", "high", "number"] as const;

/** Arguments du bouton : `jeu, mise, choix…`. */
function encodeRound(round: Round): (string | number)[] {
  switch (round.game) {
    case "slots":
    case "wheel":
    case "poker":
      return [round.game, round.bet];
    case "des":
      return [round.game, round.bet, round.spot];
    case "coinflip":
      return [round.game, round.bet, round.side];
    case "roulette":
      return [round.game, round.bet, round.on.kind, round.on.kind === "number" ? round.on.number : 0];
    case "dice":
      return [round.game, round.bet, round.side, round.chance];
    case "plinko":
      return [round.game, round.bet, round.risk];
  }
}

/** Relit les arguments d'un bouton ; `null` si quoi que ce soit est invalide (identifiant forgé ou périmé). */
export function decodeRound(args: readonly string[]): Round | null {
  const [game, rawBet, a, b] = args;
  const bet = Number(rawBet);

  if (!Number.isInteger(bet) || bet < MIN_BET || bet > BET_CEILING) return null;

  switch (game) {
    case "slots":
    case "wheel":
    case "poker":
      return { game, bet };
    case "des":
      return SPOT_BY_ID.has(a ?? "") ? { game, bet, spot: a as string } : null;
    case "coinflip":
      return (SIDES as readonly string[]).includes(a ?? "") ? { game, bet, side: a as Side } : null;
    case "roulette": {
      const kind = ROULETTE_KINDS.find((candidate) => candidate === a);
      const number = Number(b);

      if (!kind) return null;
      if (kind !== "number") return { game, bet, on: { kind } };

      return Number.isInteger(number) && number >= 0 && number <= 36 ? { game, bet, on: { kind, number } } : null;
    }
    case "dice": {
      const chance = Number(b);

      return (DICE_SIDES as readonly string[]).includes(a ?? "") && Number.isInteger(chance) && chance >= MIN_CHANCE && chance <= MAX_CHANCE
        ? { game, bet, side: a as DiceSide, chance }
        : null;
    }
    case "plinko":
      return (RISKS as readonly string[]).includes(a ?? "") ? { game, bet, risk: a as Risk } : null;
    default:
      return null;
  }
}

/** Joue la partie et rend son panneau, avec « Rejouer » dessous ; `null` si la clé a déjà servi (reprise d'une même interaction). */
export async function playRound(
  round: Round,
  context: Pick<HandlerContext, "casinoService">,
  guildId: string,
  memberId: string,
  currency: string,
  key: string,
): Promise<Panel | null> {
  const { casinoService } = context;
  let played: { replayed: boolean };
  let panel: Panel;

  switch (round.game) {
    case "slots": {
      const result = await casinoService.slots(guildId, memberId, round.bet, key);
      played = result;
      panel = slotsPanel(result, currency);
      break;
    }
    case "wheel": {
      const result = await casinoService.wheel(guildId, memberId, round.bet, key);
      played = result;
      panel = wheelPanel(result, currency);
      break;
    }
    case "coinflip": {
      const result = await casinoService.coinflip(guildId, memberId, round.bet, round.side, key);
      played = result;
      panel = coinflipPanel(result, round.side, currency);
      break;
    }
    case "roulette": {
      const result = await casinoService.roulette(guildId, memberId, round.bet, round.on, key);
      played = result;
      panel = roulettePanel(result, round.on, currency);
      break;
    }
    case "dice": {
      const result = await casinoService.dice(guildId, memberId, round.bet, round.side, round.chance, key);
      played = result;
      panel = dicePanel(result, currency);
      break;
    }
    case "plinko": {
      const result = await casinoService.plinko(guildId, memberId, round.bet, round.risk, key);
      played = result;
      panel = plinkoPanel(result, currency);
      break;
    }
    case "des": {
      const result = await casinoService.diceSpot(guildId, memberId, round.bet, round.spot, key);
      played = result;
      panel = desPanel(result, currency);
      break;
    }
    case "poker": {
      const result = await casinoService.pokerVersus(guildId, memberId, round.bet, key);
      played = result;
      panel = pokerPanel(result, currency);
      break;
    }
  }

  if (played.replayed) return null;

  const again = button({
    id: encodeId("cr", "again", memberId, ...encodeRound(round)),
    label: messages.casino.again(round.bet),
    intent: "primary",
  });

  return { ...panel, components: [...panel.components, buttonRow(again)] };
}

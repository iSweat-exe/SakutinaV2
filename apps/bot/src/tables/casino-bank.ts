import type { CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import type { CasinoService } from "@/domain/casino/casino-service.ts";
import { TRIPLE, TWO_CHERRIES } from "@/domain/casino/slots.ts";
import { progressOf } from "@/domain/community/xp.ts";
import type { TableBank } from "./table-room.ts";

/** Same limits and same ledger as `/casino blackjack`: a table gives no edge the solo game does not. */
export function casinoBank(
  casino: CasinoService,
  xpOf?: (guildId: string, memberId: string) => Promise<number>,
  cosmetics?: CosmeticService,
): TableBank {
  return {
    limits: (guildId) => casino.blackjackLimits(guildId),
    wallet: (guildId, memberId) => casino.walletOf(guildId, memberId),
    stake: (guildId, memberId, bet, key) => casino.stakeSeat(guildId, memberId, bet, key),
    double: (guildId, memberId, bet, key) => casino.doubleSeat(guildId, memberId, bet, key),
    pay: (guildId, memberId, outcome, payout, key) => casino.paySeat(guildId, memberId, outcome, payout, key),
    refund: (guildId, memberId, bet, key) => casino.refundSeat(guildId, memberId, bet, key),
    roulette: {
      limits: (guildId) => casino.rouletteLimits(guildId),
      stake: (guildId, memberId, total, key) => casino.stakeRoulette(guildId, memberId, total, key),
      pay: (guildId, memberId, payout, key) => casino.payRoulette(guildId, memberId, payout, key),
      refund: (guildId, memberId, total, key) => casino.refundRoulette(guildId, memberId, total, key),
    },
    slots: {
      limits: (guildId) => casino.slotsLimits(guildId),
      // Exactly the command: same draw, same ledger entry shape, same jackpot rule.
      spin: async (guildId, memberId, bet, key) => {
        const played = await casino.slots(guildId, memberId, bet, key);

        return { reels: played.result.reels, payout: played.result.payout, jackpot: played.jackpot };
      },
      pot: (guildId) => casino.jackpotPot(guildId),
      pays: { triple: TRIPLE, twoCherries: TWO_CHERRIES },
    },
    snake: {
      limits: async () => casino.snakeLimits(),
      stake: (guildId, memberId, bet, key) => casino.stakeSnake(guildId, memberId, bet, key),
      pay: (guildId, memberId, payout, key) => casino.paySnake(guildId, memberId, payout, key),
      refund: (guildId, memberId, bet, key) => casino.refundSnake(guildId, memberId, bet, key),
    },
    dice: {
      limits: (guildId) => casino.diceTableLimits(guildId),
      stake: (guildId, memberId, total, worstMultiple, key) => casino.stakeDiceTable(guildId, memberId, total, worstMultiple, key),
      pay: (guildId, memberId, payout, key) => casino.payDiceTable(guildId, memberId, payout, key),
      refund: (guildId, memberId, total, key) => casino.refundDiceTable(guildId, memberId, total, key),
    },
    poker: {
      buyIn: (guildId, memberId, amount, key) => casino.buyInPoker(guildId, memberId, amount, key),
      cashOut: (guildId, memberId, amount, key) => casino.cashOutPoker(guildId, memberId, amount, key),
    },
    cosmetics: cosmetics && {
      owned: (guildId, memberId, developer) => cosmetics.owned(guildId, memberId, developer),
      buy: (guildId, memberId, slot, id, developer) => cosmetics.buy(guildId, memberId, slot, id, developer),
    },
    progress:
      xpOf &&
      (async (guildId, memberId) => {
        const { level, into, needed } = progressOf(await xpOf(guildId, memberId));

        return { level, into, needed };
      }),
  };
}

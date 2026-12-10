import type { CasinoService } from "@/domain/casino/casino-service.ts";
import type { TableBank } from "./table-room.ts";

/** Branche les tables sur le casino du bot : mêmes limites, même grand livre que `/casino blackjack`. */
export function casinoBank(casino: CasinoService): TableBank {
  return {
    limits: (guildId) => casino.blackjackLimits(guildId),
    wallet: (guildId, memberId) => casino.walletOf(guildId, memberId),
    stake: (guildId, memberId, bet, key) => casino.stakeSeat(guildId, memberId, bet, key),
    double: (guildId, memberId, bet, key) => casino.doubleSeat(guildId, memberId, bet, key),
    pay: (guildId, memberId, outcome, payout, key) => casino.paySeat(guildId, memberId, outcome, payout, key),
    refund: (guildId, memberId, bet, key) => casino.refundSeat(guildId, memberId, bet, key),
  };
}

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { NASDAQ_MAX_SHARES } from "@/domain/economy/economy-rules.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const G = "stress";

export type StressResult = Readonly<{
  members: number;
  holders: number;
  shares: number;
  reserveBefore: number;
  reserveAfterBuys: number;
  reserveAfterSales: number;
  /** Ce que les membres ont encaissé en vendant. */
  paidOut: number;
  /** Actions que la réserve a refusé de racheter (`reserve_short`). */
  stuckShares: number;
  /** Ventes refusées par le plafond de 2 % par vente. */
  refusedSales: number;
  /** Masse monétaire créée et argent réellement présent : égaux si le circuit est fermé. */
  supply: number;
  held: number;
}>;

/**
 * Simulation de stress de l'action Nasdaq contre le circuit fermé : `members` membres reçoivent `wallet` pièces de la
 * réserve et achètent autant d'actions que possible (au plus 50) au cours `buyCents` ; le cours passe à `sellCents` ;
 * chacun revend, par ordres de `chunk` actions (`chunk` = 50 pour vendre d'un coup, 1 pour fractionner), jusqu'à ce que
 * la réserve refuse.
 */
export async function simulateNasdaq(
  options: Readonly<{ members: number; wallet: number; buyCents: number; sellCents: number; chunk: number }>,
): Promise<StressResult> {
  const store = new MemoryEconomyStore();
  const service = new EconomyService(store);
  const ids = Array.from({ length: options.members }, (_, index) => `m${index}`);
  const reserveBefore = (await service.pools(G)).reserve;
  let holders = 0;
  let shares = 0;

  for (const id of ids) {
    await service.grantStartingBalance(G, id, options.wallet);
  }

  for (const [index, id] of ids.entries()) {
    const wallet = (await service.getAccount(G, id)).wallet;
    const count = Math.min(NASDAQ_MAX_SHARES, Math.floor((wallet * 100) / (options.buyCents * 1.011)));

    if (count > 0) {
      await service.buyNasdaq(G, id, count, `buy:${index}`, options.buyCents);
      holders += 1;
      shares += count;
    }
  }

  const reserveAfterBuys = (await service.pools(G)).reserve;
  let paidOut = 0;
  let refusedSales = 0;
  let stuckShares = 0;

  for (const [index, id] of ids.entries()) {
    let left = (await service.getAccount(G, id)).nasdaqShares;
    let order = 0;

    while (left > 0) {
      const count = Math.min(options.chunk, left);

      try {
        const trade = await service.sellNasdaq(G, id, count, `sell:${index}:${order}`, options.sellCents);

        paidOut += trade.value - trade.fee;
        left -= count;
        order += 1;
      } catch (error) {
        if (error instanceof EconomyError && (error.code === "reserve_short" || error.code === "invalid_amount")) {
          refusedSales += 1;
          stuckShares += left;
          break;
        }

        throw error;
      }
    }
  }

  return {
    members: options.members,
    holders,
    shares,
    reserveBefore,
    reserveAfterBuys,
    reserveAfterSales: (await service.pools(G)).reserve,
    paidOut,
    stuckShares,
    refusedSales,
    supply: store.moneySupply(G),
    held: store.moneyHeld(G),
  };
}

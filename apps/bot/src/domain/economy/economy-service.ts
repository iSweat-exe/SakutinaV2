import type { Account } from "@/domain/economy/economy-types.ts";
import type { InterestRun, TransactionResult, TransferResult } from "@/domain/economy/economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import {
  ARRIVAL_ENDOWMENT,
  DAILY_COOLDOWN_MS,
  DAILY_STREAK_WINDOW_MS,
  IDLE_TAX_MAX_PERMILLE,
  INTEREST_MAX_PERMILLE,
  MAX_BALANCE,
  SALARY_BUDGET_MAX_PERMILLE,
  WEALTH_TAX_MAX_PERMILLE,
  WORK_COOLDOWN_MS,
} from "@/domain/economy/economy-rules.ts";
import { planInterest } from "@/domain/economy/interest.ts";
import { utcDay, type PoolMove } from "@/domain/economy/pools.ts";
import { dailyShare, paySalary, salaryBudget, workShare } from "@/domain/economy/salary.ts";
import { planWeekly, weeklyRunDay, type WeeklyPlan } from "@/domain/economy/weekly.ts";
import { EconomyMarket } from "@/domain/economy/economy-market.ts";
import { assertAmount } from "@/domain/economy/economy-core.ts";

/**
 * Règles de l'économie en circuit fermé. Aucune dépendance à Discord : une opération économique ne peut pas
 * déclencher d'action de modération. Aucune pièce n'est créée ici : tout gain sort d'une caisse du serveur (réserve,
 * casino, jackpot) ou d'un autre compte, dans la limite de ce qu'elle contient.
 */
export class EconomyService extends EconomyMarket {
  /**
   * Travail, une fois par heure : une part du budget des salaires du jour (`budgetPermille` ‰ de la réserve),
   * partagée entre les membres actifs, entre 50 et 150 % de la part moyenne. Payé par la réserve ; budget épuisé =
   * `salary_exhausted`, et le délai ne démarre pas.
   */
  async work(guildId: string, memberId: string, idempotencyKey: string, budgetPermille: number): Promise<TransactionResult> {
    const now = this.clock();
    const permille = clampPermille(budgetPermille, SALARY_BUDGET_MAX_PERMILLE);
    const boost = await this.effects.boostPercent(guildId, memberId, "work", now);

    return this.transact(
      guildId,
      memberId,
      idempotencyKey,
      (account, pools) => {
        if (account.lastWorkAt) {
          const remainingMs = account.lastWorkAt.getTime() + WORK_COOLDOWN_MS - now.getTime();

          if (remainingMs > 0) {
            throw new EconomyError("cooldown", { remainingMs });
          }
        }

        const budget = salaryBudget(pools.salary, pools.reserve, permille);
        const paid = paySalary(pools.salary, pools.reserve, permille, workShare(budget, pools.salary.active, this.random));

        if (paid.amount <= 0) {
          throw new EconomyError("salary_exhausted");
        }

        // Le bonus d'un boost est payé par la réserve, hors du budget des salaires : les autres membres n'y perdent rien.
        const bonus = boostBonusFrom(paid.amount, boost, pools.reserve);
        const total = paid.amount + bonus;

        return this.mutation(
          account,
          "earn",
          total,
          "work",
          idempotencyKey,
          now,
          {
            wallet: account.wallet + total,
            lastWorkAt: now,
          },
          { moves: salaryMoves("salary:work", "boost:work", paid.amount, bonus), salary: paid.salary },
        );
      },
      { salaryDay: utcDay(now) },
    );
  }

  /**
   * Récompense quotidienne avec série : 20 h de délai, la série continue si la précédente date de moins de 48 h.
   * Elle vaut 40 % du budget des salaires du jour partagés entre les actifs, +5 % par jour de série (jusqu'à 10).
   */
  async daily(guildId: string, memberId: string, idempotencyKey: string, budgetPermille: number): Promise<TransactionResult> {
    const now = this.clock();
    const permille = clampPermille(budgetPermille, SALARY_BUDGET_MAX_PERMILLE);
    const boost = await this.effects.boostPercent(guildId, memberId, "daily", now);

    return this.transact(
      guildId,
      memberId,
      idempotencyKey,
      (account, pools) => {
        let streak = 1;

        if (account.lastDailyAt) {
          const elapsed = now.getTime() - account.lastDailyAt.getTime();

          if (elapsed < DAILY_COOLDOWN_MS) {
            throw new EconomyError("cooldown", { remainingMs: DAILY_COOLDOWN_MS - elapsed });
          }

          if (elapsed <= DAILY_STREAK_WINDOW_MS) {
            streak = account.dailyStreak + 1;
          }
        }

        const budget = salaryBudget(pools.salary, pools.reserve, permille);
        const paid = paySalary(pools.salary, pools.reserve, permille, dailyShare(budget, pools.salary.active, streak));

        if (paid.amount <= 0) {
          throw new EconomyError("salary_exhausted");
        }

        const bonus = boostBonusFrom(paid.amount, boost, pools.reserve);
        const total = paid.amount + bonus;

        return this.mutation(
          account,
          "earn",
          total,
          "daily",
          idempotencyKey,
          now,
          {
            wallet: account.wallet + total,
            lastDailyAt: now,
            dailyStreak: streak,
          },
          { moves: salaryMoves("salary:daily", "boost:daily", paid.amount, bonus), salary: paid.salary },
        );
      },
      { salaryDay: utcDay(now) },
    );
  }

  /**
   * Arrivée d'un membre : la réserve reçoit la dotation d'arrivée (une fois par membre, la seule création d'argent
   * avec la dotation de lancement), puis le membre reçoit le solde de départ (`grantStartingBalance`).
   */
  async welcome(guildId: string, memberId: string, startingBalance: number): Promise<TransactionResult | null> {
    await this.store.mintArrival(guildId, memberId, ARRIVAL_ENDOWMENT, this.clock());

    return this.grantStartingBalance(guildId, memberId, startingBalance);
  }

  /**
   * Gain d'un événement aléatoire (pluie de pièces, défi remporté). Il est payé par la réserve **sur le budget des
   * salaires du jour** : jamais plus que ce qu'il en reste, jamais plus que la réserve, donc aucune pièce n'est créée
   * et un jour de gains ne peut pas vider la réserve. Renvoie ce qui a été versé : 0 quand le budget du jour est épuisé
   * (ou le portefeuille plein) ; le même `idempotencyKey` ne paie qu'une fois.
   */
  async eventReward(guildId: string, memberId: string, amount: number, idempotencyKey: string, budgetPermille: number): Promise<number> {
    if (amount <= 0) {
      return 0;
    }

    assertAmount(amount);
    const now = this.clock();
    const permille = clampPermille(budgetPermille, SALARY_BUDGET_MAX_PERMILLE);

    try {
      const result = await this.transact(
        guildId,
        memberId,
        idempotencyKey,
        (account, pools) => {
          const paid = paySalary(pools.salary, pools.reserve, permille, amount);

          if (paid.amount <= 0) {
            throw new EconomyError("salary_exhausted");
          }

          return this.mutation(
            account,
            "earn",
            paid.amount,
            "event",
            idempotencyKey,
            now,
            { wallet: account.wallet + paid.amount },
            {
              moves: [{ pool: "reserve", amount: -paid.amount, reason: "salary:event" }],
              salary: paid.salary,
            },
          );
        },
        { salaryDay: utcDay(now) },
      );

      return result.entry.amount;
    } catch (error) {
      if (error instanceof EconomyError && (error.code === "salary_exhausted" || error.code === "balance_limit")) {
        return 0;
      }

      throw error;
    }
  }

  /**
   * Récompense de progression (niveau, succès, quête, métier) : `amount` pièces de la réserve, dans la limite de son
   * solde. Le budget du jour est géré par l'appelant (`ProgressService`). Renvoie ce qui est versé (0 si la réserve est
   * vide ou le portefeuille plein) ; la même clé ne paie qu'une fois.
   */
  /** Quête communautaire terminée : de l'argent entre dans la réserve, dans la limite du plafond de la semaine (voir `EconomyStore.mintCommunity`). */
  mintCommunity(guildId: string, bp: number): Promise<number> {
    return this.store.mintCommunity(guildId, bp, this.clock());
  }

  async payReward(guildId: string, memberId: string, amount: number, idempotencyKey: string, reason: string): Promise<number> {
    if (amount <= 0) {
      return 0;
    }

    assertAmount(amount);
    const now = this.clock();

    try {
      const result = await this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
        const paid = Math.min(amount, pools.reserve);

        if (paid <= 0) {
          throw new EconomyError("salary_exhausted");
        }

        return this.mutation(
          account,
          "earn",
          paid,
          reason,
          idempotencyKey,
          now,
          { wallet: account.wallet + paid },
          {
            moves: [{ pool: "reserve", amount: -paid, reason: `reward:${reason.split(":")[0]}` }],
          },
        );
      });

      return result.entry.amount;
    } catch (error) {
      if (error instanceof EconomyError && (error.code === "salary_exhausted" || error.code === "balance_limit")) {
        return 0;
      }

      throw error;
    }
  }

  /**
   * Solde de départ d'un nouveau membre, payé par la réserve dans la limite de ce qu'elle contient. La clé
   * d'idempotence est propre au membre : un membre qui quitte puis revient ne le reçoit pas une seconde fois. `null`
   * quand rien n'est versé.
   */
  async grantStartingBalance(guildId: string, memberId: string, amount: number): Promise<TransactionResult | null> {
    if (amount <= 0) {
      return null;
    }

    assertAmount(amount);
    const now = this.clock();
    const key = `starting:${guildId}:${memberId}`;

    try {
      return await this.transact(guildId, memberId, key, (account, pools) => {
        const paid = Math.min(amount, pools.reserve);

        if (paid <= 0) {
          throw new EconomyError("salary_exhausted");
        }

        return this.mutation(
          account,
          "earn",
          paid,
          "starting",
          key,
          now,
          { wallet: account.wallet + paid },
          {
            moves: [{ pool: "reserve", amount: -paid, reason: "starting" }],
          },
        );
      });
    } catch (error) {
      if (error instanceof EconomyError && error.code === "salary_exhausted") {
        return null;
      }

      throw error;
    }
  }

  /**
   * Paiement d'un membre à un autre, portefeuille à portefeuille. Le serveur prélève `taxPercent` % (arrondi à
   * l'inférieur), versés à la réserve : l'expéditeur dépense `amount`, le destinataire reçoit le reste.
   */
  async pay(
    guildId: string,
    fromId: string,
    toId: string,
    amount: number,
    taxPercent: number,
    idempotencyKey: string,
  ): Promise<TransferResult & { tax: number; received: number }> {
    assertAmount(amount);

    if (fromId === toId) {
      throw new EconomyError("self_transfer");
    }

    const now = this.clock();
    const tax = Math.floor((amount * Math.min(Math.max(taxPercent, 0), 100)) / 100);
    const received = amount - tax;
    const outKey = idempotencyKey;
    const inKey = `${idempotencyKey}:in`;

    const result = await this.store.transfer(
      guildId,
      fromId,
      toId,
      outKey,
      inKey,
      (account) => {
        if (amount > account.wallet) {
          throw new EconomyError("insufficient_funds", { available: account.wallet });
        }

        return this.mutation(
          account,
          "spend",
          amount,
          `pay:to:${toId}`,
          outKey,
          now,
          { wallet: account.wallet - amount },
          tax > 0 ? { moves: [{ pool: "reserve", amount: tax, reason: "tax" }] } : undefined,
        );
      },
      (account) => this.mutation(account, "earn", received, `pay:from:${fromId}`, inKey, now, { wallet: account.wallet + received }),
    );

    return { ...result, tax, received };
  }

  /**
   * Verse les intérêts de la banque du jour (UTC) à `permille` ‰ par jour, payés par la réserve. Une seule fois par
   * jour et par serveur : un second appel le même jour renvoie `null` sans rien changer.
   */
  async accrueInterest(guildId: string, permille: number): Promise<InterestRun | null> {
    if (!Number.isInteger(permille) || permille < 1 || permille > INTEREST_MAX_PERMILLE) {
      return null;
    }

    const now = this.clock();
    // Les boosts d'intérêts : leur bonus est dans la part de chacun, sous la limite de 25 % de la réserve.
    const boosts = await this.effects.boostsOf(guildId, "interest", now);

    return this.store.accrueInterest(guildId, utcDay(now), new Date(now.getTime() - 24 * 3_600_000), now, (candidates, reserve) =>
      planInterest(candidates, permille, reserve, boosts),
    );
  }

  /**
   * Passage du dimanche (UTC) : impôt sur la fortune (`wealthPermille` ‰ pour les actifs, `idlePermille` ‰ pour les
   * comptes inactifs depuis 14 jours, au-delà du seuil), puis dividendes et impôt du casino. Une fois par semaine ;
   * `null` un autre jour ou si la semaine est déjà réglée.
   */
  async weekly(guildId: string, wealthPermille: number, idlePermille: number): Promise<WeeklyPlan | null> {
    const now = this.clock();
    const week = weeklyRunDay(now);

    if (!week) {
      return null;
    }

    const wealth = clampPermille(wealthPermille, WEALTH_TAX_MAX_PERMILLE);
    const idle = clampPermille(idlePermille, IDLE_TAX_MAX_PERMILLE);
    // Les membres protégés par la boutique ne paient pas l'impôt sur la fortune cette semaine.
    const shielded = await this.effects.shielded(guildId, now);

    return this.store.weekly(guildId, week, now, (input) => planWeekly(input, wealth, idle, now, shielded));
  }

  /** Portefeuille → banque. `"all"` déplace tout le portefeuille. */
  async deposit(guildId: string, memberId: string, amount: number | "all", idempotencyKey: string): Promise<TransactionResult> {
    return this.move(guildId, memberId, amount, idempotencyKey, "deposit");
  }

  /** Banque → portefeuille. `"all"` déplace toute la banque. */
  async withdraw(guildId: string, memberId: string, amount: number | "all", idempotencyKey: string): Promise<TransactionResult> {
    return this.move(guildId, memberId, amount, idempotencyKey, "withdraw");
  }

  private move(
    guildId: string,
    memberId: string,
    requested: number | "all",
    idempotencyKey: string,
    kind: "deposit" | "withdraw",
  ): Promise<TransactionResult> {
    if (requested !== "all") {
      assertAmount(requested);
    }

    const now = this.clock();

    const mutate = (account: Account) => {
      const source = kind === "deposit" ? account.wallet : account.bank;
      const target = kind === "deposit" ? account.bank : account.wallet;
      const amount = requested === "all" ? source : requested;

      if (amount <= 0 || amount > source) {
        throw new EconomyError("insufficient_funds", { available: source });
      }

      if (target + amount > MAX_BALANCE) {
        throw new EconomyError("balance_limit");
      }

      const wallet = kind === "deposit" ? account.wallet - amount : account.wallet + amount;
      const bank = kind === "deposit" ? account.bank + amount : account.bank - amount;

      return this.mutation(account, kind, amount, kind, idempotencyKey, now, { wallet, bank });
    };

    return this.transact(guildId, memberId, idempotencyKey, mutate, { accountOnly: true });
  }
}

/** Bonus d'un boost sur un salaire de `base`, sans dépasser ce qui reste dans la réserve une fois `base` versé. */
function boostBonusFrom(base: number, percent: number, reserve: number): number {
  return Math.max(Math.min(Math.floor((base * Math.max(percent - 100, 0)) / 100), reserve - base), 0);
}

/** Déplacements de la réserve pour un salaire : la part du budget, puis le bonus du boost s'il y en a un. */
function salaryMoves(salaryReason: string, boostReason: string, base: number, bonus: number): PoolMove[] {
  return bonus > 0
    ? [
        { pool: "reserve", amount: -base, reason: salaryReason },
        { pool: "reserve", amount: -bonus, reason: boostReason },
      ]
    : [{ pool: "reserve", amount: -base, reason: salaryReason }];
}

function clampPermille(value: number, max: number): number {
  return Number.isInteger(value) ? Math.min(Math.max(value, 0), max) : 0;
}

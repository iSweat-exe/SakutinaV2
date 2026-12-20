import { AUTOMATION_LIMITS } from "./automation-types.ts";

const WINDOW_MS = 60_000;

/**
 * Plafonne les exécutions par minute, par automatisation et par serveur, pour qu'un mot courant ou une boucle ne noie pas un
 * salon ni Discord. En mémoire et bornée : une entrée disparaît quand sa fenêtre est vide (`sweep`), et chaque fenêtre garde au
 * plus le plafond de dates.
 */
export class AutomationLimiter {
  private readonly perAutomation = new Map<string, number[]>();
  private readonly perGuild = new Map<string, number[]>();
  private readonly effectsPerGuild = new Map<string, number[]>();

  constructor(
    private readonly automationLimit: number = AUTOMATION_LIMITS.runsPerMinutePerAutomation,
    private readonly guildLimit: number = AUTOMATION_LIMITS.runsPerMinutePerGuild,
    private readonly effectLimit: number = AUTOMATION_LIMITS.effectsPerMinutePerGuild,
  ) {}

  /** Autorise (et compte) une exécution, ou la refuse sans rien compter. */
  allow(guildId: string, automationId: string, at: number): boolean {
    const own = this.fresh(this.perAutomation, automationId, at);
    const shared = this.fresh(this.perGuild, guildId, at);

    if (own.length >= this.automationLimit || shared.length >= this.guildLimit) {
      return false;
    }

    own.push(at);
    shared.push(at);

    return true;
  }

  /**
   * Counts one action that calls Discord. Whatever the number of automations, a server never sends more than the cap per minute:
   * this keeps one busy server from using up the bot's share of Discord's rate limits.
   */
  allowEffect(guildId: string, at: number): boolean {
    const dates = this.fresh(this.effectsPerGuild, guildId, at);

    if (dates.length >= this.effectLimit) {
      return false;
    }

    dates.push(at);

    return true;
  }

  sweep(at: number): void {
    for (const windows of [this.perAutomation, this.perGuild, this.effectsPerGuild]) {
      for (const [key, dates] of windows) {
        if (dates.every((date) => at - date >= WINDOW_MS)) {
          windows.delete(key);
        }
      }
    }
  }

  get size(): number {
    return this.perAutomation.size + this.perGuild.size + this.effectsPerGuild.size;
  }

  private fresh(windows: Map<string, number[]>, key: string, at: number): number[] {
    const dates = (windows.get(key) ?? []).filter((date) => at - date < WINDOW_MS);

    windows.set(key, dates);

    return dates;
  }
}

/**
 * Se souvient des rôles que le bot vient de donner ou de retirer pour une automatisation. Discord renvoie ensuite l'événement
 * « rôle ajouté » : sans cette mémoire, deux automatisations pourraient se renvoyer la balle sans fin. L'événement porte la
 * profondeur de la chaîne, et on s'arrête à `AUTOMATION_LIMITS.chainDepth`. Bornée en taille et en durée de vie.
 */
export class OriginTracker {
  private readonly marks = new Map<string, Readonly<{ depth: number; expiresAt: number }>>();

  constructor(
    private readonly ttlMs: number = 30_000,
    private readonly capacity: number = 5_000,
  ) {}

  mark(guildId: string, memberId: string, roleId: string, depth: number, at: number): void {
    const key = `${guildId}:${memberId}:${roleId}`;

    this.marks.delete(key);

    while (this.marks.size >= this.capacity) {
      const oldest = this.marks.keys().next().value;

      if (oldest === undefined) {
        break;
      }

      this.marks.delete(oldest);
    }

    this.marks.set(key, { depth, expiresAt: at + this.ttlMs });
  }

  /** La profondeur de la chaîne si ce changement de rôle vient d'une automatisation (la marque est consommée), sinon `0`. */
  take(guildId: string, memberId: string, roleId: string, at: number): number {
    const key = `${guildId}:${memberId}:${roleId}`;
    const mark = this.marks.get(key);

    if (!mark) {
      return 0;
    }

    this.marks.delete(key);

    return mark.expiresAt > at ? mark.depth : 0;
  }

  sweep(at: number): void {
    for (const [key, mark] of this.marks) {
      if (mark.expiresAt <= at) {
        this.marks.delete(key);
      }
    }
  }

  get size(): number {
    return this.marks.size;
  }
}

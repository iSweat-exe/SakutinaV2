import { LIMIT_OF, WINDOW_MS } from "./anti-nuke-rules.ts";
import type { AntiNukeSettings, NukeAction, Trigger } from "./anti-nuke-types.ts";

const MAX_ACTIONS_PER_ACTOR = 200;

/**
 * Fenêtre glissante de 60 secondes par (serveur, auteur). En mémoire et bornée : au pire, un redémarrage fait repartir
 * le compte de zéro.
 */
export class ActionWindow {
  private readonly actors = new Map<string, NukeAction[]>();

  constructor(private readonly maxActors = 5_000) {}

  /** Note une action ; `tripped` quand elle fait dépasser la limite de sa catégorie. */
  record(
    guildId: string,
    actorId: string,
    action: NukeAction,
    limits: AntiNukeSettings["limits"],
  ): Readonly<{ tripped: Trigger | null; actions: readonly NukeAction[] }> {
    const key = `${guildId}:${actorId}`;
    const since = action.at.getTime() - WINDOW_MS;
    const actions = (this.actors.get(key) ?? []).filter((entry) => entry.at.getTime() > since).slice(1 - MAX_ACTIONS_PER_ACTOR);

    actions.push(action);
    // Re-inserted so that the oldest entry of the map is always the least recently active actor.
    this.actors.delete(key);
    this.actors.set(key, actions);
    this.bound(since);

    const { trigger } = action;

    if (trigger === null) {
      return { tripped: null, actions };
    }

    const count = actions.reduce((total, entry) => (entry.trigger === trigger ? total + entry.weight : total), 0);

    return { tripped: count > limits[LIMIT_OF[trigger]] ? trigger : null, actions };
  }

  /** Retire un auteur arrêté : ses actions sont désormais dans l'incident. */
  clear(guildId: string, actorId: string): void {
    this.actors.delete(`${guildId}:${actorId}`);
  }

  /** Quelqu'un a-t-il agi sur ce serveur dans la dernière minute ? Une photo prise maintenant serait douteuse. */
  busy(guildId: string, now: Date): boolean {
    const since = now.getTime() - WINDOW_MS;
    const prefix = `${guildId}:`;

    for (const [key, actions] of this.actors) {
      if (key.startsWith(prefix) && actions.some((entry) => entry.at.getTime() > since)) {
        return true;
      }
    }

    return false;
  }

  private bound(since: number): void {
    if (this.actors.size <= this.maxActors) {
      return;
    }

    for (const [key, actions] of this.actors) {
      if (this.actors.size <= this.maxActors && (actions.at(-1)?.at.getTime() ?? 0) > since) {
        break;
      }

      this.actors.delete(key);
    }
  }
}

import { TtlCache } from "@/shared/ttl-cache.ts";
import { ActionWindow } from "./action-window.ts";
import { FREEZE_MS } from "./anti-nuke-rules.ts";
import type { AntiNukeStore } from "./anti-nuke-store.ts";
import { DEFAULT_ANTI_NUKE, type AntiNukeSettings, type Incident, type NukeAction, type Trigger } from "./anti-nuke-types.ts";

const SETTINGS_TTL_MS = 10_000;
/** Events already on their way when the actor was stopped arrive a little after. */
const IN_FLIGHT_MS = 3_000;

export type Observation =
  | Readonly<{ kind: "ignored" }>
  | Readonly<{ kind: "counted" }>
  /** Une limite est dépassée (ou l'auteur agit encore après son arrêt) : il faut l'arrêter. */
  | Readonly<{ kind: "trip"; trigger: Trigger; actions: readonly NukeAction[]; incident: Incident | null }>
  /** Un événement de plus d'un incident en cours. */
  | Readonly<{ kind: "ongoing"; incident: Incident }>;

export type ActorFacts = Readonly<{ guildId: string; actorId: string; ownerId: string; botId: string; action: NukeAction }>;

/** Les règles de l'anti-nuke : qui compte, quand arrêter. N'agit jamais sur Discord (`discord/anti-nuke/`). */
export class AntiNukeService {
  private readonly window = new ActionWindow();
  private readonly cache: TtlCache<AntiNukeSettings>;

  constructor(
    readonly store: AntiNukeStore,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.cache = new TtlCache(SETTINGS_TTL_MS, () => clock().getTime());
  }

  settings(guildId: string): Promise<AntiNukeSettings> {
    return this.cache.get(guildId, async () => (await this.store.settings(guildId)) ?? DEFAULT_ANTI_NUKE);
  }

  async observe({ guildId, actorId, ownerId, botId, action }: ActorFacts): Promise<Observation> {
    const settings = await this.settings(guildId);

    if (!settings.enabled || actorId === botId || actorId === ownerId || settings.trustedIds.includes(actorId)) {
      return { kind: "ignored" };
    }

    const incident = await this.store.openIncident(guildId);

    if (incident?.actors.some((actor) => actor.actorId === actorId)) {
      await this.store.addItems(incident.id, guildId, [action]);
      await this.store.updateIncident(incident.id, { lastEventAt: this.clock() });

      return action.trigger !== null && action.at.getTime() > incident.stoppedAt.getTime() + IN_FLIGHT_MS
        ? { kind: "trip", trigger: action.trigger, actions: [action], incident }
        : { kind: "ongoing", incident };
    }

    const { tripped, actions } = this.window.record(guildId, actorId, action, settings.limits);

    if (!tripped) {
      return { kind: "counted" };
    }

    this.window.clear(guildId, actorId);

    return { kind: "trip", trigger: tripped, actions, incident };
  }

  /** Quelqu'un agit, ou un incident est ouvert : ce que le serveur montre maintenant est douteux. */
  async attacking(guildId: string): Promise<boolean> {
    return this.window.busy(guildId, this.clock()) || (await this.store.openIncident(guildId)) !== null;
  }

  /** Aucune photo pendant une attaque, ni tant que ses dégâts ne sont pas réparés. */
  async frozen(guildId: string): Promise<boolean> {
    const now = this.clock();

    return this.window.busy(guildId, now) || this.store.frozen(guildId, new Date(now.getTime() - FREEZE_MS));
  }

  forget(guildId: string, memberId: string): Promise<void> {
    this.cache.delete(guildId);

    return this.store.forget(guildId, memberId);
  }

  purge(): Promise<number> {
    return this.store.purge(this.clock());
  }
}

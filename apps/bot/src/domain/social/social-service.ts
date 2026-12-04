import { SocialError } from "@/domain/social/social-error.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import {
  DEFAULT_SOCIAL_SETTINGS,
  FALLBACK_GIFS,
  isDirectMessageScope,
  type Gif,
  type GifProvider,
  type Marriage,
  type SocialAction,
  type SocialSettings,
} from "@/domain/social/social-types.ts";

export type InteractionResult = Readonly<{
  gif: Gif;
  /** Combien de fois la cible a reçu cette action (sur ce serveur, ou dans cette conversation privée), nouveau total ; `null` sans cible. */
  count: number | null;
}>;

/**
 * Interactions (`/interact`) et mariage (`/marry`). Les règles qui ne dépendent pas de Discord vivent ici : module et
 * actions ouverts, choix du GIF, compteurs, mariage global à un seul partenaire.
 */
export class SocialService {
  constructor(
    private readonly store: SocialStore,
    private readonly gifs: GifProvider,
    private readonly random: () => number = Math.random,
  ) {}

  settings(guildId: string): Promise<SocialSettings> {
    return this.store.settings(guildId);
  }

  /**
   * Refuse (par une `SocialError`) si le module ou l'action est fermé sur ce serveur, ou si l'on vise soi-même. `scope` est
   * un serveur ou, en message privé, `dm:<salon>` : sans serveur, rien n'est réglable, donc rien n'est fermé.
   */
  async assertOpen(scope: string, action: SocialAction, actorId: string, targetId: string | null): Promise<void> {
    if (!isDirectMessageScope(scope)) {
      const settings = await this.store.settings(scope);

      if (!settings.enabled) {
        throw new SocialError("module_disabled");
      }

      if ((await this.store.closedActions(scope)).has(action)) {
        throw new SocialError("action_disabled");
      }
    }

    if (targetId === actorId) {
      throw new SocialError("self");
    }
  }

  /**
   * Fait l'action : mêmes refus que `assertOpen`, puis choisit un GIF et compte l'action pour la cible. Aussi utilisée pour
   * « rendre » une interaction (les rôles sont alors inversés).
   */
  async interact(scope: string, actorId: string, targetId: string | null, action: SocialAction): Promise<InteractionResult> {
    await this.assertOpen(scope, action, actorId, targetId);

    const gif = await this.gifFor(scope, action);
    const count = targetId ? await this.store.increment(scope, targetId, action) : null;

    return { gif, count };
  }

  /** Un GIF pour cette action sur ce serveur (voir `pickGif`). */
  async gifFor(scope: string, action: SocialAction): Promise<Gif> {
    const settings = isDirectMessageScope(scope) ? DEFAULT_SOCIAL_SETTINGS : await this.store.settings(scope);

    return this.pickGif(scope, settings, action);
  }

  /** Les GIF du serveur d'abord s'il en a (toujours, ou une fois sur deux), sinon ceux de nekos.best, sinon deux GIF de secours. */
  async pickGif(scope: string, settings: SocialSettings, action: SocialAction): Promise<Gif> {
    // Les GIF personnalisés sont ceux d'un serveur : une conversation privée n'en a pas.
    const custom = isDirectMessageScope(scope) ? [] : await this.store.customGifs(scope, action);
    const fromServer = (): Gif => ({ url: custom[Math.floor(this.random() * custom.length)] ?? FALLBACK_GIFS[0]! });

    if (custom.length > 0 && (settings.customGifsOnly || this.random() < 0.5)) {
      return fromServer();
    }

    const fetched = await this.gifs.random(action);

    if (fetched) {
      return fetched;
    }

    return custom.length > 0 ? fromServer() : { url: FALLBACK_GIFS[Math.floor(this.random() * FALLBACK_GIFS.length)] ?? FALLBACK_GIFS[0]! };
  }

  marriageOf(memberId: string): Promise<Marriage | null> {
    return this.store.marriageOf(memberId);
  }

  /** Le mariage est-il ouvert sur ce serveur ? (module ouvert et mariage ouvert). */
  async marriageOpen(guildId: string): Promise<boolean> {
    const settings = await this.store.settings(guildId);

    return settings.enabled && settings.marriageEnabled;
  }

  /** Avant d'envoyer une demande : refuse si le mariage est fermé, si c'est soi-même, ou si l'un des deux est déjà marié. */
  async checkProposal(guildId: string, proposerId: string, targetId: string): Promise<void> {
    await this.requireMarriageOpen(guildId);

    if (proposerId === targetId) {
      throw new SocialError("self");
    }

    if (await this.store.marriageOf(proposerId)) {
      throw new SocialError("already_married");
    }

    if (await this.store.marriageOf(targetId)) {
      throw new SocialError("target_married");
    }
  }

  /** La cible accepte : le mariage est écrit s'il est encore possible (l'un des deux a pu se marier entre-temps). */
  async marry(guildId: string, proposerId: string, targetId: string): Promise<Marriage> {
    await this.requireMarriageOpen(guildId);

    if (proposerId === targetId) {
      throw new SocialError("self");
    }

    return this.store.marry(proposerId, targetId, new Date());
  }

  /** Divorcer est toujours possible, même si le serveur a fermé le mariage : on ne retient personne. */
  async divorce(memberId: string): Promise<Marriage> {
    const marriage = await this.store.divorce(memberId);

    if (!marriage) {
      throw new SocialError("not_married");
    }

    return marriage;
  }

  /** `/me forget` : compteurs du serveur et mariage de ce membre. */
  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forget(guildId, memberId);
  }

  /** `/me forget` : ses compteurs de toutes les conversations privées (une seule fois, quel que soit le nombre de serveurs). */
  forgetDirectMessages(memberId: string): Promise<void> {
    return this.store.forgetDirectMessages(memberId);
  }

  private async requireMarriageOpen(guildId: string): Promise<void> {
    const settings = await this.store.settings(guildId);

    if (!settings.enabled) {
      throw new SocialError("module_disabled");
    }

    if (!settings.marriageEnabled) {
      throw new SocialError("marriage_disabled");
    }
  }
}

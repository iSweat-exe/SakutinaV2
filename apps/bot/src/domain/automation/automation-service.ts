import { logger } from "@/shared/logger.ts";
import { TtlCache } from "@/shared/ttl-cache.ts";
import { matchKeyword, plan } from "./automation-engine.ts";
import { AutomationLimiter, OriginTracker } from "./automation-guards.ts";
import type { AutomationStore } from "./automation-store.ts";
import {
  AUTOMATION_LIMITS,
  type Action,
  type Automation,
  type EventContext,
  type PendingRun,
  type TriggerKind,
} from "./automation-types.ts";

/** Comme les autres réglages de serveur : lus à chaque événement, donc gardés quelques secondes seulement. */
export const AUTOMATION_TTL_MS = 10_000;
const SCHEDULE_BATCH = 50;
const RUN_BATCH = 100;

/** Fait une action dans Discord (couche `discord/`). Une erreur n'arrête que cette action, pas le reste du flux. */
export type EffectRunner = (automation: Automation, effect: Action, event: EventContext) => Promise<void>;

/**
 * Exécute les automatisations des serveurs : choisit celles que l'événement déclenche, applique les plafonds, déroule le graphe
 * et confie chaque action à `runner`. Un délai est écrit en base (`automation_run`) et relevé par `runDue` : aucun minuteur
 * en mémoire, donc rien ne se perd à un redémarrage.
 */
export class AutomationService {
  private readonly cache: TtlCache<readonly Automation[]>;
  private readonly stats = new Map<string, { runs: number; at: number }>();

  constructor(
    private readonly store: AutomationStore,
    private readonly runner: EffectRunner,
    readonly origins: OriginTracker = new OriginTracker(),
    private readonly limiter: AutomationLimiter = new AutomationLimiter(),
    private readonly now: () => number = Date.now,
    /** Vrai si le bot est encore dans ce serveur. */
    private readonly present: (guildId: string) => boolean = () => true,
  ) {
    this.cache = new TtlCache(AUTOMATION_TTL_MS, now);
  }

  /** Le serveur a-t-il une automatisation active sur ce déclencheur ? Évite tout travail sur les messages quand il n'y en a pas. */
  async has(guildId: string, kind: TriggerKind): Promise<boolean> {
    return (await this.automations(guildId, kind)).length > 0;
  }

  /**
   * Un événement s'est produit : lance chaque automatisation qu'il déclenche. `content` ne sert qu'à chercher les mots-clés d'un
   * message ; il n'est ni gardé ni transmis. Renvoie le nombre d'automatisations lancées.
   */
  async fire(event: EventContext, content = ""): Promise<number> {
    if (event.depth > AUTOMATION_LIMITS.chainDepth) {
      return 0;
    }

    let started = 0;

    for (const automation of await this.automations(event.guildId, event.kind)) {
      const trigger = automation.graph.trigger;
      let fields = event.fields;

      if (trigger.kind === "message_keyword") {
        const keyword = matchKeyword(trigger, event.channelId ?? "", content);

        if (keyword === null) {
          continue;
        }

        fields = { ...fields, keyword };
      } else if (trigger.kind === "member_role_added" && fields.role_id !== trigger.roleId) {
        continue;
      } else if (
        (trigger.kind === "voice_join" || trigger.kind === "voice_leave") &&
        trigger.channelId !== null &&
        fields.channel_id !== trigger.channelId
      ) {
        continue;
      } else if (
        trigger.kind === "reaction_add" &&
        ((trigger.channelId !== null && fields.channel_id !== trigger.channelId) ||
          (trigger.emoji !== null && fields.emoji !== trigger.emoji))
      ) {
        continue;
      }

      if (!this.limiter.allow(event.guildId, automation.id, this.now())) {
        continue;
      }

      await this.execute(automation, { ...event, fields }, automation.graph.start, true);
      started += 1;
    }

    return started;
  }

  /** Relève les exécutions dont le délai est échu et les reprend au nœud qui suit le délai. */
  async runDue(): Promise<number> {
    const runs = await this.store.claimDueRuns(new Date(this.now()), RUN_BATCH);

    if (runs.length === 0) {
      return 0;
    }

    const automations = new Map(
      (await this.store.enabledById([...new Set(runs.map((run) => run.automationId))])).map((automation) => [automation.id, automation]),
    );
    let resumed = 0;

    for (const run of runs) {
      const automation = automations.get(run.automationId);

      if (!automation || !this.present(run.guildId)) {
        continue;
      }

      await this.execute(automation, eventOfRun(automation, run), run.nodeId, false);
      resumed += 1;
    }

    return resumed;
  }

  /** Lance les automatisations `schedule` échues (50 au plus par passage, quel que soit le nombre de serveurs). */
  async runSchedules(): Promise<number> {
    const at = new Date(this.now());
    const due = await this.store.claimDueSchedules(at, SCHEDULE_BATCH);
    let started = 0;

    for (const automation of due) {
      if (!this.present(automation.guildId) || !this.limiter.allow(automation.guildId, automation.id, at.getTime())) {
        continue;
      }

      const event: EventContext = {
        guildId: automation.guildId,
        kind: "schedule",
        memberId: null,
        channelId: null,
        fields: { hour_utc: at.getUTCHours(), weekday: at.getUTCDay() },
        depth: 0,
      };

      await this.execute(automation, event, automation.graph.start, true);
      started += 1;
    }

    return started;
  }

  /** Écrit les compteurs d'exécution accumulés (appelé à chaque passage du travail de fond). */
  async flushStats(): Promise<void> {
    if (this.stats.size === 0) {
      return;
    }

    const entries = [...this.stats].map(([id, stat]) => ({ id, runs: stat.runs, at: new Date(stat.at) }));

    this.stats.clear();
    await this.store.addStats(entries);
  }

  sweep(): void {
    this.limiter.sweep(this.now());
    this.origins.sweep(this.now());
  }

  /** Purge : les exécutions en attente depuis plus de 24 h après leur échéance. */
  purge(now: Date): Promise<number> {
    return this.store.purgeRuns(new Date(now.getTime() - AUTOMATION_LIMITS.staleRunMs));
  }

  /** `/me forget` : les exécutions en attente de ce membre. */
  async forget(guildId: string, memberId: string): Promise<void> {
    await this.store.forgetMember(guildId, memberId);
  }

  private automations(guildId: string, kind: TriggerKind): Promise<readonly Automation[]> {
    const key = `${guildId}:${kind}`;
    const hit = this.cache.peek(key);

    return hit ? Promise.resolve(hit) : this.cache.get(key, () => this.store.enabledFor(guildId, kind));
  }

  /** `fresh`: a new run (counted), as opposed to the resumption of a delayed one. */
  private async execute(automation: Automation, event: EventContext, from: string | null, fresh: boolean): Promise<void> {
    const steps = plan(automation.graph, event.fields, from);
    const stat = this.stats.get(automation.id);

    if (fresh) {
      this.stats.set(automation.id, { runs: (stat?.runs ?? 0) + 1, at: this.now() });
    }

    for (const effect of steps.effects) {
      if (!this.limiter.allowEffect(automation.guildId, this.now())) {
        logger.warn("Automation action dropped: too many actions this minute", { guildId: automation.guildId, automation: automation.id });
        break;
      }

      try {
        await this.runner(automation, effect, event);
      } catch (error) {
        logger.warn("Automation action failed", {
          guildId: automation.guildId,
          automation: automation.id,
          action: effect.action,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (!steps.resume) {
      return;
    }

    const kept = await this.store.addRun(
      {
        id: crypto.randomUUID(),
        guildId: automation.guildId,
        automationId: automation.id,
        nodeId: steps.resume.nodeId,
        memberId: event.memberId,
        channelId: event.channelId,
        fields: event.fields,
        depth: event.depth,
        runAt: new Date(this.now() + steps.resume.seconds * 1000),
      },
      AUTOMATION_LIMITS.pendingRunsPerGuild,
    );

    if (!kept) {
      logger.warn("Automation delay dropped: too many pending runs", { guildId: automation.guildId, automation: automation.id });
    }
  }
}

function eventOfRun(automation: Automation, run: PendingRun): EventContext {
  return {
    guildId: run.guildId,
    kind: automation.graph.trigger.kind,
    memberId: run.memberId,
    channelId: run.channelId,
    fields: run.fields,
    depth: run.depth,
  };
}

import { retentionCutoff, windowStart, type ActivityService } from "@/domain/activity/activity-service.ts";
import { dayOf } from "@/domain/activity/activity-tracker.ts";
import { EMPTY_COUNTERS, type Counters } from "@/domain/activity/counters.ts";
import { TAG_WINDOW_DAYS } from "@/domain/insights/insight-rules.ts";
import { computeTags } from "@/domain/insights/member-tags.ts";
import { inactivityReference, type MemberProfile } from "@/domain/members/member-profile.ts";
import type { MemberService } from "@/domain/members/member-service.ts";
import { logger } from "@/shared/logger.ts";
import { createSerialQueue } from "@/shared/serial-queue.ts";
import { activitySpike, alertKey, goneQuiet, identityChurn, suspiciousAccount } from "./phaethon-alerts.ts";
import {
  AVATAR_MAX_BYTES,
  AVATAR_RETENTION_DAYS,
  DOSSIER_WINDOW_DAYS,
  IDENTITY_RETENTION_DAYS,
  NIGHT_OWL_MIN_MESSAGES,
  NIGHT_OWL_SHARE,
  TRUST_LOW_BELOW,
} from "./phaethon-rules.ts";
import { behaviorOf, communityOf } from "./behavior-profile.ts";
import { computeTrust } from "./trust-score.ts";
import type { PhaethonStore } from "./phaethon-store.ts";
import type { PhaethonTracker } from "./phaethon-tracker.ts";
import {
  isEmptyPhaethonBatch,
  type Alert,
  type Comparison,
  type Dossier,
  type MemberHourRow,
  type SearchCriteria,
  type SearchHit,
  type TrustRecord,
} from "./phaethon-types.ts";

import { contactsOf, nightShareOf, rhythmSimilarity, sorter, sumDirection } from "./phaethon-analysis.ts";

const DAY_MS = 86_400_000;
const DOSSIER_CONTACTS = 25;
const DOSSIER_GAMES = 8;
const DOSSIER_CHANNELS = 5;
const DOSSIER_IDENTITY = 8;
const DOSSIER_MONTHS = 6;
const ALERT_CANDIDATES = 50;

/**
 * Phaéthon : assemble ce que le bot sait d'un membre (activité, rythme,
 * relations, présence, identité) et en tire dossiers, recherches, comparaisons
 * et alertes. Il ne manipule que des métadonnées : jamais le contenu d'un message.
 */
export class PhaethonService {
  private readonly writes = createSerialQueue();

  constructor(
    private readonly tracker: PhaethonTracker,
    private readonly store: PhaethonStore,
    private readonly activity: ActivityService,
    private readonly members: MemberService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Renvoie `true` si tout a été écrit ; sinon le lot est remis en tampon. */
  flush(guildId?: string): Promise<boolean> {
    return this.writes(() => this.write(guildId));
  }

  private async write(guildId?: string): Promise<boolean> {
    const batch = this.tracker.drain(guildId);

    if (isEmptyPhaethonBatch(batch)) {
      return true;
    }

    try {
      await this.store.add(batch);
      return true;
    } catch (error) {
      this.tracker.restore(batch);
      logger.error("Failed to flush phaethon data", {
        edges: batch.edges.length,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /** Écrit les deux tampons du serveur (activité et Phaéthon) : les lectures qui suivent voient tout, fiches comprises. */
  private async settle(guildId: string): Promise<void> {
    await this.activity.flush(guildId);
    await this.flush(guildId);
  }

  /** Le dossier complet d'un membre sur les `days` derniers jours (30 au plus : c'est le détail conservé). */
  async dossier(guildId: string, memberId: string, days = DOSSIER_WINDOW_DAYS): Promise<Dossier> {
    await this.settle(guildId);

    const now = this.clock();
    const since = windowStart(now, days);
    const window = Math.min(days, DOSSIER_WINDOW_DAYS);
    const [profile, totals, tagTotals, textChannels, voiceChannels, hours, edges, presence, games, identity, monthly, trust, avatarCount] =
      await Promise.all([
        this.members.find(guildId, memberId),
        this.activity.totalsForMember(guildId, memberId, window),
        this.activity.totalsForMember(guildId, memberId, TAG_WINDOW_DAYS),
        this.activity.channelsForMember(guildId, memberId, "messages", window, DOSSIER_CHANNELS),
        this.activity.channelsForMember(guildId, memberId, "voiceSeconds", window, DOSSIER_CHANNELS),
        this.store.hoursForMember(guildId, memberId, since),
        this.store.edgesForMember(guildId, memberId, since),
        this.store.presenceForMember(guildId, memberId, since),
        this.store.gamesForMember(guildId, memberId, since, DOSSIER_GAMES),
        this.store.identityHistory(guildId, memberId, DOSSIER_IDENTITY),
        this.activity.monthlyForMember(guildId, memberId, DOSSIER_MONTHS),
        this.store.trustOf(guildId, memberId),
        this.store.avatarCount(guildId, memberId),
      ]);

    return {
      guildId,
      memberId,
      profile,
      days: window,
      totals,
      tags: computeTags({ totals: tagTotals, profile, now }),
      textChannels,
      voiceChannels,
      hours,
      nightShare: nightShareOf(hours),
      contacts: contactsOf(memberId, edges, DOSSIER_CONTACTS),
      presence,
      games,
      identity,
      monthly,
      trust,
      avatarCount,
    };
  }

  async compare(guildId: string, leftId: string, rightId: string): Promise<Comparison> {
    const [left, right] = await Promise.all([this.dossier(guildId, leftId), this.dossier(guildId, rightId)]);
    const since = windowStart(this.clock(), DOSSIER_WINDOW_DAYS);
    const between = await this.store.edgesBetween(guildId, leftId, rightId, since);
    const rightContacts = new Set(right.contacts.map((contact) => contact.otherId));
    const rightGames = new Set(right.games.map((game) => game.name.toLowerCase()));

    return {
      left,
      right,
      leftToRight: sumDirection(between, leftId, rightId),
      rightToLeft: sumDirection(between, rightId, leftId),
      voiceTogetherSeconds: between.filter((edge) => edge.memberId === leftId).reduce((sum, edge) => sum + edge.voiceSeconds, 0),
      sharedContacts: left.contacts
        .map((contact) => contact.otherId)
        .filter((id) => rightContacts.has(id) && id !== leftId && id !== rightId),
      sharedGames: left.games.map((game) => game.name).filter((name) => rightGames.has(name.toLowerCase())),
      rhythmSimilarity: rhythmSimilarity(left.hours, right.hours),
    };
  }

  /** Recherche de membres par critères combinés (ET) sur les 30 derniers jours. */
  async search(guildId: string, criteria: SearchCriteria, limit: number): Promise<readonly SearchHit[]> {
    await this.settle(guildId);

    const now = this.clock();
    const since = windowStart(now, DOSSIER_WINDOW_DAYS);
    const [profiles, totalsList, hourRows, players, contacts] = await Promise.all([
      this.members.listPresent(guildId),
      this.activity.totalsByMember(guildId, DOSSIER_WINDOW_DAYS),
      criteria.nightOwl ? this.store.hoursByMember(guildId, since) : Promise.resolve([] as MemberHourRow[]),
      criteria.game ? this.store.membersPlaying(guildId, since, criteria.game) : Promise.resolve(null),
      criteria.talksTo ? this.store.contactIds(guildId, criteria.talksTo, since) : Promise.resolve(null),
    ]);

    const totals = new Map(totalsList.map((row) => [row.memberId, row]));
    const hoursOf = new Map<string, number[]>();

    for (const row of hourRows) {
      const hours = hoursOf.get(row.memberId) ?? Array.from({ length: 24 }, () => 0);
      hours[row.hour] = (hours[row.hour] ?? 0) + row.messages;
      hoursOf.set(row.memberId, hours);
    }

    const playerSet = players ? new Set(players) : null;
    const contactSet = contacts ? new Set(contacts) : null;
    const hits: SearchHit[] = [];

    for (const profile of profiles) {
      const memberTotals: Counters = totals.get(profile.memberId) ?? EMPTY_COUNTERS;
      const nightShare = nightShareOf(hoursOf.get(profile.memberId) ?? []);
      const tags = computeTags({ totals: memberTotals, profile, now });

      if (!this.matches(criteria, { profile, totals: memberTotals, nightShare, tags, playerSet, contactSet, now })) {
        continue;
      }

      hits.push({
        memberId: profile.memberId,
        totals: memberTotals,
        nightShare,
        tags,
        lastActiveAt: profile.lastActiveAt,
      });
    }

    return hits.sort(sorter(criteria.sort)).slice(0, limit);
  }

  private matches(
    criteria: SearchCriteria,
    facts: {
      profile: MemberProfile;
      totals: Counters;
      nightShare: number;
      tags: readonly { id: string }[];
      playerSet: Set<string> | null;
      contactSet: Set<string> | null;
      now: Date;
    },
  ): boolean {
    const { profile, totals, nightShare, tags, playerSet, contactSet, now } = facts;

    if (criteria.minMessages !== undefined && totals.messages < criteria.minMessages) return false;
    if (criteria.minVoiceHours !== undefined && totals.voiceSeconds < criteria.minVoiceHours * 3_600) return false;
    if (criteria.nightOwl && (totals.messages < NIGHT_OWL_MIN_MESSAGES || nightShare < NIGHT_OWL_SHARE)) return false;

    if (criteria.joinedWithinDays !== undefined) {
      const joined = profile.joinedAt ?? profile.firstSeenAt;

      if (now.getTime() - joined.getTime() > criteria.joinedWithinDays * DAY_MS) return false;
    }

    if (criteria.inactiveDays !== undefined) {
      if (now.getTime() - inactivityReference(profile).getTime() < criteria.inactiveDays * DAY_MS) return false;
    }

    if (playerSet && !playerSet.has(profile.memberId)) return false;
    if (contactSet && (!contactSet.has(profile.memberId) || profile.memberId === criteria.talksTo)) return false;
    if (criteria.tag && !tags.some((tag) => tag.id === criteria.tag)) return false;

    return true;
  }

  /** Une arrivée dont le compte Discord est très récent : renvoie l'alerte si elle est nouvelle. */
  async checkNewcomer(guildId: string, memberId: string, accountCreatedAt: Date): Promise<Alert | null> {
    const now = this.clock();
    const alert = suspiciousAccount(memberId, accountCreatedAt, now);

    return alert && (await this.store.claimAlert(guildId, alertKey(alert), now)) ? alert : null;
  }

  /** Évalue les règles périodiques et renvoie les alertes nouvelles (jamais deux fois la même). */
  async evaluateAlerts(guildId: string): Promise<readonly Alert[]> {
    await this.settle(guildId);
    await this.refreshTrust(guildId);

    const now = this.clock();
    const alerts: Alert[] = [];
    const claim = async (alert: Alert | null, profile?: MemberProfile | null) => {
      if (alert && (await this.store.claimAlert(guildId, alertKey(alert, profile), now))) {
        alerts.push(alert);
      }
    };

    // 1. Beaucoup de changements d'identité en 24 h.
    for (const { memberId, count } of await this.store.identityChangeCounts(guildId, new Date(now.getTime() - DAY_MS))) {
      await claim(identityChurn(memberId, count, now));
    }

    // 2. Membres réguliers qui disparaissent : on regarde les plus actifs de la fenêtre.
    const regulars = new Set<string>();

    for (const counter of ["messages", "voiceSeconds"] as const) {
      for (const row of await this.activity.leaderboard(guildId, counter, DOSSIER_WINDOW_DAYS, ALERT_CANDIDATES)) {
        regulars.add(row.memberId);
      }
    }

    for (const memberId of regulars) {
      const [profile, window] = await Promise.all([
        this.members.find(guildId, memberId),
        this.activity.totalsForMember(guildId, memberId, DOSSIER_WINDOW_DAYS),
      ]);

      if (profile) {
        await claim(goneQuiet(profile, window, now), profile);
      }
    }

    // 3. Pics d'activité aujourd'hui.
    for (const row of await this.activity.leaderboard(guildId, "messages", 1, ALERT_CANDIDATES)) {
      if (row.value < 1) continue;

      const window = await this.activity.totalsForMember(guildId, row.memberId, DOSSIER_WINDOW_DAYS);
      await claim(activitySpike(row.memberId, row.value, window, DOSSIER_WINDOW_DAYS, now));
    }

    return alerts;
  }

  /**
   * Recalcule le score de fiabilité et le profil type de chaque membre présent du serveur. Un seul passage par serveur,
   * appelé par la boucle des alertes : le coût suit le serveur, jamais le nombre de serveurs.
   */
  async refreshTrust(guildId: string): Promise<number> {
    await this.settle(guildId);

    const now = this.clock();
    const since = windowStart(now, DOSSIER_WINDOW_DAYS);
    const [profiles, totalsList, churn, hourRows, daysList, edgeList] = await Promise.all([
      this.members.listPresent(guildId),
      this.activity.totalsByMember(guildId, DOSSIER_WINDOW_DAYS),
      this.store.identityChangeCounts(guildId, new Date(now.getTime() - DOSSIER_WINDOW_DAYS * DAY_MS)),
      this.store.hoursByMember(guildId, since),
      this.store.activeDays(guildId, since),
      this.store.edgeSummaries(guildId, since),
    ]);
    const totals = new Map(totalsList.map((row) => [row.memberId, row]));
    const changes = new Map(churn.map((row) => [row.memberId, row.count]));
    const activeDays = new Map(daysList.map((row) => [row.memberId, row.days]));
    const edges = new Map(edgeList.map((row) => [row.memberId, row]));
    const hoursOf = new Map<string, number[]>();

    for (const row of hourRows) {
      const hours = hoursOf.get(row.memberId) ?? Array.from({ length: 24 }, () => 0);
      hours[row.hour] = (hours[row.hour] ?? 0) + row.messages;
      hoursOf.set(row.memberId, hours);
    }

    const community = communityOf(
      profiles.map((profile) => ({
        messages: totals.get(profile.memberId)?.messages ?? 0,
        voiceSeconds: totals.get(profile.memberId)?.voiceSeconds ?? 0,
        contacts: edges.get(profile.memberId)?.contacts ?? 0,
        reactions: totals.get(profile.memberId)?.reactionsGiven ?? 0,
      })),
    );
    const records = profiles.map((profile): TrustRecord => {
      const memberTotals: Counters = totals.get(profile.memberId) ?? EMPTY_COUNTERS;
      const identityChanges = changes.get(profile.memberId) ?? 0;
      const trust = computeTrust({ profile, totals: memberTotals, identityChanges, now });
      const edge = edges.get(profile.memberId);
      const behavior = behaviorOf(
        {
          profile,
          totals: memberTotals,
          identityChanges,
          hours: hoursOf.get(profile.memberId) ?? [],
          activeDays: activeDays.get(profile.memberId) ?? 0,
          contacts: edge?.contacts ?? 0,
          sent: edge?.sent ?? 0,
          received: edge?.received ?? 0,
          windowDays: DOSSIER_WINDOW_DAYS,
          now,
        },
        community,
      );

      return {
        guildId,
        memberId: profile.memberId,
        computedAt: now,
        score: trust.score,
        factors: trust.factors,
        profile: behavior.primary,
        secondary: behavior.secondary,
        confidence: behavior.confidence,
        traits: behavior.traits,
      };
    });

    await this.store.replaceTrust(guildId, records);

    return records.length;
  }

  /** Les membres de fiabilité inférieure à `below` (25 par défaut), du moins fiable au plus fiable. */
  lowTrust(guildId: string, limit: number, below = TRUST_LOW_BELOW): Promise<readonly TrustRecord[]> {
    return this.store.lowTrust(guildId, below, limit);
  }

  trustOf(guildId: string, memberId: string): Promise<TrustRecord | null> {
    return this.store.trustOf(guildId, memberId);
  }

  /** Conserve la miniature d'une photo de profil (déjà réduite) ; ignore ce qui est vide, trop lourd ou déjà conservé. */
  async saveAvatar(guildId: string, memberId: string, hash: string, image: Uint8Array): Promise<boolean> {
    if (image.byteLength === 0 || image.byteLength > AVATAR_MAX_BYTES) {
      return false;
    }

    return this.store.saveAvatar({ guildId, memberId, hash, image, capturedAt: this.clock() });
  }

  hasAvatar(guildId: string, memberId: string, hash: string): Promise<boolean> {
    return this.store.hasAvatar(guildId, memberId, hash);
  }

  /** Efface tout ce que Phaéthon sait d'un membre, en attente comme enregistré. */
  forget(guildId: string, memberId: string): Promise<void> {
    // Queued behind the writes, as for the activity counters.
    return this.writes(async () => {
      this.tracker.forget(guildId, memberId);
      await this.store.deleteMember(guildId, memberId);
    });
  }

  /** Efface les données des membres partis depuis assez longtemps ; à appeler avant la purge des fiches. */
  async purgeDeparted(): Promise<number> {
    const due = await this.members.departedDue();

    for (const { guildId, memberId } of due) {
      await this.forget(guildId, memberId);
      await this.activity.forget(guildId, memberId);
    }

    return due.length;
  }

  async purgeExpired(now = this.clock()): Promise<number> {
    const cutoff = retentionCutoff(now);

    return this.store.purgeBefore(dayOf(cutoff), cutoff, {
      identityBefore: retentionCutoff(now, IDENTITY_RETENTION_DAYS),
      avatarsBefore: retentionCutoff(now, AVATAR_RETENTION_DAYS),
    });
  }
}

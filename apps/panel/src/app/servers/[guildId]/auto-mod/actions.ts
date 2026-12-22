"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import {
  deleteAutomodFilter,
  getAutomodPage,
  saveAutomodFilter,
  setAutomodGeneral,
  setAutomodLadder,
  setAutomodRule,
  type RulePatch,
} from "@/lib/panel-db/automod/automod";
import {
  FILTER_LIMITS,
  LADDER_LIMITS,
  RULE_KEYS,
  type AutomodPage,
  type FilterInput,
  type RuleKey,
  type Step,
} from "@/lib/panel-db/automod/automod-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { isIdList, isIdOrNull } from "@/lib/panel-db/tools/save-result";

export type AutomodError = "forbidden" | "invalid" | "unavailable";
export type AutomodResult = Readonly<{ ok: true; page: AutomodPage }> | Readonly<{ ok: false; error: AutomodError }>;

const invalid: AutomodResult = { ok: false, error: "invalid" };

async function run(write: () => Promise<AutomodPage>): Promise<AutomodResult> {
  try {
    return { ok: true, page: await write() };
  } catch (error) {
    if (error instanceof PanelForbiddenError) return { ok: false, error: "forbidden" };
    if (error instanceof PanelDataError) return { ok: false, error: "unavailable" };
    throw error;
  }
}

export async function loadAutomod(guildId: string): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  return run(() => getAutomodPage(id));
}

export async function saveRule(guildId: string, rule: RuleKey, patch: RulePatch): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  if (!RULE_KEYS.includes(rule) || typeof patch !== "object" || patch === null) return invalid;

  return run(() => setAutomodRule(id, rule, patch));
}

export async function saveLadder(guildId: string, steps: readonly Step[], windowHours: number): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  if (!Array.isArray(steps) || steps.length > LADDER_LIMITS.steps || !LADDER_LIMITS.windows.some((hours) => hours === windowHours)) {
    return invalid;
  }

  return run(() => setAutomodLadder(id, steps, windowHours));
}

export async function saveFilter(guildId: string, filter: FilterInput): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof filter?.name !== "string" ||
    filter.name.trim().length < 1 ||
    filter.name.length > FILTER_LIMITS.name ||
    typeof filter.pattern !== "string" ||
    filter.pattern.length < 1 ||
    filter.pattern.length > FILTER_LIMITS.pattern ||
    !isIdList(filter.channelIds, FILTER_LIMITS.scope) ||
    !isIdList(filter.roleIds, FILTER_LIMITS.scope)
  ) {
    return invalid;
  }

  return run(() => saveAutomodFilter(id, filter));
}

export async function removeFilter(guildId: string, filterId: number): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  if (!Number.isInteger(filterId) || filterId < 1) return invalid;

  return run(() => deleteAutomodFilter(id, filterId));
}

export async function saveGeneral(guildId: string, logChannelId: string | null, exemptRoleIds: readonly string[]): Promise<AutomodResult> {
  const id = guildIdOrNotFound(guildId);

  if (!isIdOrNull(logChannelId) || !isIdList(exemptRoleIds, FILTER_LIMITS.scope)) return invalid;

  return run(() => setAutomodGeneral(id, logChannelId, exemptRoleIds));
}

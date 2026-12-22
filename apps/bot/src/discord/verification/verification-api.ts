import type { Client } from "discord.js";

import { neverHandedOut } from "@/discord/roles/role-safety.ts";
import { messages } from "@/discord/messages.ts";
import type { ChannelPoster } from "@/discord/alerts/alert-poster.ts";
import { errorPanel, warningPanel } from "@/discord/ui/panels.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { VerificationApi } from "@/domain/verification/verification-api.ts";
import type { VerificationService } from "@/domain/verification/verification-service.ts";
import type { RiskAssessment, RiskReason } from "@/domain/verification/verification-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.verification;

type Dependencies = Readonly<{
  client: Client;
  service: VerificationService;
  post: ChannelPoster;
  auditLog: AuditLog;
}>;

function reasonLine(reason: RiskReason): string {
  const lines = text.alert.reasons;

  switch (reason.code) {
    case "raid":
      return lines.raid(reason.count);
    case "nuke":
      return lines.nuke(reason.count);
    case "ban":
      return lines.ban(reason.count);
    case "shared_ip":
      return lines.sharedIp(reason.count);
    case "shared_fingerprint":
      return lines.sharedFingerprint(reason.count);
    case "proxy":
      return lines.proxy;
    case "automation":
      return lines.automation;
  }
}

function alertPanel(userId: string, assessment: RiskAssessment) {
  const level = assessment.level === "high" ? text.alert.levels.high : text.alert.levels.moderate;

  return warningPanel({
    category: "admin",
    title: text.alert.title,
    description: text.alert.description(`<@${userId}>`, assessment.score, level),
    fields: [
      { name: text.alert.scoreField, value: `${assessment.score}/100` },
      { name: text.alert.reasonsField, value: assessment.reasons.map((reason) => `- ${reasonLine(reason)}`).join("\n") || "—" },
    ],
    footer: text.alert.noOrigin,
    timestamp: true,
  });
}

export function createVerificationApi({ client, service, post, auditLog }: Dependencies): VerificationApi {
  const audit = (
    action: "verification.passed" | "verification.flagged" | "verification.role_failed",
    guildId: string,
    userId: string,
    metadata: Record<string, string | number | boolean | null>,
  ) =>
    auditLog
      .append({ id: crypto.randomUUID(), action, guildId, occurredAt: new Date(), actorId: null, targetId: userId, metadata })
      .catch((error: unknown) =>
        logger.error("Failed to append audit event", { action, error: error instanceof Error ? error.message : String(error) }),
      );

  return {
    available: () => service.available,
    tooManyAttempts: (ip) => service.tooManyAttempts(ip),

    async inspect(token) {
      const info = await service.inspect(token);
      const guild = info ? (client.guilds.cache.get(info.gate.guildId) ?? null) : null;

      return info && guild
        ? { guildName: guild.name, guildIcon: guild.iconURL({ size: 128 }), title: info.gate.title, expiresAt: info.expiresAt }
        : null;
    },

    async complete(submission) {
      if (!service.available) {
        return { ok: false, reason: "unavailable" };
      }

      const verified = await service.complete(submission);

      if (!verified) {
        return { ok: false, reason: "invalid" };
      }

      const { gate, userId, assessment, recordId } = verified;
      const guild = client.guilds.cache.get(gate.guildId);
      const member = guild ? await guild.members.fetch(userId).catch(() => null) : null;

      if (!guild || !member) {
        return { ok: false, reason: "invalid" };
      }

      let roleGiven = member.roles.cache.has(gate.roleId);

      const gateRole = guild.roles.cache.get(gate.roleId);

      if (!roleGiven && !(gateRole && neverHandedOut(gateRole))) {
        try {
          await member.roles.add(gate.roleId, "Vérification anti-bot réussie");
          roleGiven = true;
        } catch (error) {
          logger.warn("Verification could not give the role", {
            guildId: guild.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (roleGiven) {
        await service.markRoleGiven(recordId).catch(() => undefined);
      } else {
        await audit("verification.role_failed", guild.id, userId, { gate: gate.id });
        await post(
          guild.id,
          errorPanel({
            category: "admin",
            title: text.roleFailedTitle,
            description: text.roleFailedAlert(`<@${userId}>`, `<@&${gate.roleId}>`),
          }),
        );
      }

      await audit("verification.passed", guild.id, userId, { gate: gate.id, score: assessment.score, role_given: roleGiven });

      if (verified.alert) {
        await audit("verification.flagged", guild.id, userId, { gate: gate.id, score: assessment.score });
        await post(guild.id, alertPanel(userId, assessment));
      }

      return { ok: true, guildName: guild.name, roleGiven };
    },
  };
}

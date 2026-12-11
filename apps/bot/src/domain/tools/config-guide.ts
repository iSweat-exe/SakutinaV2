import type { GuildSettings } from "@/domain/guilds/guild-types.ts";
import type { OnboardingSettings, TicketSettings } from "./tools-types.ts";

export type GuideStepId = "alerts" | "roles" | "welcome" | "tickets" | "automod" | "antiRaid" | "logs";

export type GuideStep = Readonly<{ id: GuideStepId; done: boolean }>;

/** Où en est la configuration du serveur : une étape est « faite » dès que son réglage principal est en place. */
export function guideSteps(
  settings: GuildSettings,
  onboarding: OnboardingSettings,
  tickets: TicketSettings,
  messageLogEnabled: boolean,
): GuideStep[] {
  const { automod } = settings;

  return [
    { id: "alerts", done: settings.alertChannelId !== null },
    { id: "roles", done: settings.adminRoleIds.length + settings.moderatorRoleIds.length > 0 },
    {
      id: "welcome",
      done: onboarding.welcomeEnabled || onboarding.farewellEnabled || onboarding.dmEnabled || onboarding.autoRoleIds.length > 0,
    },
    { id: "tickets", done: tickets.enabled },
    {
      id: "automod",
      done: automod.spam || automod.links || automod.words || automod.mentions || automod.caps || automod.invites,
    },
    { id: "antiRaid", done: settings.antiRaid.enabled },
    { id: "logs", done: messageLogEnabled },
  ];
}

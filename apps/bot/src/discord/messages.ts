/**
 * Textes affichés aux utilisateurs, en français, centralisés. Ce sont des
 * libellés et des phrases : la mise en forme (embeds, couleurs) est dans `ui/`.
 */

import { bugMessages } from "./messages/bug.ts";
import { rolesMessages } from "./messages/roles.ts";
import { invitesMessages } from "./messages/invites.ts";
import { jobMessages } from "./messages/job.ts";
import { statusMessages } from "./messages/status.ts";
import { countingMessages } from "./messages/counting.ts";
import { engagementMessages } from "./messages/engagement.ts";
import { groupsMessages } from "./messages/groups.ts";
import { verificationMessages } from "./messages/verification.ts";
import { messageLogMessages } from "./messages/message-log.ts";
import { serverLogMessages } from "./messages/server-log.ts";
import { nsfwMessages } from "./messages/nsfw.ts";
import { suggestionMessages } from "./messages/suggestion.ts";
import { eventsMessages } from "./messages/events.ts";
import { helpMessages } from "./messages/help.ts";
import { errorsMessages } from "./messages/errors.ts";
import { controlsMessages } from "./messages/controls.ts";
import { balanceActionsMessages } from "./messages/balance-actions.ts";
import { forgetDialogMessages } from "./messages/forget-dialog.ts";
import { adminMessages } from "./messages/admin.ts";
import { generalMessages } from "./messages/general.ts";
import { antiRaidMessages } from "./messages/anti-raid.ts";
import { antiNukeMessages } from "./messages/anti-nuke.ts";
import { economyMessages } from "./messages/economy.ts";
import { cardMessages } from "./messages/card.ts";
import { trackingMessages } from "./messages/tracking.ts";
import { phaethonMessages } from "./messages/phaethon.ts";
import { casinoMessages } from "./messages/casino.ts";
import { automodMessages } from "./messages/automod.ts";
import { moderationMessages } from "./messages/moderation.ts";
import { marketMessages } from "./messages/market.ts";
import { shopMessages } from "./messages/shop.ts";
import { shopAdminMessages } from "./messages/shop-admin.ts";
import { playerMessages } from "./messages/player.ts";
import { socialMessages } from "./messages/social.ts";
import { staffAlertsMessages } from "./messages/staff-alerts.ts";
import { todoReminderMessages } from "./messages/todo-reminder.ts";
import { changelogMessages } from "./messages/changelog.ts";
import { configMessages, onboardingMessages, pollMessages, rolePanelMessages, ticketMessages } from "./messages/tools.ts";
import { progressMessages } from "./messages/progress.ts";

export const messages = {
  status: statusMessages,
  groups: groupsMessages,
  counting: countingMessages,
  engagement: engagementMessages,
  messageLog: messageLogMessages,
  serverLog: serverLogMessages,
  suggestion: suggestionMessages,
  nsfw: nsfwMessages,
  events: eventsMessages,
  progress: progressMessages,
  changelog: changelogMessages,
  staffAlerts: staffAlertsMessages,
  todoReminder: todoReminderMessages,
  help: helpMessages,
  errors: errorsMessages,
  controls: controlsMessages,
  balanceActions: balanceActionsMessages,
  forgetDialog: forgetDialogMessages,
  admin: adminMessages,
  general: generalMessages,
  antiRaid: antiRaidMessages,
  antiNuke: antiNukeMessages,
  economy: economyMessages,
  card: cardMessages,
  tracking: trackingMessages,
  phaethon: phaethonMessages,
  casino: casinoMessages,
  automod: automodMessages,
  moderation: moderationMessages,
  market: marketMessages,
  shop: shopMessages,
  shopAdmin: shopAdminMessages,
  player: playerMessages,
  social: socialMessages,
  ticket: ticketMessages,
  onboarding: onboardingMessages,
  rolePanel: rolePanelMessages,
  verification: verificationMessages,
  poll: pollMessages,
  invites: invitesMessages,
  config: configMessages,
  job: jobMessages,
  roles: rolesMessages,
  bug: bugMessages,
} as const;

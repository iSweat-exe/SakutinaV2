import type { Client } from "discord.js";

import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { TodoReminderNotifier } from "@/domain/developers/todo-reminders.ts";

/** Sends the reminder in private message to the assigned developer. Throws when Discord refuses (closed private messages). */
export function createTodoReminderNotifier(client: Client): TodoReminderNotifier {
  const text = messages.todoReminder;

  return async (discordId, reminder) => {
    if (!client.isReady()) {
      throw new Error("Discord client not ready");
    }

    const channel = await (await client.users.fetch(discordId)).createDM();

    await post(
      channel,
      createPanel({
        category: "admin",
        tone: reminder.threshold === "24h" ? "warning" : "danger",
        title: text.titles[reminder.threshold],
        description: text.body(
          reminder.title,
          Math.floor(reminder.deadline.getTime() / 1000),
          reminder.threshold === "late",
          reminder.blockedBy,
        ),
        footer: text.footer,
      }),
    );
  };
}

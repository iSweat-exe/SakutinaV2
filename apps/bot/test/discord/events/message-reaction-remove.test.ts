import { expect, test } from "bun:test";

import { events } from "@/discord/events/index.ts";
import { messageReactionRemove } from "@/discord/events/message-reaction-remove.ts";

test("messageReactionRemove est enregistré dans la liste des événements", () => {
  expect(events).toContain(messageReactionRemove);
});

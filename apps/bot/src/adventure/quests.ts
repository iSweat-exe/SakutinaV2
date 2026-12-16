import type { QuestItem } from "@sakutina/activity-protocol";
import type { QuestView } from "@/domain/progress/progress-service.ts";
import type { AdventureTexts, Handlers } from "./context.ts";

const itemOf = (view: QuestView, texts: AdventureTexts): QuestItem => {
  const text = texts.quest(view.def.id);

  return {
    id: view.def.id,
    name: text?.name ?? view.def.id,
    description: text?.description ?? "",
    progress: Math.min(view.progress, view.goal),
    goal: view.goal,
    done: view.doneAt !== null,
    xp: view.def.xp,
    coins: view.def.coins,
  };
};

/** Quests are read-only here: they advance by themselves as the member plays (messages, voice, work, casino…). */
export const questHandlers: Pick<Handlers, "quests"> = {
  async quests({ deps, guildId, memberId }) {
    const board = await deps.progress.questBoard(guildId, memberId);
    const community = board.community;
    const communityText = community ? deps.texts.quest(community.def.id) : undefined;

    return {
      enabled: board.enabled,
      daily: board.daily.map((view) => itemOf(view, deps.texts)),
      weekly: board.weekly.map((view) => itemOf(view, deps.texts)),
      community: community
        ? {
            id: community.def.id,
            name: communityText?.name ?? community.def.id,
            description: communityText?.description ?? "",
            progress: Math.min(community.row.progress, community.row.goal),
            goal: community.row.goal,
            done: community.row.doneAt !== null,
            mine: community.mine,
          }
        : null,
    };
  },
};

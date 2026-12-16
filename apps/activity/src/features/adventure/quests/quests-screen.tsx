import { useCallback } from "react";

import type { QuestItem } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { useRemote } from "../shared/use-remote.ts";
import { Loaded, Meter, ScreenFrame } from "../shared/ui.tsx";

function Quest({ quest }: { quest: QuestItem }) {
  const rewards = [quest.xp > 0 ? `${fmt(quest.xp)} XP` : null, quest.coins > 0 ? `${fmt(quest.coins)} pièces` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={`av-card av-quest${quest.done ? " done" : ""}`}>
      <div className="av-row">
        <strong className="dsp">{quest.name}</strong>
        <span className="av-hint">{quest.done ? "Terminée" : `${fmt(quest.progress)} / ${fmt(quest.goal)}`}</span>
      </div>
      <p className="av-hint">{quest.description}</p>
      <Meter value={quest.progress} max={quest.goal} label={quest.name} />
      <p className="av-reward">Récompense : {rewards || "—"}</p>
    </li>
  );
}

/** Daily, weekly and community quests. They advance on their own as the player chats, works or plays: nothing to click here. */
export function QuestsScreen() {
  const { client } = useAdventure();
  const remote = useRemote(useCallback(() => client.call("quests"), [client]));

  return (
    <ScreenFrame title="Quêtes" hint="Elles avancent toutes seules quand tu discutes, travailles ou joues.">
      <Loaded remote={remote}>
        {(quests) =>
          !quests.enabled ? (
            <p className="av-note">Les quêtes ne sont pas ouvertes sur ce serveur.</p>
          ) : (
            <>
              <h3 className="dsp av-sub">Du jour</h3>
              <ul className="av-list">
                {quests.daily.map((quest) => (
                  <Quest key={quest.id} quest={quest} />
                ))}
              </ul>
              <h3 className="dsp av-sub">De la semaine</h3>
              <ul className="av-list">
                {quests.weekly.map((quest) => (
                  <Quest key={quest.id} quest={quest} />
                ))}
              </ul>
              {quests.community && (
                <>
                  <h3 className="dsp av-sub">De la communauté</h3>
                  <article className="av-card av-quest">
                    <div className="av-row">
                      <strong className="dsp">{quests.community.name}</strong>
                      <span className="av-hint">
                        {quests.community.done ? "Terminée" : `${fmt(quests.community.progress)} / ${fmt(quests.community.goal)}`}
                      </span>
                    </div>
                    <p className="av-hint">{quests.community.description}</p>
                    <Meter value={quests.community.progress} max={quests.community.goal} label={quests.community.name} />
                    <p className="av-reward">Ta part : {fmt(quests.community.mine)}</p>
                  </article>
                </>
              )}
            </>
          )
        }
      </Loaded>
    </ScreenFrame>
  );
}

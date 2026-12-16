import { useCallback, useEffect, useMemo, useState } from "react";

import type { AdventureBalance, OverviewView } from "@sakutina/activity-protocol";
import { createAdventureClient } from "@/shared/net/adventure.ts";
import type { Session } from "@/shared/net/discord.ts";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { LevelBadge } from "@/shared/ui/level-badge.tsx";
import { Toast } from "@/shared/ui/toast.tsx";
import { WalletPill } from "@/shared/ui/wallet-pill.tsx";
import { ADVENTURE_SCREENS } from "./adventure-screens.ts";
import { AdventureContext, type NoticeTone } from "./shared/adventure-context.tsx";

const NOTICE_MS = 3_200;

/**
 * Adventure mode: the player's account on the server as screens (daily, quests, professions, shop…), with no slash command.
 * Everything goes through `POST /api/activity/adventure`; the interface never decides a rule.
 */
export function AdventureRoot({ session, onMenu }: { session: Session; onMenu: () => void }) {
  const [balance, setBalance] = useState<AdventureBalance | null>(null);
  const [overview, setOverview] = useState<OverviewView | null>(null);
  const [screenId, setScreenId] = useState(ADVENTURE_SCREENS[0]!.id);
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone; at: number } | null>(null);
  const client = useMemo(() => createAdventureClient(session.token, setBalance), [session.token]);

  const refreshOverview = useCallback(() => {
    void client.call("overview").then((reply) => {
      if (reply.ok) setOverview(reply.data);
    });
  }, [client]);

  useEffect(refreshOverview, [refreshOverview]);

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => setNotice(null), NOTICE_MS);

    return () => clearTimeout(timer);
  }, [notice]);

  const notify = useCallback((text: string, tone: NoticeTone = "good") => setNotice({ text, tone, at: Date.now() }), []);
  const api = useMemo(
    () => ({ client, balance, notify, refreshOverview, overview, go: setScreenId }),
    [client, balance, notify, refreshOverview, overview],
  );
  const current = ADVENTURE_SCREENS.find((screen) => screen.id === screenId) ?? ADVENTURE_SCREENS[0]!;
  const level = overview?.level ?? null;

  return (
    <AdventureContext.Provider value={api}>
      <div className="g adv">
        <div className="game-header">
          <BackButton onClick={onMenu} label="Accueil" />
          <div className="logo" style={{ fontSize: 34 }}>
            AVENTURE
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {level && <LevelBadge level={level.level} into={level.into} needed={level.needed} />}
            <WalletPill value={balance?.wallet ?? 0} />
          </div>
        </div>
        <nav className="av-nav" aria-label="Aventure">
          {ADVENTURE_SCREENS.map((screen) => (
            <button
              key={screen.id}
              className={`av-nav-b${screen.id === current.id ? " on" : ""}`}
              aria-current={screen.id === current.id ? "page" : undefined}
              onClick={() => setScreenId(screen.id)}
            >
              {screen.label}
            </button>
          ))}
        </nav>
        <main className="av-main panel">
          <current.Component key={current.id} />
        </main>
        {notice && (
          <Toast
            key={notice.at}
            tone={notice.tone === "bad" ? "alert" : "info"}
            role={notice.tone === "bad" ? "alert" : "status"}
            size={24}
          >
            {notice.text}
          </Toast>
        )}
      </div>
    </AdventureContext.Provider>
  );
}

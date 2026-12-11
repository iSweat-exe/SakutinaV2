import type { ReactNode } from "react";

import type { LevelView } from "@sakutina/activity-protocol";
import { BackButton } from "./back-button.tsx";
import { LevelBadge } from "./level-badge.tsx";
import { WalletPill } from "./wallet-pill.tsx";

/** Top bar of a game screen: back to the lounge, the game's name, then the player's level and wallet. */
export function GameHeader({
  title,
  extra,
  center,
  beforeWallet,
  gap = 14,
  level,
  wallet,
  onBack,
}: {
  title: string;
  extra?: ReactNode;
  center?: ReactNode;
  beforeWallet?: ReactNode;
  gap?: number;
  level: LevelView | null;
  wallet: number;
  onBack: () => void;
}) {
  return (
    <div className="game-header">
      <BackButton onClick={onBack} />
      <div style={{ display: "flex", alignItems: "center", gap }}>
        <div className="logo" style={{ fontSize: 34 }}>
          {title}
        </div>
        {extra}
      </div>
      {center}
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {beforeWallet}
        {level && <LevelBadge level={level.level} into={level.into} needed={level.needed} />}
        <WalletPill value={wallet} />
      </div>
    </div>
  );
}

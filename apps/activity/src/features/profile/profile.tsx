import { useState } from "react";

import type { HallView } from "@sakutina/activity-protocol";
import { useTimeouts } from "@/shared/hooks/use-timeouts.ts";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Pill } from "@/shared/ui/wallet-pill.tsx";
import { CosmeticCard } from "./cosmetic-card.tsx";
import type { Connection } from "@/shared/net/socket.ts";
import { SLOT_LABELS, shopItems, type Equipped, type Slot } from "@/shared/lib/cosmetics.ts";
import { ProfilePreview } from "./profile-preview.tsx";

const SLOTS = Object.keys(SLOT_LABELS) as Slot[];
const FLASH_MS = 520;

type Props = Readonly<{
  hall: HallView;
  owned: readonly string[];
  equipped: Equipped;
  equip: (slot: Slot, id: string) => void;
  send: Connection["send"];
  onBack: () => void;
}>;

export function Profile({ hall, owned, equipped, equip, send, onBack }: Props) {
  const [tab, setTab] = useState<Slot>("backs");
  const [flash, setFlash] = useState(0);
  const { later } = useTimeouts();
  const me = hall.members.find((member) => member.memberId === hall.you);
  const name = me?.name ?? "?";
  const level = hall.level?.level ?? 0;
  const developer = hall.developers.includes(hall.you);

  const choose = (item: string) => {
    equip(tab, item);
    setFlash((n) => n + 1);
    later(() => setFlash(0), FLASH_MS);
  };

  return (
    <>
      <div
        style={{
          position: "absolute",
          left: 28,
          right: 28,
          top: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <BackButton onClick={onBack} keep={false} />
          <div className="logo" style={{ fontSize: 34 }}>
            MA TENUE
          </div>
        </div>
        <Pill value={me?.wallet ?? 0} />
      </div>

      <ProfilePreview hall={hall} name={name} equipped={equipped} flash={flash} />

      <div style={{ position: "absolute", left: 432, right: 28, top: 88, zIndex: 10, display: "flex", flexDirection: "column", gap: 22 }}>
        <div role="tablist" style={{ display: "flex", gap: 12 }}>
          {SLOTS.map((slot) => (
            <button
              key={slot}
              className={`tab${tab === slot ? " on" : ""}`}
              role="tab"
              aria-selected={tab === slot}
              onClick={() => setTab(slot)}
            >
              {SLOT_LABELS[slot]}
            </button>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3,minmax(0,1fr))",
            gap: 22,
            maxHeight: 560,
            overflowY: "auto",
            padding: "4px 6px 10px",
          }}
        >
          {shopItems(tab, developer).map((item, index) => (
            <CosmeticCard
              key={item.id}
              slot={tab}
              item={item}
              index={index}
              equipped={equipped[tab] === item.id}
              level={level}
              owned={owned}
              wallet={me?.wallet ?? 0}
              you={hall.you}
              name={name}
              onEquip={() => choose(item.id)}
              onBuy={() => send({ type: "buy_cosmetic", slot: tab, id: item.id })}
            />
          ))}
        </div>
      </div>
    </>
  );
}

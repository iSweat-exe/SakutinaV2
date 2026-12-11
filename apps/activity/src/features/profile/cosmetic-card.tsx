import { chipRing } from "@/shared/lib/colors.ts";
import { Avatar } from "@/shared/ui/avatar.tsx";
import { isOwned, type Cosmetic, type Slot } from "@/shared/lib/cosmetics.ts";

type Action = Readonly<{ text: string; cls: string; off: boolean }>;

function actionOf(item: Cosmetic, equipped: boolean, level: number): Action {
  if (equipped) return { text: "Équipé ✓", cls: "btn-c", off: false };
  if (isOwned(item, level)) return { text: "Équiper", cls: "btn-y", off: false };
  if (item.lvl !== undefined) return { text: `Niveau ${item.lvl}`, cls: "btn-g", off: true };

  return { text: "Bientôt", cls: "btn-g", off: true };
}

function Swatch({ slot, item, you, name }: { slot: Slot; item: Cosmetic; you: string; name: string }) {
  switch (slot) {
    case "felt":
      return null;
    case "backs":
      return <div className="mini" style={{ background: item.bg, boxShadow: "inset 0 0 0 4px #fffdf5,0 4px 0 rgba(0,0,0,.35)" }} />;
    case "chips":
      return (
        <div className="pvchip" style={{ background: chipRing(item.c ?? "#fff"), width: 76, height: 76 }}>
          <i style={{ background: item.c }} />
        </div>
      );
    case "frames":
      return (
        <div className="ringav" style={{ width: 84, height: 84, background: item.bg, boxShadow: item.sh }}>
          <Avatar id={you} name={name} size={68} font={34} />
        </div>
      );
  }
}

function LockIcon() {
  return (
    <div className="lockov">
      <svg width="38" height="38" viewBox="0 0 38 38" aria-label="Verrouillé">
        <rect x="7" y="16" width="24" height="18" rx="5" fill="#ffcf3f" stroke="#170b38" strokeWidth="3.5" />
        <path d="M12 16v-4a7 7 0 0 1 14 0v4" fill="none" stroke="#170b38" strokeWidth="3.5" />
      </svg>
    </div>
  );
}

type Props = Readonly<{
  slot: Slot;
  item: Cosmetic;
  index: number;
  equipped: boolean;
  level: number;
  you: string;
  name: string;
  onEquip: () => void;
}>;

/** One cosmetic of the shop grid: a swatch, its name, and the equip / locked button. */
export function CosmeticCard({ slot, item, index, equipped, level, you, name, onEquip }: Props) {
  const action = actionOf(item, equipped, level);
  const locked = !isOwned(item, level) && item.lvl !== undefined;

  return (
    <div className={`item${equipped ? " eq" : ""}`} style={{ animationDelay: `${(index * 0.05).toFixed(2)}s` }}>
      <div className="sw" style={{ background: slot === "felt" ? item.bg : "rgba(255,255,255,.1)" }}>
        <Swatch slot={slot} item={item} you={you} name={name} />
        {locked && <LockIcon />}
      </div>
      <b className="dsp" style={{ fontSize: 22, lineHeight: 1 }}>
        {item.name}
      </b>
      <button className={`btn sm ${action.cls}`} style={{ width: "100%", height: 44 }} disabled={action.off} onClick={onEquip}>
        {action.text}
      </button>
    </div>
  );
}

import { useState } from "react";

import type { HallView } from "@sakutina/activity-protocol";
import { CATALOG, SLOT_LABELS, find, isOwned, type Cosmetic, type Equipped, type Slot } from "./cosmetics.ts";
import { Avatar, Back, Coin, fmt, chipRing, percentOf } from "./ui.tsx";

const SLOTS = Object.keys(SLOT_LABELS) as Slot[];

export function Profile({ hall, equipped, equip, onBack }: { hall: HallView; equipped: Equipped; equip: (slot: Slot, id: string) => void; onBack: () => void }) {
  const [tab, setTab] = useState<Slot>("backs");
  const [flash, setFlash] = useState(0);
  const me = hall.members.find((member) => member.memberId === hall.you);
  const level = hall.level?.level ?? 0;
  const back = find("backs", equipped.backs);
  const chip = find("chips", equipped.chips);
  const felt = find("felt", equipped.felt);
  const frame = find("frames", equipped.frames);

  const poke = () => {
    setFlash((n) => n + 1);
    setTimeout(() => setFlash(0), 520);
  };

  const button = (item: Cosmetic): { text: string; cls: string; off: boolean } => {
    if (equipped[tab] === item.id) return { text: "Équipé ✓", cls: "btn-c", off: false };
    if (isOwned(item, level)) return { text: "Équiper", cls: "btn-y", off: false };
    if (item.lvl !== undefined) return { text: `Niveau ${item.lvl}`, cls: "btn-g", off: true };

    return { text: "Bientôt", cls: "btn-g", off: true };
  };

  return (
    <>
      <div style={{ position: "absolute", left: 28, right: 28, top: 18, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button className="btn btn-g sm" onClick={onBack}>
            <Back />
            Salon
          </button>
          <div className="logo" style={{ fontSize: 34 }}>MA TENUE</div>
        </div>
        <div className="pill">
          <Coin />
          <span className="dsp" style={{ fontSize: 22 }}>{fmt(me?.wallet ?? 0)}</span>
        </div>
      </div>

      <div className="panel" style={{ position: "absolute", left: 28, top: 86, width: 380, height: 610, padding: 24, zIndex: 10, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div style={{ position: "relative", width: 152, height: 152, display: "grid", placeItems: "center" }}>
          <div className="ringav" style={{ width: 152, height: 152, background: frame.bg, boxShadow: frame.sh }}>
            <Avatar id={hall.you} name={me?.name ?? "?"} size={128} font={64} />
          </div>
        </div>
        <div className="dsp" style={{ fontSize: 32, lineHeight: 1 }}>{me?.name ?? ""}</div>
        {hall.level && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}>
            <div className="dsp" style={{ fontSize: 20, background: "var(--c)", color: "var(--ink)", border: "3px solid var(--ink)", borderRadius: 12, padding: "4px 9px", boxShadow: "0 3px 0 var(--ink)" }}>Niv {hall.level.level}</div>
            <div className="xp" style={{ flex: 1 }}><i style={{ width: `${percentOf(hall.level)}%` }} /></div>
            <span style={{ fontSize: 14, color: "var(--muted)" }}>{fmt(hall.level.into)} / {fmt(hall.level.needed)}</span>
          </div>
        )}
        <div style={{ width: "100%", height: 230, marginTop: 8, borderRadius: 24, border: "4px solid var(--ink)", position: "relative", background: felt.bg, boxShadow: "inset 0 0 0 6px rgba(255,255,255,.14),inset 0 -22px 40px rgba(0,0,0,.22)", display: "flex", alignItems: "center", justifyContent: "center", gap: 26, transition: "background .3s" }}>
          <div className="pvcard" style={{ background: back.bg, boxShadow: "inset 0 0 0 5px #fffdf5,0 7px 0 rgba(23,11,56,.4)", transform: "rotate(-8deg)" }} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 30 }}>
            <div className="pvchip" style={{ background: chipRing(chip.c ?? "#ff4f8b") }}><i style={{ background: chip.c }} /></div>
            <div className="pvchip" style={{ background: chipRing(chip.c ?? "#ff4f8b"), marginTop: -44, transform: "translateX(8px)" }}><i style={{ background: chip.c }} /></div>
          </div>
          {flash > 0 && <div key={flash} className="flash" />}
        </div>
        <span style={{ fontSize: 15, color: "var(--muted)", textAlign: "center" }}>Aperçu en direct sur la table. Visible sur ton écran uniquement.</span>
      </div>

      <div style={{ position: "absolute", left: 432, right: 28, top: 88, zIndex: 10, display: "flex", flexDirection: "column", gap: 22 }}>
        <div role="tablist" style={{ display: "flex", gap: 12 }}>
          {SLOTS.map((slot) => (
            <button key={slot} className={`tab${tab === slot ? " on" : ""}`} role="tab" aria-selected={tab === slot} onClick={() => setTab(slot)}>{SLOT_LABELS[slot]}</button>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 22 }}>
          {CATALOG[tab].map((item, index) => {
            const action = button(item);
            const locked = !isOwned(item, level) && item.lvl !== undefined;

            return (
              <div key={item.id} className={`item${equipped[tab] === item.id ? " eq" : ""}`} style={{ animationDelay: `${(index * 0.05).toFixed(2)}s` }}>
                <div className="sw" style={{ background: tab === "felt" ? item.bg : "rgba(255,255,255,.1)" }}>
                  {tab === "backs" && <div className="mini" style={{ background: item.bg, boxShadow: "inset 0 0 0 4px #fffdf5,0 4px 0 rgba(0,0,0,.35)" }} />}
                  {tab === "chips" && <div className="pvchip" style={{ background: chipRing(item.c ?? "#fff"), width: 76, height: 76 }}><i style={{ background: item.c }} /></div>}
                  {tab === "frames" && (
                    <div className="ringav" style={{ width: 84, height: 84, background: item.bg, boxShadow: item.sh }}>
                      <Avatar id={hall.you} name={me?.name ?? "?"} size={68} font={34} />
                    </div>
                  )}
                  {locked && (
                    <div className="lockov">
                      <svg width="38" height="38" viewBox="0 0 38 38" aria-label="Verrouillé">
                        <rect x="7" y="16" width="24" height="18" rx="5" fill="#ffcf3f" stroke="#170b38" strokeWidth="3.5" />
                        <path d="M12 16v-4a7 7 0 0 1 14 0v4" fill="none" stroke="#170b38" strokeWidth="3.5" />
                      </svg>
                    </div>
                  )}
                </div>
                <b className="dsp" style={{ fontSize: 22, lineHeight: 1 }}>{item.name}</b>
                <button
                  className={`btn sm ${action.cls}`}
                  style={{ width: "100%", height: 44 }}
                  disabled={action.off}
                  onClick={() => {
                    equip(tab, item.id);
                    poke();
                  }}
                >
                  {action.text}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

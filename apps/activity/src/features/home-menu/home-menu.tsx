import type { ReactNode } from "react";

import type { Session } from "@/shared/net/discord.ts";

export type Mode = "casino" | "adventure";

const MODES: readonly Readonly<{ id: Mode; name: string; text: string; art: ReactNode }>[] = [
  {
    id: "casino",
    name: "Casino",
    text: "Blackjack, roulette, machine à sous, poker, dés, snake : joue à plusieurs avec ton salon vocal.",
    art: (
      <svg width="200" height="150" viewBox="0 0 200 150" aria-hidden="true">
        <rect x="26" y="26" width="76" height="104" rx="12" fill="#fffdf5" stroke="#170b38" strokeWidth="5" transform="rotate(-12 64 78)" />
        <rect x="96" y="26" width="76" height="104" rx="12" fill="#fffdf5" stroke="#170b38" strokeWidth="5" transform="rotate(10 134 78)" />
        <path
          d="M134 56l7 14 15 2-11 10 3 15-14-8-14 8 3-15-11-10 15-2z"
          fill="#e5214b"
          stroke="#170b38"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cx="64" cy="88" r="14" fill="#170b38" />
      </svg>
    ),
  },
  {
    id: "adventure",
    name: "Aventure",
    text: "Ton compte sur le serveur en images : quotidien, travail, quêtes, métiers, boutique, inventaire et bourse.",
    art: (
      <svg width="200" height="150" viewBox="0 0 200 150" aria-hidden="true">
        <path d="M10 130 70 40l34 50 28-34 58 74z" fill="#6ee7a8" stroke="#170b38" strokeWidth="5" strokeLinejoin="round" />
        <circle cx="156" cy="34" r="18" fill="#ffcf3f" stroke="#170b38" strokeWidth="5" />
        <path d="M70 40l14 20-14 8-12-10z" fill="#fff" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    ),
  },
];

/** What the player sees first: two doors, the table games (Casino) or the account screens (Aventure). */
export function HomeMenu({ session, onPick }: { session: Session; onPick: (mode: Mode) => void }) {
  return (
    <div className="g">
      <div className="cone a" />
      <div className="cone b" />
      <h1 className="hm-title">Bienvenue, {session.username}</h1>
      <p className="hm-sub">Que veux-tu faire ?</p>
      <div className="hm-cards">
        {MODES.map((mode) => (
          <button key={mode.id} className="hm-card" onClick={() => onPick(mode.id)}>
            <span className={`hm-art ${mode.id}`}>{mode.art}</span>
            <span className="hm-body">
              <span className="hm-name">{mode.name}</span>
              <span className="hm-text">{mode.text}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

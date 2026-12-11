import { useState } from "react";

import type { PokerView } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Chip } from "@/shared/ui/chip.tsx";
import { Coin } from "@/shared/ui/coin.tsx";

const BUY_INS = [
  { value: 200, color: "#ff4f8b" },
  { value: 300, color: "#3fd8ff" },
  { value: 500, color: "#3be07a" },
  { value: 750, color: "#8b4dff" },
  { value: 1000, color: "#ffcf3f" },
] as const;

/** The buy-in amounts the table accepts (the server's range). */
const options = (view: PokerView) => BUY_INS.filter((option) => option.value >= view.buyIn.min && option.value <= view.buyIn.max);

type Props = Readonly<{ view: PokerView; onSit: (amount: number) => void; onBack: () => void }>;

/** « S'asseoir à la table »: how many chips to bring, and the rules of the table. */
export function BuyIn({ view, onSit, onBack }: Props) {
  const choices = options(view);
  const [amount, setAmount] = useState(Math.min(500, view.buyIn.max));
  const wallet = view.balance ?? 0;
  const poor = wallet < amount;

  return (
    <div className="pk-ov">
      <div
        className="panel"
        style={{
          width: 860,
          padding: "26px 30px",
          display: "flex",
          gap: 30,
          animation: "slam .5s cubic-bezier(.3,1.5,.5,1) both",
          background: "rgba(28,14,77,.97)",
        }}
      >
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            className="dsp"
            style={{ fontSize: 38, WebkitTextStroke: "8px var(--ink)", paintOrder: "stroke fill", textShadow: "0 5px 0 var(--ink)" }}
          >
            S'asseoir à la table
          </div>
          <div className="pk-rl">
            Choisis combien de jetons tu apportes à la table. Tu peux repartir à tout moment avec ce qu'il te reste.
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 4 }}>
            {choices.map((option) => (
              <button
                key={option.value}
                className={`pk-cb${amount === option.value ? " sel" : ""}`}
                onClick={() => setAmount(option.value)}
                aria-label={`Apporter ${option.value}`}
              >
                <Chip color={option.color} value={option.value} style={{ width: 72, height: 72 }} />
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
            <span className="dsp" style={{ fontSize: 22 }}>
              Tu apportes
            </span>
            <Coin />
            <b className="dsp" style={{ fontSize: 34, color: "var(--y)", WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>
              {fmt(amount)}
            </b>
            <span className="pk-rl">sur {fmt(wallet)}</span>
          </div>
          <div style={{ marginTop: "auto", display: "flex", gap: 12 }}>
            <button className="btn btn-y lg" style={{ flex: 1 }} disabled={poor} onClick={() => onSit(amount)}>
              {poor ? "Pas assez de jetons" : "S'ASSEOIR"}
            </button>
            <BackButton onClick={onBack} size="md" />
          </div>
        </div>
        <div style={{ width: 340, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="dsp" style={{ fontSize: 24 }}>
            Règles de la table
          </div>
          <div className="pk-rl">
            ·{" "}
            <b>
              Blinds {view.blinds.small} / {view.blinds.big}
            </b>
            , mise libre (no limit).
            <br />· <b>Rake {view.rake.percent} %</b> du pot, plafonné à <b>{view.rake.cap}</b> jetons, uniquement si un flop est distribué.
            <br />· Les jetons perdus vont aux autres joueurs : le casino ne prend que le rake.
            <br />· 2 à 6 joueurs, uniquement de vrais joueurs du salon.
            <br />· Le meilleur jeu de 5 cartes gagne le pot ; tout-in = pot annexe pour les autres.
            <br />· 15 secondes pour jouer, sinon check ou coucher.
          </div>
        </div>
      </div>
    </div>
  );
}

/** Out of chips between two hands: buy back in or leave. */
export function Bust({ view, onRebuy, onLeave }: { view: PokerView; onRebuy: (amount: number) => void; onLeave: () => void }) {
  const wallet = view.balance ?? 0;
  const amount = Math.min(500, view.buyIn.max, wallet);
  const poor = wallet < view.buyIn.min;

  return (
    <div className="pk-ov" style={{ background: "rgba(14,7,38,.7)" }}>
      <div
        className="panel"
        style={{
          padding: "26px 34px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          alignItems: "center",
          animation: "slam .5s cubic-bezier(.3,1.5,.5,1) both",
        }}
      >
        <div className="dsp" style={{ fontSize: 36 }}>
          Plus de jetons à la table
        </div>
        <div className="pk-rl">Tu peux racheter dans les limites de la table ou repartir au salon.</div>
        <div style={{ display: "flex", gap: 12 }}>
          <button className="btn btn-y" disabled={poor} onClick={() => onRebuy(amount)}>
            Racheter {fmt(amount)}
          </button>
          <button className="btn btn-g" onClick={onLeave}>
            Quitter la table
          </button>
        </div>
      </div>
    </div>
  );
}

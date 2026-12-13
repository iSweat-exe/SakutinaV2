import type { GameId, HallMember } from "@sakutina/activity-protocol";
import { Avatar } from "@/shared/ui/avatar.tsx";
import { GameArt } from "./game-art.tsx";
import type { GameCard as Game } from "./games.ts";

type Props = Readonly<{
  game: Game;
  /** Members who voted for this game. */
  voters: readonly HallMember[];
  voted: boolean;
  /** A game is already launched: voting and solo play are closed. */
  launched: boolean;
  /** Nobody else is in the lounge: "vote" becomes "launch", and the games that need 2 players are closed. */
  alone: boolean;
  onVote: () => void;
  onSolo: (game: GameId) => void;
}>;

/** One game of the lounge: its art, who voted for it, and the vote / solo buttons. A game without an id is « Bientôt ». */
export function GameCard({ game, voters, voted, launched, alone, onVote, onSolo }: Props) {
  const playable = game.id !== null;
  const needsCrowd = alone && game.minPlayers > 1;

  return (
    <div
      className={`gcard ${playable ? `ok${voted ? " voted" : ""}` : "lock"}`}
      style={{ transform: `rotate(${game.rot}deg)`, marginTop: game.mt }}
    >
      {!playable && <div className="ribbon">BIENTÔT</div>}
      {playable && game.fresh && (
        <div className="ribbon" style={{ background: "var(--c)" }}>
          NOUVEAU
        </div>
      )}
      <div className="art" style={{ background: game.bg }}>
        <GameArt kind={game.art} />
        {playable && <div className="shine" />}
      </div>
      <div style={{ padding: "14px 18px 0", display: "flex", flexDirection: "column", gap: 2 }}>
        <div className="dsp" style={{ fontSize: 30, lineHeight: 1.05 }}>
          {game.title}
        </div>
        <div style={{ fontSize: 15, color: "var(--muted)" }}>{game.sub}</div>
      </div>
      <div style={{ marginTop: "auto", padding: "0 18px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="vrow" aria-label={`Votes pour ${game.title}`}>
          {playable && voters.map((member) => <Avatar key={member.memberId} id={member.memberId} name={member.name} size={34} font={15} />)}
          {(!playable || voters.length === 0) && (
            <span style={{ fontSize: 14, color: "var(--muted)" }}>{playable ? (game.hint ?? "") : "Arrive bientôt"}</span>
          )}
          {playable && game.minPlayers <= 1 && !alone && (
            <button
              className="btn btn-g sm"
              style={{ marginLeft: "auto", height: 34, fontSize: 15, padding: "0 12px" }}
              disabled={launched}
              onClick={() => onSolo(game.id!)}
              aria-label={`Jouer seul à ${game.title}`}
            >
              SEUL
            </button>
          )}
        </div>
        {playable ? (
          <button
            className={`btn ${voted ? "voted" : "btn-y"}`}
            style={{ width: "100%" }}
            disabled={launched || needsCrowd}
            onClick={onVote}
          >
            {needsCrowd ? `${game.minPlayers} JOUEURS MIN.` : voted ? "VOTÉ ✓" : alone ? "LANCER" : "VOTER"}
          </button>
        ) : (
          <button className="btn btn-g" style={{ width: "100%" }} disabled>
            Verrouillé
          </button>
        )}
      </div>
    </div>
  );
}

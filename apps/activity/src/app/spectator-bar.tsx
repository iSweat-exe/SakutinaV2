import type { HallMember } from "@sakutina/activity-protocol";

export function SpectatorBar({ watched, onJoin }: { watched: HallMember | undefined; onJoin: () => void }) {
  return (
    <div className="spectator-bar panel keep" role="status">
      <span className="dsp" style={{ fontSize: 18 }}>
        {watched ? `Tu regardes ${watched.name}` : "Tu regardes la partie"}
      </span>
      <button className="btn btn-y sm keep" onClick={onJoin}>
        REJOINDRE LA PARTIE
      </button>
    </div>
  );
}

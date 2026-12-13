import type { HallView } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt } from "@/shared/lib/format.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { CoinAmount } from "@/shared/ui/coin.tsx";
import { GAMES } from "./games.ts";

const greenTag = { background: "#3be07a", color: "var(--ink)" } as const;

function MemberStatus({
  member,
  hall,
  onWatch,
}: {
  member: HallView["members"][number];
  hall: HallView;
  onWatch: (memberId?: string) => void;
}) {
  if (member.playing && hall.phase === "open") {
    return member.memberId === hall.you ? (
      <span className="tag" style={greenTag}>
        en jeu
      </span>
    ) : (
      <button
        className="btn btn-v sm"
        style={{ height: 36, fontSize: 15, padding: "0 12px" }}
        onClick={() => onWatch(member.memberId)}
        aria-label={`Regarder ${member.name}`}
      >
        REGARDER
      </button>
    );
  }

  if (member.spectating) return <span style={{ fontSize: 13, color: "var(--muted)" }}>regarde</span>;

  if (member.vote) {
    return (
      <span className="tag" style={{ background: "var(--y)", color: "var(--ink)", animation: "popin .4s cubic-bezier(.3,1.7,.5,1)" }}>
        {GAMES.find((game) => game.id === member.vote)?.title}
      </span>
    );
  }

  return <span style={{ fontSize: 13, color: "var(--muted)" }}>hésite…</span>;
}

/** Everyone connected to the lounge, with what they voted or what they are doing. */
export function MemberList({ hall, onWatch }: { hall: HallView; onWatch: (memberId?: string) => void }) {
  return (
    <div
      className="panel"
      style={{
        position: "absolute",
        left: 28,
        top: 86,
        width: 292,
        height: 610,
        padding: "18px 16px",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px" }}>
        <div className="dsp" style={{ fontSize: 24 }}>
          Dans le salon
        </div>
        <span className="tag" style={greenTag}>
          {hall.members.length} connecté{hall.members.length > 1 ? "s" : ""}
        </span>
      </div>
      <div className="plist" style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minHeight: 0, overflow: "hidden" }}>
        {hall.members.map((member) => (
          <div key={member.memberId} className={`prow${member.memberId === hall.you ? " me" : ""}`}>
            <PlayerAvatar id={member.memberId} name={member.name} size={44} font={20} />
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <b
                className="dsp"
                style={{ fontSize: 18, lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                <PlayerName id={member.memberId} name={member.name} />
                {member.memberId === hall.you ? " (toi)" : ""}
              </b>
              <CoinAmount gap={4} style={{ fontSize: 13, color: "var(--muted)" }}>
                {member.wallet === null ? "—" : fmt(member.wallet)}
              </CoinAmount>
            </div>
            <MemberStatus member={member} hall={hall} onWatch={onWatch} />
          </div>
        ))}
      </div>
    </div>
  );
}

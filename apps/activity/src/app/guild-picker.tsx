import { useState } from "react";

import type { GuildPick, Session } from "@/shared/net/discord.ts";
import { outline } from "@/shared/ui/outline.ts";
import { Stage } from "./stage.tsx";

type Props = Readonly<{ pick: GuildPick; onLinked: (session: Session) => void }>;

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .map((word) => [...word][0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Shown when the Activity opens outside a server (DM, group call): the game needs a server for its coins and its level. */
export function GuildPicker({ pick, onLinked }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = (guildId: string) => {
    setBusy(guildId);
    setError(null);
    pick.link(guildId).then(onLinked, (reason: unknown) => {
      setBusy(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    });
  };

  return (
    <Stage>
      <div className="g">
        <div className="cone a" />
        <div className="cone b" />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 52,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div className="dsp" style={{ fontSize: 46, lineHeight: 1, ...outline(9), textShadow: "0 6px 0 var(--ink)" }}>
            Sur quel serveur jouer ?
          </div>
          <div style={{ fontSize: 18, color: "var(--muted)", textAlign: "center", maxWidth: 760 }}>
            Tes pièces, ton niveau et tes cosmétiques sont ceux du serveur choisi. Seuls les serveurs où Sakutina est présente sont listés.
          </div>
        </div>
        {error && (
          <p
            role="alert"
            className="dsp"
            style={{ position: "absolute", left: 0, right: 0, top: 168, textAlign: "center", color: "#ff7b9c" }}
          >
            {error}
          </p>
        )}
        {pick.guilds.length === 0 ? (
          <div
            className="panel"
            style={{ position: "absolute", left: 340, right: 340, top: 240, padding: 28, textAlign: "center", fontSize: 20 }}
          >
            Aucun de tes serveurs n'a Sakutina. Invite-la sur un serveur pour pouvoir jouer.
          </div>
        ) : (
          <div
            style={{
              position: "absolute",
              left: 240,
              right: 240,
              top: 210,
              bottom: 40,
              overflowY: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(2,minmax(0,1fr))",
              gap: 16,
              alignContent: "start",
              padding: "6px 10px 12px",
            }}
          >
            {pick.guilds.map((guild) => (
              <button
                key={guild.id}
                className="panel"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "14px 18px",
                  cursor: "pointer",
                  textAlign: "left",
                  color: "inherit",
                }}
                disabled={busy !== null}
                onClick={() => choose(guild.id)}
              >
                <span
                  className="dsp"
                  style={{
                    width: 52,
                    height: 52,
                    flex: "none",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    background: "var(--v)",
                    border: "3px solid var(--ink)",
                    fontSize: 22,
                  }}
                >
                  {initials(guild.name)}
                </span>
                <b
                  className="dsp"
                  style={{ fontSize: 22, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {busy === guild.id ? "Connexion…" : guild.name}
                </b>
              </button>
            ))}
          </div>
        )}
      </div>
    </Stage>
  );
}

import { useMemo } from "react";

import type { OverviewView } from "@sakutina/activity-protocol";
import { useTick } from "@/shared/hooks/use-tick.ts";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure, useCurrency } from "../shared/adventure-context.tsx";
import { useAction } from "../shared/use-action.ts";
import { formatWait } from "../shared/times.ts";
import { Cost, Meter, ScreenFrame } from "../shared/ui.tsx";

type Salary = "daily" | "work";

const COPY: Readonly<Record<Salary, { title: string; hint: string; button: string }>> = {
  daily: {
    title: "Récompense quotidienne",
    hint: "Une fois par jour : la série de jours consécutifs la fait grossir.",
    button: "Récupérer",
  },
  work: { title: "Travail", hint: "Une fois par heure : un salaire payé par la réserve du serveur.", button: "Travailler" },
};

function SalaryCard({ kind, overview, offset }: { kind: Salary; overview: OverviewView; offset: number }) {
  const { client, notify, refreshOverview } = useAdventure();
  const currency = useCurrency();
  const { busy, run } = useAction();
  const readyAt = overview[kind].readyAt;
  const wait = readyAt - (Date.now() + offset);
  const ready = wait <= 0;
  const copy = COPY[kind];

  async function claim() {
    const reply = await run(() => client.call(kind));

    if (!reply) return;

    notify(reply.data.replayed ? "Déjà récupéré." : `+${fmt(reply.data.amount)} ${currency}`);
    refreshOverview();
  }

  return (
    <article className="av-card av-salary">
      <h3 className="dsp">{copy.title}</h3>
      <p className="av-hint">{copy.hint}</p>
      {kind === "daily" && (
        <p className="av-streak">
          Série : {overview.daily.streak} jour{overview.daily.streak > 1 ? "s" : ""}
        </p>
      )}
      <button className="btn btn-y" disabled={!ready || busy} onClick={() => void claim()}>
        {ready ? copy.button : `Dans ${formatWait(wait)}`}
      </button>
    </article>
  );
}

/** Landing screen: the two salaries and where the player stands in each profession. */
export function HubScreen() {
  const { overview, go } = useAdventure();

  useTick(1_000, overview !== null);
  // The server's clock is the one the cooldowns are on: measure how far the browser's is from it once per answer.
  const offset = useMemo(() => (overview ? overview.now - Date.now() : 0), [overview]);

  return (
    <ScreenFrame title="Ton compte" hint="Tout ce que tu fais avec les commandes, en images : mêmes règles, mêmes délais.">
      {!overview ? (
        <p className="av-note">Chargement…</p>
      ) : (
        <>
          <div className="av-grid2">
            <SalaryCard kind="daily" overview={overview} offset={offset} />
            <SalaryCard kind="work" overview={overview} offset={offset} />
          </div>
          <h3 className="dsp av-sub">Tes métiers</h3>
          <div className="av-grid2">
            {overview.professions.map((profession) => (
              <button key={profession.id} className="av-card av-pro" onClick={() => go("jobs")}>
                <span className="dsp av-pro-name">{profession.name}</span>
                {profession.unlocked ? (
                  <>
                    <span className="av-hint">Niveau {profession.level}</span>
                    <Meter
                      value={profession.xp - profession.levelXp}
                      max={profession.nextLevelXp === null ? 1 : profession.nextLevelXp - profession.levelXp}
                      label="Expérience"
                    />
                  </>
                ) : (
                  <span className="av-hint">
                    À débloquer : <Cost amount={profession.unlockPrice} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </ScreenFrame>
  );
}

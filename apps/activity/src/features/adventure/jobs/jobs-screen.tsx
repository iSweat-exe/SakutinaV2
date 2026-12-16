import { useCallback, useState } from "react";

import type { JobsView, ProfessionSummary } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { useAction } from "../shared/use-action.ts";
import { useRemote, type Remote } from "../shared/use-remote.ts";
import { Cost, Loaded, Meter, RarityTag, ScreenFrame } from "../shared/ui.tsx";
import { JOB_GAMES } from "./job-games.ts";

function ProfessionCard({ profession, onPlay, onUnlocked }: { profession: ProfessionSummary; onPlay: () => void; onUnlocked: () => void }) {
  const { client, notify, refreshOverview } = useAdventure();
  const { busy, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const playable = profession.id in JOB_GAMES;

  async function unlock() {
    const reply = await run(() => client.call("job_unlock", { professionId: profession.id }));

    setConfirming(false);

    if (!reply) return;

    notify(`${profession.name} débloqué !`);
    refreshOverview();
    onUnlocked();
  }

  return (
    <article className="av-card av-job">
      <h3 className="dsp">{profession.name}</h3>
      <p className="av-hint">{profession.tagline}</p>
      {profession.unlocked ? (
        <>
          <p className="av-hint">Niveau {profession.level}</p>
          <Meter
            value={profession.xp - profession.levelXp}
            max={profession.nextLevelXp === null ? 1 : profession.nextLevelXp - profession.levelXp}
            label="Expérience"
          />
          <button className="btn btn-y sm" disabled={!playable} onClick={onPlay}>
            Jouer
          </button>
        </>
      ) : confirming ? (
        <div className="av-row">
          <button className="btn btn-y sm" disabled={busy} onClick={() => void unlock()}>
            Confirmer : <Cost amount={profession.unlockPrice} />
          </button>
          <button className="btn btn-g sm" onClick={() => setConfirming(false)}>
            Annuler
          </button>
        </div>
      ) : (
        <button className="btn btn-c sm" onClick={() => setConfirming(true)}>
          Débloquer · <Cost amount={profession.unlockPrice} />
        </button>
      )}
    </article>
  );
}

function Resources({ jobs, remote }: { jobs: JobsView; remote: Remote<JobsView> }) {
  const { client, notify } = useAdventure();
  const { busy, run } = useAction();
  const products = jobs.stock.filter((stack) => stack.kind === "product");
  const inputs = jobs.stock.filter((stack) => stack.kind === "input");

  async function sellAll() {
    const reply = await run(() => client.call("job_sell_all"));

    if (!reply) return;

    notify(reply.data.total > 0 ? `Tout vendu : +${fmt(reply.data.total)}` : "Rien à vendre.");
    remote.reload();
  }

  async function sell(itemId: string) {
    const reply = await run(() => client.call("job_sell", { itemId, quantity: "all" }));

    if (!reply) return;

    notify(`${reply.data.name} ×${fmt(reply.data.quantity)} vendu : +${fmt(reply.data.total)}`);
    remote.reload();
  }

  return (
    <>
      <div className="av-row av-sub-row">
        <h3 className="dsp av-sub">Ressources</h3>
        <button className="btn btn-y sm" disabled={busy || products.length === 0} onClick={() => void sellAll()}>
          Tout vendre{products.length > 0 ? ` · ${fmt(jobs.stockValue)}` : ""}
        </button>
      </div>
      {jobs.stock.length === 0 ? (
        <p className="av-note">Rien en stock : débloque un métier et joue.</p>
      ) : (
        <ul className="av-list">
          {[...products, ...inputs].map((stack) => (
            <li key={stack.id} className="av-card av-row-card">
              <span>
                <strong className="dsp">{stack.name}</strong> <span className="av-hint">×{fmt(stack.quantity)}</span>{" "}
                <RarityTag rarity={stack.rarity} label={stack.rarityName} />
              </span>
              {stack.kind === "product" ? (
                <span className="av-row">
                  <Cost amount={stack.value} />
                  <button className="btn btn-g sm" disabled={busy} onClick={() => void sell(stack.id)}>
                    Vendre
                  </button>
                </span>
              ) : (
                <span className="av-hint">intrant</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3 className="dsp av-sub">Marché du serveur</h3>
      <p className="av-hint">
        Le prix baisse quand tout le monde vend la même chose, et remonte avec le temps (entre 50 % et 150 % du prix de base).
      </p>
      <ul className="av-grid2 av-plain">
        {jobs.prices.map((price) => (
          <li key={price.itemId} className="av-card av-price">
            <span className="av-row">
              <strong className="dsp">{price.name}</strong>
              <Cost amount={price.price} />
            </span>
            <Meter value={price.percent - 50} max={100} label={`${price.percent} % du prix de base`} />
            <span className="av-hint">
              {price.percent} % de {fmt(price.basePrice)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Professions: choose (unlock), play (one screen per profession in `job-games.ts`), sell what was gathered, watch the market. */
export function JobsScreen() {
  const { client } = useAdventure();
  const [playing, setPlaying] = useState<string | null>(null);
  const remote = useRemote(useCallback(() => client.call("jobs"), [client]));
  const Game = playing ? JOB_GAMES[playing] : undefined;

  if (Game) {
    return (
      <Game
        onBack={() => {
          setPlaying(null);
          remote.reload();
        }}
      />
    );
  }

  return (
    <ScreenFrame title="Métiers" hint="Débloque un métier, joue pour récolter, puis revends au marché plus cher que ça ne t'a coûté.">
      <Loaded remote={remote}>
        {(jobs) => (
          <>
            <div className="av-grid2">
              {jobs.professions.map((profession) => (
                <ProfessionCard
                  key={profession.id}
                  profession={profession}
                  onPlay={() => setPlaying(profession.id)}
                  onUnlocked={remote.reload}
                />
              ))}
            </div>
            <Resources jobs={jobs} remote={remote} />
          </>
        )}
      </Loaded>
    </ScreenFrame>
  );
}

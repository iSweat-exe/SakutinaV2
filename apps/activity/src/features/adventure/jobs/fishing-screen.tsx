import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { FishCatch, FishingView, JobMoveResult } from "@sakutina/activity-protocol";
import { useTick } from "@/shared/hooks/use-tick.ts";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { formatWait } from "../shared/times.ts";
import { useAction } from "../shared/use-action.ts";
import { useRemote } from "../shared/use-remote.ts";
import { Cost, Loaded, QuantityPicker, RarityTag, ScreenFrame } from "../shared/ui.tsx";

/** While a line is in the water the view is read again this often: the bite is the server's, the screen only learns of it. */
const POLL_MS = 450;

type Outcome = Readonly<{ text: string; tone: "good" | "bad"; fish: FishCatch | null; levelUp: number | null }>;

const REEL_FAILURES: Readonly<Record<string, string>> = {
  early: "Trop tôt : le poisson s'est méfié et l'appât est perdu.",
  too_fast: "Trop rapide pour être honnête : le poisson n'a pas mordu.",
  late: "Trop tard : le poisson s'est échappé.",
  none: "Aucune ligne à remonter.",
};

function outcomeOf(result: JobMoveResult): Outcome | null {
  if (result.professionId !== "fishing" || result.move !== "reel") return null;

  if (result.outcome === "caught" && result.fish) {
    return { text: `Tu as pêché : ${result.fish.name} !`, tone: "good", fish: result.fish, levelUp: result.levelUp };
  }

  return { text: REEL_FAILURES[result.outcome] ?? REEL_FAILURES.none!, tone: "bad", fish: null, levelUp: null };
}

function Water({ phase, remainingMs, windowMs }: { phase: FishingView["phase"]; remainingMs: number; windowMs: number }) {
  return (
    <div className={`av-water ${phase}`} aria-live="polite">
      <div className="av-bobber" />
      {phase === "waiting" && <p className="dsp">Un poisson peut mordre à tout moment…</p>}
      {phase === "biting" && (
        <>
          <p className="dsp av-bite">Ça mord !</p>
          <div
            className="av-meter av-window"
            role="progressbar"
            aria-label="Temps pour remonter"
            aria-valuemin={0}
            aria-valuemax={windowMs}
            aria-valuenow={remainingMs}
          >
            <i style={{ width: `${Math.min(100, (remainingMs / windowMs) * 100)}%` }} />
          </div>
        </>
      )}
      {phase === "idle" && <p className="dsp">La ligne est au sec.</p>}
      {phase === "elsewhere" && <p className="dsp">Une pêche est en cours sur Discord : termine-la là-bas.</p>}
    </div>
  );
}

/**
 * Fishing: cast, wait, and when the server says it bites, click before the window closes. A click before the bite loses the
 * bait, so the button only exists once something bites.
 */
export function FishingScreen({ onBack }: { onBack: () => void }) {
  const { client, notify, refreshOverview } = useAdventure();
  const { busy, run } = useAction();
  const remote = useRemote(useCallback(() => client.call("job_view", { professionId: "fishing" }), [client]));
  const view: FishingView | null = remote.data?.professionId === "fishing" ? remote.data : null;
  const receivedAt = useMemo(() => Date.now(), [view]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [baitQuantity, setBaitQuantity] = useState(5);
  const phase = view?.phase ?? "idle";
  const lastPhase = useRef(phase);
  const set = remote.set;

  useTick(100, phase === "biting" || (view?.cooldownMs ?? 0) > 0);

  useEffect(() => {
    if (phase !== "waiting" && phase !== "biting") return;

    const timer = setInterval(() => {
      void client.call("job_view", { professionId: "fishing" }).then((reply) => {
        if (reply.ok && reply.data.professionId === "fishing") set(reply.data);
      });
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [phase, client, set]);

  // The line went from biting to dry without a click of ours: the window closed and the fish got away.
  useEffect(() => {
    if (lastPhase.current === "biting" && phase === "idle") {
      setOutcome((current) => current ?? { text: "Trop tard : le poisson s'est échappé.", tone: "bad", fish: null, levelUp: null });
    }

    lastPhase.current = phase;
  }, [phase]);

  async function cast() {
    setOutcome(null);

    const reply = await run(() => client.call("job_move", { action: { professionId: "fishing", move: "cast" } }));

    if (reply && reply.data.view.professionId === "fishing") set(reply.data.view);
  }

  async function reel() {
    const reply = await run(() => client.call("job_move", { action: { professionId: "fishing", move: "reel" } }));

    if (!reply) return;

    const next = outcomeOf(reply.data.result);

    if (next) {
      setOutcome(next);
      notify(next.text, next.tone);
    }

    if (reply.data.view.professionId === "fishing") set(reply.data.view);

    refreshOverview();
  }

  async function buyBait() {
    if (!view) return;

    const reply = await run(() => client.call("job_buy", { itemId: "bait", quantity: baitQuantity }));

    if (!reply) return;

    notify(`Appât ×${reply.data.quantity} acheté.`);
    remote.reload();
  }

  const elapsed = Date.now() - receivedAt;
  const remaining = Math.max((view?.remainingMs ?? 0) - elapsed, 0);
  const cooldown = Math.max((view?.cooldownMs ?? 0) - elapsed, 0);
  const canCast = view !== null && view.phase === "idle" && view.bait > 0 && cooldown === 0;

  return (
    <ScreenFrame
      title="Pêche"
      hint="Lance la ligne, attends la touche : quand ça mord, remonte vite !"
      actions={
        <button className="btn btn-g sm" onClick={onBack}>
          Métiers
        </button>
      }
    >
      <Loaded remote={remote}>
        {() =>
          view && (
            <>
              <Water phase={view.phase} remainingMs={remaining} windowMs={view.windowMs} />
              {view.phase === "biting" ? (
                <button className="btn btn-p lg av-reel" disabled={busy} onClick={() => void reel()}>
                  Remonter !
                </button>
              ) : (
                <button className="btn btn-c lg av-reel" disabled={busy || !canCast} onClick={() => void cast()}>
                  {view.phase !== "idle"
                    ? "À l'eau…"
                    : view.bait === 0
                      ? "Plus d'appât"
                      : cooldown > 0
                        ? `Dans ${formatWait(cooldown)}`
                        : "Lancer la ligne"}
                </button>
              )}
              {outcome && (
                <p className={`av-outcome ${outcome.tone}`} role="status">
                  {outcome.text}
                  {outcome.fish && (
                    <>
                      {" "}
                      <RarityTag rarity={outcome.fish.rarity} label={outcome.fish.rarityName} /> · vaut{" "}
                      <Cost amount={outcome.fish.sellPrice} /> · +{outcome.fish.xp} XP
                    </>
                  )}
                  {outcome.levelUp ? ` Niveau ${outcome.levelUp} !` : ""}
                </p>
              )}
              <div className="av-row av-sub-row">
                <p className="av-hint">
                  Niveau {view.level} · appâts : {fmt(view.bait)} · <Cost amount={view.baitPrice} /> l&apos;unité
                </p>
                <div className="av-row">
                  <QuantityPicker value={baitQuantity} options={[1, 5, 10]} onChange={setBaitQuantity} />
                  <button className="btn btn-y sm" disabled={busy} onClick={() => void buyBait()}>
                    Acheter des appâts
                  </button>
                </div>
              </div>
              <h3 className="dsp av-sub">Poissons</h3>
              <ul className="av-grid2 av-plain">
                {view.fish.map((fish) => (
                  <li key={fish.id} className={`av-card av-price${view.level < fish.minLevel ? " locked" : ""}`}>
                    <span className="av-row">
                      <strong className="dsp">{fish.name}</strong>
                      <Cost amount={fish.sellPrice} />
                    </span>
                    <span className="av-hint">
                      <RarityTag rarity={fish.rarity} label={fish.rarityName} />
                      {view.level < fish.minLevel ? ` · niveau ${fish.minLevel} requis` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </Loaded>
    </ScreenFrame>
  );
}

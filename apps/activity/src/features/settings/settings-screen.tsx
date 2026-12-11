import { useRef, useState } from "react";

import { BURST_CONFETTI } from "@/shared/lib/confetti.ts";
import { useTimeouts } from "@/shared/hooks/use-timeouts.ts";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { effectiveVolume, type SettingValues, type Settings as SettingsApi } from "./settings.ts";

type Level = Readonly<{ key: "master" | "music" | "fx"; mute: "mutedMaster" | "mutedMusic" | "mutedFx"; label: string }>;

const LEVELS: readonly Level[] = [
  { key: "master", mute: "mutedMaster", label: "Volume général" },
  { key: "music", mute: "mutedMusic", label: "Musique" },
  { key: "fx", mute: "mutedFx", label: "Effets" },
];

type Toggle = Readonly<{ key: "shake" | "confetti" | "reduceMotion"; label: string; sub: string }>;

const TOGGLES: readonly Toggle[] = [
  { key: "shake", label: "Secousses d'écran", sub: "Quand un gros gain tombe" },
  { key: "confetti", label: "Confettis", sub: "Pluie de couleurs sur les victoires" },
  { key: "reduceMotion", label: "Animations réduites", sub: "Moins de mouvement partout" },
];

const HEIGHTS = [0.5, 0.8, 0.6, 1, 0.7, 0.9, 0.55, 0.95, 0.65, 0.85, 0.6, 0.75];
const MAX_BAR = 208;
const TEST_MS = 1_800;

export function SettingsScreen({ settings, onBack }: { settings: SettingsApi; onBack: () => void }) {
  const { values, update, reset } = settings;
  const [pop, setPop] = useState<{ key: string; parity: number }>({ key: "", parity: 0 });
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [shake, setShake] = useState(0);
  const [confetti, setConfetti] = useState(false);
  const { later } = useTimeouts();
  const savedTimer = useRef(0);

  const touch = (key: string) => {
    setPop((current) => ({ key, parity: 1 - current.parity }));
    setSaved(true);
    // Only the latest change decides when « Enregistré » goes away.
    const mine = ++savedTimer.current;
    later(() => {
      if (savedTimer.current === mine) setSaved(false);
    }, 1_400);
  };

  const change = (patch: Partial<SettingValues>, key = "") => {
    update(patch);
    touch(key);
  };

  const test = () => {
    if (testing) return;

    setTesting(true);

    if (values.shake && !values.reduceMotion && effective > 0) setShake((n) => (n % 2) + 1);

    setConfetti(values.confetti && !values.reduceMotion);
    later(() => {
      setTesting(false);
      setConfetti(false);
    }, TEST_MS);
  };

  // The preview follows the volume the effects will really have.
  const effective = effectiveVolume(values, "fx");

  return (
    <>
      <div style={{ position: "absolute", left: 28, right: 28, top: 18, display: "flex", alignItems: "center", gap: 18, zIndex: 10 }}>
        <BackButton onClick={onBack} keep={false} />
        <div className="logo" style={{ fontSize: 38 }}>
          RÉGLAGES
        </div>
      </div>
      {saved && (
        <div className="st-saved" aria-live="polite">
          <span>Enregistré</span>
        </div>
      )}

      <div
        className="panel"
        style={{
          position: "absolute",
          left: 28,
          top: 86,
          width: 760,
          height: 610,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div className="st-sec">Son</div>
        {LEVELS.map((level) => {
          const muted = values[level.mute];
          const current = values[level.key];

          return (
            <div key={level.key} className="st-row">
              <div className="st-lab">{level.label}</div>
              <div className="st-bar" role="group" aria-label={level.label}>
                {Array.from({ length: 10 }, (_, index) => {
                  const step = index + 1;
                  const on = step <= current;

                  return (
                    <button
                      key={step}
                      className={`st-sg${on ? (muted ? " mute" : " on") : ""}${pop.key === level.key || pop.key === "all" ? ` pop${pop.parity}` : ""}`}
                      onClick={() => change({ [level.key]: step, [level.mute]: false }, level.key)}
                      aria-label={`${level.label} ${step * 10} pour cent`}
                    />
                  );
                })}
              </div>
              <div className={`st-val${muted ? " m" : ""}`}>{muted ? "Muet" : `${current * 10}%`}</div>
              <button
                className={`btn btn-g sm st-mb${muted ? " on" : ""}`}
                onClick={() => change({ [level.mute]: !muted })}
                aria-pressed={muted}
              >
                Muet
              </button>
            </div>
          );
        })}
        <div className="st-divl" />
        <div className="st-sec">Langue</div>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <button className="btn btn-g st-lang sel" aria-pressed="true">
            Français
          </button>
          <button className="btn btn-g st-lang" disabled>
            English
            <span className="st-sub" style={{ marginLeft: 6 }}>
              bientôt
            </span>
          </button>
        </div>
        <div className="st-divl" />
        <div className="st-sec">Affichage</div>
        {TOGGLES.map((toggle) => (
          <div key={toggle.key} className="st-row" style={{ height: 46 }}>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
              <div className="st-lab" style={{ width: "auto" }}>
                {toggle.label}
              </div>
              <div className="st-sub">{toggle.sub}</div>
            </div>
            <button
              className={`st-tgl${values[toggle.key] ? " on" : ""}`}
              onClick={() => change({ [toggle.key]: !values[toggle.key] })}
              role="switch"
              aria-checked={values[toggle.key]}
              aria-label={toggle.label}
            >
              <i />
            </button>
          </div>
        ))}
      </div>

      <div
        className="panel"
        style={{
          position: "absolute",
          left: 812,
          top: 86,
          width: 440,
          height: 610,
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div className="st-sec">Aperçu</div>
        <div className={`st-stage${shake ? ` st-tst${shake === 1 ? 0 : 1}` : ""}`}>
          <div className="st-hint st-sub">{effective === 0 ? "Tout est coupé" : testing ? "Ça sonne !" : "Appuie sur Tester"}</div>
          {HEIGHTS.map((height, index) => (
            <i
              key={index}
              className={`st-eqb ${testing && effective > 0 ? `on k${index % 4}` : "off"}`}
              style={{ height: Math.max(14, Math.round(MAX_BAR * height * Math.max(effective, 0.08))) }}
            />
          ))}
          {confetti && <Confetti pieces={BURST_CONFETTI} variant="st-pc" zIndex={0} />}
        </div>
        <button className="btn btn-y lg" style={{ width: "100%" }} onClick={test} disabled={testing}>
          {testing ? "ÇA JOUE…" : "TESTER"}
        </button>
        <div className="st-sub" style={{ lineHeight: 1.5 }}>
          La musique de fond joue déjà et suit ces volumes ; les effets sonores arrivent bientôt. L'aperçu montre ce que les effets
          donneront.
        </div>
        <div className="st-divl" style={{ marginTop: "auto" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div className="st-sub" style={{ maxWidth: 230, lineHeight: 1.4 }}>
            Tes réglages restent dans ce navigateur : personne d'autre ne les voit.
          </div>
          <button
            className="btn btn-g sm"
            onClick={() => {
              reset();
              touch("all");
            }}
          >
            Réinitialiser
          </button>
        </div>
      </div>
    </>
  );
}

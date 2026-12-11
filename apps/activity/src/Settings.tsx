import type { SettingValues } from "./settings.ts";
import { SETTINGS } from "./settings.ts";
import { Back } from "./ui.tsx";

export function Settings({ values, set, onBack }: { values: SettingValues; set: <K extends keyof SettingValues>(id: K, value: SettingValues[K]) => void; onBack: () => void }) {
  return (
    <>
      <div style={{ position: "absolute", left: 28, right: 28, top: 18, display: "flex", alignItems: "center", gap: 14, zIndex: 10 }}>
        <button className="btn btn-g sm" onClick={onBack}>
          <Back />
          Salon
        </button>
        <div className="logo" style={{ fontSize: 34 }}>RÉGLAGES</div>
      </div>

      <div className="panel" style={{ position: "absolute", left: 28, top: 86, width: 640, padding: "22px 26px", zIndex: 10, display: "flex", flexDirection: "column", gap: 26 }}>
        {SETTINGS.map((setting) => (
          <div key={setting.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <label className="dsp" style={{ fontSize: 24 }} htmlFor={`set-${setting.id}`}>{setting.label}</label>
              {setting.kind === "range" && <span className="dsp" style={{ fontSize: 22 }}>{values.volume}{setting.unit}</span>}
            </div>
            {setting.kind === "range" && (
              <input
                id={`set-${setting.id}`}
                type="range"
                min={setting.min}
                max={setting.max}
                step={setting.step}
                value={values.volume}
                onChange={(event) => set("volume", Number(event.currentTarget.value))}
                style={{ width: "100%", accentColor: "#ffcf3f" }}
              />
            )}
            {setting.kind === "choice" && (
              <div role="radiogroup" aria-label={setting.label} id={`set-${setting.id}`} style={{ display: "flex", gap: 12 }}>
                {setting.options.map((option) => (
                  <button key={option.value} className={`tab${values.language === option.value ? " on" : ""}`} role="radio" aria-checked={values.language === option.value} disabled={option.soon} onClick={() => set("language", option.value)}>
                    {option.label}{option.soon ? " · bientôt" : ""}
                  </button>
                ))}
              </div>
            )}
            <span style={{ fontSize: 15, color: "var(--muted)" }}>{setting.hint}</span>
          </div>
        ))}
        <span style={{ fontSize: 14, color: "var(--muted)" }}>Tes réglages restent dans ce navigateur : personne d'autre ne les voit.</span>
      </div>
    </>
  );
}

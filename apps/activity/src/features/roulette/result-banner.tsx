import { signed } from "@/shared/lib/format.ts";
import { outline } from "@/shared/ui/outline.ts";
import { COLOR_NAMES, type Tone } from "./rules.ts";

/** The number that came out and what the player made on it. `net` is `null` when they did not bet. */
export function ResultBanner({ result, tone, net, round }: { result: number; tone: Tone; net: number | null; round: number }) {
  const text = net === null ? "Pas de mise" : net === 0 ? "Mise rendue" : signed(net);
  const color = (net ?? 0) > 0 ? "#ffcf3f" : (net ?? 0) < 0 ? "#ff9cc0" : "#3fd8ff";

  return (
    <div className="resw" key={`res-${round}`}>
      <div className="resb">
        <div className={`rnum ${tone}`}>{result}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <b className="dsp" style={{ fontSize: 34, lineHeight: 1 }}>
            {result} · {COLOR_NAMES[tone]}
          </b>
          <b className="dsp" style={{ fontSize: 44, lineHeight: 1, color, ...outline(7) }}>
            {text}
          </b>
        </div>
      </div>
    </div>
  );
}

export function FullNumberBanner({ round }: { round: number }) {
  return (
    <div className="resw" style={{ zIndex: 59 }} key={`plein-${round}`}>
      <div className="rays" />
      <div className="bjtxt dsp">PLEIN !</div>
      <div className="bjsub dsp">35 pour 1</div>
    </div>
  );
}

import { outline } from "@/shared/ui/outline.ts";
import { toneOf } from "./rules.ts";

export function SpinStatus({ text, progress, urgent }: { text: string; progress: number; urgent: boolean }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 24,
        top: 500,
        width: 400,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div className="dsp" style={{ fontSize: 26, lineHeight: 1, ...outline(6) }} role="status">
        {text}
      </div>
      <div className="tb2">
        <i style={{ width: `${progress}%`, background: urgent ? "#ff4f8b" : "#ffcf3f" }} />
      </div>
    </div>
  );
}

export function History({ numbers, round }: { numbers: readonly number[]; round: number }) {
  return (
    <div style={{ position: "absolute", left: 24, top: 582, width: 400 }}>
      <div className="tag" style={{ marginBottom: 10 }}>
        Derniers tirages
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 50 }}>
        {numbers.map((n, index) => (
          <div key={`${round}-${index}`} className={`hc2 ${toneOf(n)}${index === 0 ? " n" : ""}`}>
            {n}
          </div>
        ))}
      </div>
    </div>
  );
}

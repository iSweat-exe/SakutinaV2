import { text } from "@/shared/net/messages.ts";
import { Stage } from "./stage.tsx";

export function Loading() {
  return (
    <Stage>
      <div className="g">
        <p className="dsp" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 32 }}>
          {text.connecting}
        </p>
      </div>
    </Stage>
  );
}

"use client";

import { createContext, useContext } from "react";
import type { Names, TriggerDraft } from "@/lib/automation/graph";

/** What the nodes and links of the canvas read and do, without it passing through React Flow's `data`. */
export type FlowContextValue = Readonly<{
  trigger: TriggerDraft;
  names: Names;
  problems: ReadonlyMap<string, readonly string[]>;
  removeNode: (id: string) => void;
  removeLink: (edgeId: string) => void;
}>;

const FlowContext = createContext<FlowContextValue | null>(null);

export const FlowProvider = FlowContext.Provider;

export function useFlow(): FlowContextValue {
  const value = useContext(FlowContext);

  if (!value) throw new Error("useFlow must be used inside the automation canvas");

  return value;
}

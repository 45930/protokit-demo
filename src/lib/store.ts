"use client";
import { create } from "zustand";
import type { SerializedState } from "@/lib/serialize";

export type CompileStatus = "idle" | "compiling" | "ready" | "error";
export type ProveStatus = "idle" | "proving" | "error";

export interface LogEntry { kind: string; ms: number; at: string; summary: string }

// The head proof itself lives in the operator worker. Main thread only mirrors
// the SerializedState (used for rendering) and a `hasProof` flag (used to gate
// UI actions). Cert export pulls the JsonProof from the worker on demand.
export interface OperatorState {
  compileStatus: CompileStatus;
  compileError?: string;
  compileMs?: number;
  proveStatus: ProveStatus;
  proveError?: string;
  proveMs?: number;
  hasProof: boolean;
  state?: SerializedState;
  log: LogEntry[];

  setCompile: (s: CompileStatus, err?: string, ms?: number) => void;
  setProve: (s: ProveStatus, err?: string, ms?: number) => void;
  setHead: (s: SerializedState) => void;
  pushLog: (kind: string, ms: number, summary: string) => void;
  reset: () => void;
}

export const useOperator = create<OperatorState>((set) => ({
  compileStatus: "idle",
  proveStatus: "idle",
  hasProof: false,
  log: [],
  setCompile: (s, err, ms) => set({ compileStatus: s, compileError: err, compileMs: ms }),
  setProve:   (s, err, ms) => set({ proveStatus: s, proveError: err, proveMs: ms }),
  setHead:    (st)         => set({ hasProof: true, state: st }),
  pushLog:    (kind, ms, summary) =>
    set((d) => ({ log: [{ kind, ms, at: new Date().toISOString(), summary }, ...d.log] })),
  reset: () => set({ hasProof: false, state: undefined, log: [] }),
}));

export function deploymentSummaries(s: SerializedState | undefined) {
  if (!s) return [];
  const n = Number(s.deploymentCount);
  return s.deployments.slice(0, n).map((d, idx) => ({ idx, d }));
}

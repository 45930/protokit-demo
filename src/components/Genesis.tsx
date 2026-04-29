"use client";
import { GENESIS_LABEL, GENESIS_SENTINEL } from "@/chain/constants";



export function GenesisBanner() {
  return (
    <div className="border border-neutral-800 rounded-md p-3 mb-4 bg-neutral-900/50">
      <div className="text-xs text-neutral-400 mb-1">canonical genesis</div>
      <div className="mono text-xs break-all text-neutral-200">
        <span className="text-neutral-500">label:</span> {GENESIS_LABEL}
      </div>
      <div className="mono text-xs break-all text-neutral-200">
        <span className="text-neutral-500">sentinel:</span> {GENESIS_SENTINEL.toString()}
      </div>
      <div className="text-[11px] text-neutral-500 mt-1">
        Every proof commits to this. Verifier rejects any proof whose <span className="mono">publicOutput.genesis</span> ≠ this value.
      </div>
    </div>
  );
}

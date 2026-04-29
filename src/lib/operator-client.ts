"use client";

/**
 * Main-thread proxy for the operator worker. A single worker is spawned the
 * first time `getOperatorClient()` is called; subsequent calls reuse it. The
 * worker holds the head proof; this module is just the postMessage glue.
 */
import * as Comlink from "comlink";
import type { OperatorWorkerApi } from "./operator.worker";

let workerInstance: Worker | null = null;
let proxy: Comlink.Remote<OperatorWorkerApi> | null = null;

export function getOperatorClient(): Comlink.Remote<OperatorWorkerApi> {
  if (typeof window === "undefined") {
    throw new Error("operator client is browser-only");
  }
  if (!proxy) {
    workerInstance = new Worker(new URL("./operator.worker.ts", import.meta.url), { type: "module" });
    proxy = Comlink.wrap<OperatorWorkerApi>(workerInstance);
  }
  return proxy;
}

// Drop the worker — useful for tests that want a clean compile state.
export function terminateOperatorClient(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
    proxy = null;
  }
}

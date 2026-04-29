"use client";

export const dynamic = "force-dynamic";

import { useEffect, useMemo, useRef, useState } from "react";
import { GenesisBanner } from "@/components/Genesis";
import { StateView } from "@/components/StateView";
import { CertificateExport } from "@/components/ProofIO";
import { useOperator } from "@/lib/store";
import { loadOrSeedKeys, KeyStore, NamedKey } from "@/lib/keys";
import { getOperatorClient } from "@/lib/operator-client";

export default function OperatorPage() {
  const op = useOperator();
  const [keys, setKeys] = useState<KeyStore>(() => ({ admin: null, approvers: [] }));
  const [busy, setBusy] = useState<string | null>(null);
  // map deploymentId -> clear-text inputs (lost on refresh; that's OK for the demo)
  const [clearMap, setClearMap] = useState<Map<string, { commit: string; imageDigest: string; description: string }>>(new Map());

  const [commit, setCommit] = useState("");
  const [imageDigest, setImageDigest] = useState("");
  const [description, setDescription] = useState("");

  const [approverIdx, setApproverIdx] = useState<number>(0);
  const [deploymentIdx, setDeploymentIdx] = useState<number>(0);

  useEffect(() => { setKeys(loadOrSeedKeys()); }, []);

  const knownKeys: NamedKey[] = useMemo(() => [...(keys.admin ? [keys.admin] : []), ...keys.approvers], [keys]);

  // Approvers that are actually registered on-chain, paired with their on-chain slot
  // and the matching local key. The on-chain slot order is determined by addApprover
  // call order, which can differ from local keystore order — so we match by pubkey.
  const registeredApprovers: { chainIdx: number; key: NamedKey }[] = useMemo(() => {
    if (!op.state) return [];
    const n = Number(op.state.approverCount);
    const out: { chainIdx: number; key: NamedKey }[] = [];
    for (let i = 0; i < n; i++) {
      const onChain = op.state.approvers[i];
      const match = keys.approvers.find(k => k.pkBase58 === onChain);
      if (match) out.push({ chainIdx: i, key: match });
    }
    return out;
  }, [op.state, keys.approvers]);

  useEffect(() => {
    if (registeredApprovers.length === 0) return;
    if (!registeredApprovers.some(r => r.chainIdx === approverIdx)) {
      setApproverIdx(registeredApprovers[0].chainIdx);
    }
  }, [registeredApprovers, approverIdx]);

  // Auto-compile: once the demo keys are loaded, kick off the worker compile so
  // the user isn't waiting after they click. StrictMode runs effects twice in
  // dev — guard with a ref so we never start two compiles.
  const compileStarted = useRef(false);
  useEffect(() => {
    if (!keys.admin || compileStarted.current) return;
    compileStarted.current = true;
    void runCompile(keys.admin.pkBase58);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.admin]);

  async function runCompile(adminPkBase58: string) {
    op.setCompile("compiling");
    const t = performance.now();
    try {
      await getOperatorClient().compile(adminPkBase58);
      op.setCompile("ready", undefined, performance.now() - t);
    } catch (e) {
      op.setCompile("error", String(e), performance.now() - t);
    }
  }

  async function onCompile() {
    if (!keys.admin) return;
    if (op.compileStatus === "compiling" || op.compileStatus === "ready") return;
    await runCompile(keys.admin.pkBase58);
  }

  async function onGenesis() {
    setBusy("genesis"); op.setProve("proving");
    const t = performance.now();
    try {
      const { state } = await getOperatorClient().genesis();
      op.setHead(state);
      op.setProve("idle", undefined, performance.now() - t);
      op.pushLog("genesis", performance.now() - t, `state hash ${state.hash.slice(0, 12)}…`);
    } catch (e) {
      op.setProve("error", String(e), performance.now() - t);
    } finally { setBusy(null); }
  }

  async function onAddApprover(idx: number) {
    if (!op.hasProof || !keys.admin) return;
    setBusy("addApprover"); op.setProve("proving");
    const t = performance.now();
    try {
      const { state } = await getOperatorClient().addApprover({
        approverPkBase58: keys.approvers[idx].pkBase58,
        adminSkBase58: keys.admin.skBase58,
      });
      op.setHead(state);
      op.setProve("idle", undefined, performance.now() - t);
      op.pushLog("addApprover", performance.now() - t, `${keys.approvers[idx].label} → action ${state.actionCount}`);
    } catch (e) {
      op.setProve("error", String(e), performance.now() - t);
    } finally { setBusy(null); }
  }

  async function onSubmit() {
    if (!op.hasProof) return;
    setBusy("submit"); op.setProve("proving");
    const t = performance.now();
    try {
      const r = await getOperatorClient().submitDeployment({ commit, imageDigest, description });
      op.setHead(r.state);
      // remember clear inputs by deployment id for the export view
      setClearMap((m) => new Map(m).set(r.clearId, { commit, imageDigest, description }));
      op.setProve("idle", undefined, performance.now() - t);
      op.pushLog("submitDeployment", performance.now() - t, `commit ${commit.slice(0, 8)} → action ${r.state.actionCount}`);
      setCommit(""); setImageDigest(""); setDescription("");
    } catch (e) {
      op.setProve("error", String(e), performance.now() - t);
    } finally { setBusy(null); }
  }

  async function onApprove() {
    if (!op.hasProof || !op.state) return;
    const entry = registeredApprovers.find(r => r.chainIdx === approverIdx);
    if (!entry) {
      op.setProve("error", `approver index ${approverIdx} not registered on-chain`);
      return;
    }
    setBusy("approve"); op.setProve("proving");
    const t = performance.now();
    try {
      const { state } = await getOperatorClient().approveDeployment({
        approverIdx,
        deploymentIdx,
        approverSkBase58: entry.key.skBase58,
      });
      op.setHead(state);
      op.setProve("idle", undefined, performance.now() - t);
      op.pushLog("approveDeployment", performance.now() - t,
        `${entry.key.label} → deployment #${deploymentIdx} → action ${state.actionCount}`);
    } catch (e) {
      op.setProve("error", String(e), performance.now() - t);
    } finally { setBusy(null); }
  }

  const ready = op.compileStatus === "ready";
  const compiling = op.compileStatus === "compiling";

  return (
    <div className="space-y-6">
      <GenesisBanner />

      <section className="border border-neutral-800 rounded-md p-4">
        <h2 className="text-base font-semibold mb-2">1. Compile circuit</h2>
        <div className="text-sm text-neutral-400 mb-3">
          Compiles the recursive ZkProgram inside a web worker — first run takes
          ~30–60s, but the main thread stays responsive. Auto-starts as soon as
          the demo keys load. The admin pubkey is baked in.
        </div>
        <div className="flex gap-3 items-center flex-wrap">
          <button
            data-testid="compile-button"
            disabled={!keys.admin || compiling || ready}
            onClick={onCompile}
            className="px-3 py-2 text-sm border border-neutral-700 rounded hover:bg-neutral-900 disabled:opacity-50"
          >
            {ready ? "compiled" : compiling ? "compiling…" : "compile"}
          </button>
          <span data-testid="compile-status" className="hidden">{op.compileStatus}</span>
          {!keys.admin && <span className="text-xs text-neutral-500">loading demo keys…</span>}
          {op.compileMs && <span className="text-xs text-neutral-500">{(op.compileMs / 1000).toFixed(1)}s</span>}
          {op.compileError && <span data-testid="compile-error" className="text-xs text-red-400 break-all">{op.compileError}</span>}
        </div>
      </section>

      <section className="border border-neutral-800 rounded-md p-4">
        <h2 className="text-base font-semibold mb-2">2. Build the chain</h2>
        <div className="space-y-3">
          <div className="flex gap-2 items-center">
            <button data-testid="genesis-button" disabled={!ready || busy !== null || op.hasProof} onClick={onGenesis}
              className="px-3 py-2 text-sm border border-neutral-700 rounded hover:bg-neutral-900 disabled:opacity-50">
              prove genesis (action 0)
            </button>
            <span className="text-xs text-neutral-500">{op.hasProof ? "✓ chain initialized" : "produces the empty state proof"}</span>
          </div>

          <div className="flex gap-2 items-center flex-wrap">
            <span className="text-sm">Add approver:</span>
            {keys.approvers.map((k, i) => {
              const isRegistered = registeredApprovers.some(r => r.key.pkBase58 === k.pkBase58);
              return (
                <button key={i} data-testid={`add-approver-${k.label}`}
                  disabled={!op.hasProof || busy !== null || isRegistered}
                  onClick={() => onAddApprover(i)}
                  className={`px-2 py-1 text-xs border rounded disabled:opacity-50 ${
                    isRegistered
                      ? "border-emerald-700 bg-emerald-900/20 text-emerald-300"
                      : "border-neutral-700 hover:bg-neutral-900"
                  }`}>
                  {isRegistered ? `✓ ${k.label}` : k.label}
                </button>
              );
            })}
            {keys.approvers.length === 0 && <span className="text-xs text-neutral-500">loading…</span>}
            {op.hasProof && keys.approvers.length > 0 && registeredApprovers.length < keys.approvers.length && (
              <span className="text-xs text-neutral-500">
                each click proves an <span className="mono">addApprover</span> step (~10–30s)
              </span>
            )}
          </div>

          <div className="border-t border-neutral-800 pt-3 mt-2">
            <div className="text-sm mb-2">Submit deployment</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input data-testid="submit-input-commit" value={commit} onChange={e => setCommit(e.target.value)} placeholder="git commit (40-char SHA)"
                className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-xs mono" />
              <input data-testid="submit-input-image" value={imageDigest} onChange={e => setImageDigest(e.target.value)} placeholder="image digest"
                className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-xs mono" />
              <input data-testid="submit-input-description" value={description} onChange={e => setDescription(e.target.value)} placeholder="description"
                className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-xs" />
            </div>
            <button data-testid="submit-button" disabled={!op.hasProof || busy !== null || !commit || !imageDigest}
              onClick={onSubmit}
              className="mt-2 px-3 py-1 text-xs border border-neutral-700 rounded hover:bg-neutral-900 disabled:opacity-50">
              submit
            </button>
          </div>

          <div className="border-t border-neutral-800 pt-3 mt-2">
            <div className="text-sm mb-2">Approve deployment</div>
            <div className="flex gap-2 items-center text-xs flex-wrap">
              <select data-testid="approver-select" value={approverIdx} onChange={e => setApproverIdx(Number(e.target.value))}
                disabled={registeredApprovers.length === 0}
                className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 disabled:opacity-50">
                {registeredApprovers.length === 0
                  ? <option value={0}>(no approvers registered)</option>
                  : registeredApprovers.map(({ chainIdx, key }) => (
                      <option key={chainIdx} value={chainIdx}>[{chainIdx}] {key.label}</option>
                    ))}
              </select>
              <span>signs</span>
              <select data-testid="deployment-select" value={deploymentIdx} onChange={e => setDeploymentIdx(Number(e.target.value))}
                className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1">
                {Array.from({ length: Number(op.state?.deploymentCount ?? "0") }).map((_, i) => (
                  <option key={i} value={i}>deployment #{i}</option>
                ))}
              </select>
              <button data-testid="approve-button" disabled={
                  !op.hasProof || !op.state
                  || Number(op.state.deploymentCount) === 0
                  || registeredApprovers.length === 0
                  || busy !== null
                }
                onClick={onApprove}
                className="px-3 py-1 border border-neutral-700 rounded hover:bg-neutral-900 disabled:opacity-50">
                approve
              </button>
              {registeredApprovers.length === 0 && keys.approvers.length > 0 && (
                <span className="text-amber-400" data-testid="register-approver-hint">
                  Local approvers ({keys.approvers.map(k => k.label).join(", ")}) aren&apos;t on-chain yet.
                  Click <span className="font-semibold">&ldquo;Add approver&rdquo;</span> above to register them
                  (each click runs an <span className="mono">addApprover</span> proof).
                </span>
              )}
              {registeredApprovers.length === 0 && keys.approvers.length === 0 && (
                <span className="text-amber-400">no approvers loaded — visit /admin and click &ldquo;load demo keys&rdquo;</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="border border-neutral-800 rounded-md p-4">
        <div className="flex items-baseline justify-between mb-2">
          <h2 className="text-base font-semibold">3. Current state (committed in proof public output)</h2>
          {op.hasProof && op.state && (
            <CertificateExport state={op.state} knownKeys={knownKeys} clearDeployments={clearMap} />
          )}
        </div>
        <StateView state={op.state} />
      </section>

      <span data-testid="prove-status" className="hidden">{op.proveStatus}</span>
      {op.proveStatus === "error" && op.proveError && (
        <div data-testid="prove-error" className="border border-red-700 bg-red-950/40 rounded-md p-3 text-xs text-red-300 break-all">
          <div className="font-semibold mb-1">Prove failed</div>
          <div className="mono whitespace-pre-wrap">{op.proveError}</div>
        </div>
      )}
      {op.proveStatus === "proving" && (
        <div className="text-xs text-amber-400">proving in worker… UI stays responsive.</div>
      )}

      <section>
        <h3 className="text-sm font-semibold mb-2">Action log</h3>
        {op.log.length === 0 ? <div className="text-xs text-neutral-500">no actions yet</div> : (
          <ul className="space-y-1 text-xs" data-testid="action-log">
            {op.log.map((l, i) => (
              <li key={i} className="flex gap-3" data-testid="action-log-row" data-kind={l.kind}>
                <span className="text-neutral-500 mono">{l.at.slice(11, 19)}</span>
                <span className="w-32 text-neutral-300">{l.kind}</span>
                <span className="w-24 mono text-neutral-500">{(l.ms / 1000).toFixed(1)}s</span>
                <span className="text-neutral-400">{l.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

"use client";

export const dynamic = "force-dynamic";

import { useState } from "react";
import { GenesisBanner } from "@/components/Genesis";
import { CertificateUpload } from "@/components/ProofIO";
import { verifyCertificate, type BindingIssue } from "@/lib/verify";
import type { Certificate } from "@/lib/serialize";
import { GENESIS_SENTINEL } from "@/chain/constants";

type Status =
  | { kind: "idle" }
  | { kind: "verifying" }
  | { kind: "ok"; cert: Certificate; verifiedMs: number; compiledMs: number; bindingIssues: BindingIssue[] }
  | { kind: "fail"; reason: string };

export default function VerifyPage() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function onLoaded(cert: Certificate) {
    setStatus({ kind: "verifying" });
    const r = await verifyCertificate(cert);
    if (!r.ok) { setStatus({ kind: "fail", reason: r.reason ?? "unknown" }); return; }
    setStatus({
      kind: "ok",
      cert,
      verifiedMs: r.verifiedMs ?? 0,
      compiledMs: r.compiledMs ?? 0,
      bindingIssues: r.bindingIssues ?? [],
    });
  }

  return (
    <div className="space-y-6">
      <GenesisBanner />

      <section className="border border-neutral-800 rounded-md p-4">
        <h2 className="text-base font-semibold mb-2">Upload certificate</h2>
        <div className="text-sm text-neutral-400 mb-3">
          Drop a certificate exported from the operator page. We verify the proof, check
          that <span className="mono">genesis</span> matches the canonical sentinel, then
          re-derive the on-chain commitments from the displayed deployment to confirm the
          certificate isn&apos;t lying about what was approved.
        </div>
        <CertificateUpload onLoaded={onLoaded} />
      </section>

      <span data-testid="verify-status" className="hidden">{status.kind}</span>

      {status.kind === "verifying" && (
        <div className="text-sm text-neutral-400">Verifying proof…</div>
      )}

      {status.kind === "fail" && (
        <div data-testid="verify-fail" className="border border-red-700/60 rounded-md p-3 text-sm text-red-300">
          ✗ verification failed: <span data-testid="verify-fail-reason">{status.reason}</span>
        </div>
      )}

      {status.kind === "ok" && <Result {...status} />}
    </div>
  );
}

function Result({
  cert, verifiedMs, compiledMs, bindingIssues,
}: { cert: Certificate; verifiedMs: number; compiledMs: number; bindingIssues: BindingIssue[] }) {
  const genesisOk = cert.meta.genesis === GENESIS_SENTINEL.toString();
  const viewBound = bindingIssues.length === 0;
  const dep = cert.view.deployment;

  const issueFor = (field: string) => bindingIssues.find(b => b.field === field);

  return (
    <section className="space-y-4">
      <div className={`border rounded-md p-3 ${
        !viewBound ? "border-red-700 bg-red-950/20"
        : "border-emerald-700/50 bg-emerald-900/10"
      }`}>
        <div className="space-y-1 text-sm">
          <div data-testid="verify-proof-ok" className="text-emerald-300">✓ proof valid against verifying key</div>
          <div data-testid={genesisOk ? "verify-genesis-ok" : "verify-genesis-bad"}
               className={genesisOk ? "text-emerald-300" : "text-red-300"}>
            {genesisOk ? "✓" : "✗"} genesis matches canonical chain
          </div>
          {viewBound ? (
            <div data-testid="verify-view-bound" className="text-emerald-300">
              ✓ deployment binds to proof — every displayed field matches what the proof commits to
            </div>
          ) : (
            <div data-testid="verify-display-forged" className="text-red-300 font-semibold">
              ✗ FORGED — {bindingIssues.length} field(s) do not match the proof
            </div>
          )}
        </div>
        <div className="text-xs text-neutral-500 mt-2">
          {compiledMs > 0 ? <>vk load: {compiledMs.toFixed(0)}ms · </> : null}
          verify: {verifiedMs.toFixed(0)}ms
        </div>
      </div>

      {!viewBound && (
        <div className="border border-red-700 bg-red-950/40 rounded-md p-3 text-xs text-red-200">
          <div className="font-semibold mb-1 text-sm">⚠ The proof verifies, but the certificate&apos;s display does not match it.</div>
          <div className="mb-2">
            One or more displayed fields do not hash to the values the proof commits to. The
            on-chain state in the proof is real, but the certificate is misrepresenting it.
            Treat as forged.
          </div>
          <ul className="list-disc pl-5 space-y-1">
            {bindingIssues.map((b, i) => (
              <li key={i}><span className="mono">{b.field}</span> — {b.detail}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="border border-neutral-800 rounded-md p-3">
        <div className="text-sm font-medium mb-2">Provable claim</div>
        <ol className="text-sm space-y-1 list-decimal pl-5 text-neutral-300">
          <li>The proof is valid against the published verifying key.</li>
          <li>
            It commits to <span className="mono text-xs">genesis = {cert.meta.genesis.slice(0, 18)}…</span>
            {genesisOk
              ? <span className="text-emerald-400 ml-1">(matches canonical)</span>
              : <span className="text-red-400 ml-1">(MISMATCH — different chain!)</span>}
          </li>
          <li>
            The proof witnesses <span className="mono">{cert.meta.actionCount}</span> sequential
            transitions starting from the empty state — not just the latest step.
          </li>
          <li>
            Deployment <span className="mono">#{cert.view.deploymentIndex}</span> at this state
            committed to the displayed values, signed by {dep.approvalCount} approver(s).
          </li>
        </ol>
      </div>

      <div className="border border-neutral-800 rounded-md p-3" data-testid="verify-deployment">
        <div className="text-sm font-medium mb-2">
          Deployment #{cert.view.deploymentIndex}
          <span className="text-xs text-neutral-500 ml-2">created at action {dep.createdAtAction}</span>
        </div>
        <FieldRow label="description" value={dep.descriptionDisplay} issue={issueFor("deployment.description")} />
        <FieldRow label="commit"      value={dep.commitDisplay}      issue={issueFor("deployment.commit")} mono />
        <FieldRow label="image"       value={dep.imageDigestDisplay} issue={issueFor("deployment.imageDigest")} mono />
        <FieldRow label="id"          value={dep.id}                 issue={issueFor("deployment.id")} mono />

        <div className="mt-3 text-xs">
          <div className="text-neutral-400 mb-1">approvers ({dep.approvalCount})</div>
          {dep.approvers.length === 0
            ? <div className="text-amber-400">no approvals</div>
            : <ul className="space-y-1">
                {dep.approvers.map((a, j) => {
                  const apIssue = issueFor(`deployment.approvers[${j}]`);
                  return (
                    <li key={j} className="mono">
                      <span className="text-neutral-500 mr-2">[{j}]</span>
                      {a.label && <span className="text-emerald-300 mr-2">{a.label}</span>}
                      <span className={apIssue ? "text-red-300 line-through decoration-red-500" : "text-neutral-300"}>
                        {a.pubkey}
                      </span>
                      <BindingBadge issue={apIssue} />
                    </li>
                  );
                })}
              </ul>}
        </div>
      </div>
    </section>
  );
}

function FieldRow({
  label, value, issue, mono,
}: { label: string; value: string; issue?: BindingIssue; mono?: boolean }) {
  return (
    <div className={`text-xs mt-1 ${mono ? "mono text-neutral-400" : "text-sm"}`}>
      <span className="text-neutral-500 mr-2">{label}:</span>
      <span className={issue ? "text-red-300 line-through decoration-red-500" : ""}>
        {value}
      </span>
      <BindingBadge issue={issue} />
    </div>
  );
}

function BindingBadge({ issue }: { issue?: BindingIssue }) {
  if (!issue) return <span data-testid="binding-bound" className="ml-2 text-emerald-500/70 text-[10px] tracking-wide">✓ bound</span>;
  return (
    <span data-testid="binding-forged" className="ml-2 text-red-400 text-[10px] tracking-wide font-semibold" title={issue.detail}>
      ✗ FORGED
    </span>
  );
}

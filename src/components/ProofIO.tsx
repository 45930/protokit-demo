"use client";

import { useState } from "react";
import { downloadCertificate, readFile, type Certificate, type SerializedState } from "@/lib/serialize";
import type { NamedKey } from "@/lib/keys";
import { GENESIS_LABEL } from "@/chain/constants";
import { getOperatorClient } from "@/lib/operator-client";

export function CertificateExport({
  state, knownKeys, clearDeployments,
}: {
  state: SerializedState;
  knownKeys: NamedKey[];                 // for labeling pubkeys in the readable view
  clearDeployments: Map<string, { commit: string; imageDigest: string; description: string }>;
}) {
  const [busy, setBusy] = useState(false);
  const [exportIdx, setExportIdx] = useState<number>(0);

  const deploymentN = Number(state.deploymentCount);
  const noDeployments = deploymentN === 0;
  const selected = !noDeployments ? state.deployments[exportIdx] : null;
  const clear = selected ? clearDeployments.get(selected.id) : undefined;
  const missingClear = !!selected && !clear;

  async function onDownload() {
    if (!selected || !clear) return;
    setBusy(true);
    try {
      // Pull the proof JSON from the worker — main thread doesn't hold the
      // DeploymentProof instance.
      const { jsonProof } = await getOperatorClient().exportProof();
      const labelByPk = new Map(knownKeys.map(k => [k.pkBase58, k.label]));
      const approvalCount = Number(selected.approvalCount);

      const cert: Certificate = {
        meta: {
          label: GENESIS_LABEL,
          genesis: state.genesis,
          actionCount: state.actionCount,
          exportedAt: new Date().toISOString(),
        },
        proof: jsonProof,
        view: {
          deploymentIndex: exportIdx,
          deployment: {
            id: selected.id,
            commitDisplay: clear.commit,
            imageDigestDisplay: clear.imageDigest,
            descriptionDisplay: clear.description,
            createdAtAction: selected.createdAtAction,
            approvalCount: selected.approvalCount,
            approvers: selected.approvals.slice(0, approvalCount).map((pk) => ({
              label: labelByPk.get(pk),
              pubkey: pk,
            })),
          },
        },
      };
      downloadCertificate(cert, `certificate-deployment-${exportIdx}-action-${state.actionCount}.json`);
    } finally {
      setBusy(false);
    }
  }

  if (noDeployments) {
    return <span className="text-xs text-neutral-500">submit a deployment to enable certificate export</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-neutral-500">export</label>
      <select
        data-testid="export-deployment-select"
        value={exportIdx}
        onChange={(e) => setExportIdx(Number(e.target.value))}
        className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-xs"
      >
        {Array.from({ length: deploymentN }).map((_, i) => (
          <option key={i} value={i}>deployment #{i}</option>
        ))}
      </select>
      <button
        data-testid="download-button"
        onClick={onDownload}
        disabled={busy || missingClear}
        title={missingClear ? "Operator's clear-text inputs were lost — refresh nuked the in-memory map. Resubmit to export." : undefined}
        className="px-3 py-2 text-sm border border-emerald-700 rounded hover:bg-emerald-900/30 disabled:opacity-50"
      >
        {busy ? "preparing…" : "download certificate"}
      </button>
    </div>
  );
}

export function CertificateUpload({ onLoaded }: { onLoaded: (cert: Certificate) => void }) {
  const [error, setError] = useState<string | undefined>();
  return (
    <div>
      <input
        data-testid="verify-upload"
        type="file"
        accept="application/json,.json"
        className="text-sm"
        onChange={async (e) => {
          setError(undefined);
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const txt = await readFile(f);
            const parsed = JSON.parse(txt);
            if (!parsed.proof || !parsed.meta || !parsed.view?.deployment) {
              throw new Error("not a certificate file");
            }
            onLoaded(parsed as Certificate);
          } catch (err) {
            setError(String(err));
          }
        }}
      />
      {error && <div className="text-red-400 text-xs mt-2">{error}</div>}
    </div>
  );
}

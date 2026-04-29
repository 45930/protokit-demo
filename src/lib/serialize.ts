import type { JsonProof } from "o1js";

// Certificate = (recursive proof) + (display data for one specific deployment).
// The proof commits to the entire chain history; the certificate's view names a
// single deployment slot and re-states its display fields. The verifier checks
// (a) proof valid, (b) chain identity, (c) every claim in `view` matches the
// proof's public output. All claims are bound — there is no "missing field"
// case, so the verdict is always pass/fail with no soft warnings.
export interface Certificate {
  meta: {
    label: string;             // "zk-gated-demo:deployment-chain:v1"
    genesis: string;           // bigint string of GENESIS_SENTINEL
    actionCount: string;       // chain head action count
    exportedAt: string;        // ISO timestamp
  };
  proof: JsonProof;
  view: {
    deploymentIndex: number;   // which slot in publicOutput.deployments
    deployment: {
      id: string;              // bigint string, matches state.deployments[idx].id
      commitDisplay: string;   // re-hashed via packAscii() and compared
      imageDigestDisplay: string;
      descriptionDisplay: string;
      createdAtAction: string;
      approvalCount: string;
      approvers: { label?: string; pubkey: string }[];  // signers, length = approvalCount
    };
  };
}

export function downloadCertificate(cert: Certificate, filename: string) {
  const blob = new Blob([JSON.stringify(cert, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function readFile(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(file);
  });
}

// Plain-JSON shape of ChainState the worker emits and the main thread renders.
// Decouples UI components from o1js — main bundle only needs strings.
// Field counts mirror MAX_APPROVERS / MAX_DEPLOYMENTS from constants.ts; the
// caller slices to the active count using approverCount/deploymentCount.
export interface SerializedDeployment {
  id: string;
  commit: string;            // packed commit field, bigint-string
  imageDigest: string;       // packed image digest field
  description: string;       // poseidon hash of description, bigint-string
  createdAtAction: string;
  approvalCount: string;
  approvals: string[];       // base58 pubkeys, length MAX_APPROVALS_PER_DEPLOYMENT
}

export interface SerializedState {
  genesis: string;
  actionCount: string;
  approverCount: string;
  approvers: string[];       // base58 pubkeys, length MAX_APPROVERS
  deploymentCount: string;
  deployments: SerializedDeployment[];
  hash: string;              // poseidon digest of the full state, for display
}

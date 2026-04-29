"use client";

import { Field, verify, VerificationKey } from "o1js";
import { DeploymentProof } from "@/chain/program";
import { ChainState } from "@/chain/types";
import { GENESIS_SENTINEL } from "@/chain/constants";
import { packAscii, hashAscii } from "@/chain/sign";
import type { Certificate } from "./serialize";

export interface BindingIssue {
  field: string;     // "meta.genesis", "deployment.commit", "deployment.approvers[1]", …
  detail: string;
}

export interface VerifyResult {
  ok: boolean;
  reason?: string;
  state?: ChainState;
  vk?: VerificationKey;
  compiledMs?: number;
  verifiedMs?: number;
  bindingIssues?: BindingIssue[];
  viewBound?: boolean;        // true iff bindingIssues is empty
}

interface VkPayload {
  o1jsVersion: string;
  programName: string;
  adminPubkey: string;
  generatedAt: string;
  data: string;
  hash: string;
}

let cachedVk: VerificationKey | undefined;
let inflight: Promise<VerificationKey> | null = null;

// Load the precompiled verification key from /vk.json. The verifier doesn't
// need the prover keys (~500MB) or to call compile() — verify() takes the vk
// directly. This keeps the verifier near-instant on a cold load.
export async function loadVerificationKey(url: string = "/vk.json"): Promise<{ vk: VerificationKey; ms: number }> {
  if (cachedVk) return { vk: cachedVk, ms: 0 };
  if (inflight) {
    const t = performance.now();
    const vk = await inflight;
    return { vk, ms: performance.now() - t };
  }
  const t = performance.now();
  inflight = (async () => {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) throw new Error(`vk fetch failed: ${res.status}`);
    const payload = (await res.json()) as VkPayload;
    const vk = new VerificationKey({ data: payload.data, hash: Field(payload.hash) });
    cachedVk = vk;
    return vk;
  })();
  try {
    const vk = await inflight;
    return { vk, ms: performance.now() - t };
  } finally {
    inflight = null;
  }
}

export async function verifyCertificate(cert: Certificate): Promise<VerifyResult> {
  const { vk, ms: compiledMs } = await loadVerificationKey();
  const proof = await DeploymentProof.fromJSON(cert.proof);

  const t = performance.now();
  const ok = await verify(proof, vk);
  const verifiedMs = performance.now() - t;

  if (!ok) return { ok, reason: "proof verification failed", vk, compiledMs, verifiedMs };

  // Genesis check: anchors the proof to *this* chain's history starting from 0.
  if (proof.publicOutput.genesis.toString() !== GENESIS_SENTINEL.toString()) {
    return { ok: false, reason: "genesis mismatch — proof is for a different chain", vk, compiledMs, verifiedMs };
  }

  const bindingIssues = checkViewBinding(cert, proof.publicOutput);
  return {
    ok: true,
    state: proof.publicOutput,
    vk,
    compiledMs,
    verifiedMs,
    bindingIssues,
    viewBound: bindingIssues.length === 0,
  };
}

// Re-derive every claim in cert.view + cert.meta from the proof's public
// output. A passing proof says "this state-transition history is valid"; this
// binding check says "everything the certificate displays is what the proof
// commits to." Mismatches mean the certificate is forged.
export function checkViewBinding(cert: Certificate, state: ChainState): BindingIssue[] {
  const issues: BindingIssue[] = [];

  // 1. Meta — chain identity + chain head.
  if (cert.meta.genesis !== state.genesis.toString()) {
    issues.push({ field: "meta.genesis", detail: `meta ${shortHex(cert.meta.genesis)} ≠ proof ${shortHex(state.genesis.toString())}` });
  }
  if (cert.meta.actionCount !== state.actionCount.toString()) {
    issues.push({ field: "meta.actionCount", detail: `meta ${cert.meta.actionCount} ≠ proof ${state.actionCount.toString()}` });
  }

  // 2. Deployment slot must exist.
  const idx = cert.view.deploymentIndex;
  const depCount = Number(state.deploymentCount.toString());
  if (!Number.isInteger(idx) || idx < 0 || idx >= depCount) {
    issues.push({ field: "view.deploymentIndex", detail: `index ${idx} out of range — proof has ${depCount} deployments` });
    return issues;  // every later check would be misleading
  }

  const onChain = state.deployments[idx];
  const view = cert.view.deployment;

  // 3. Per-field re-derivation from the displayed values.
  if (view.id !== onChain.id.toString()) {
    issues.push({ field: "deployment.id", detail: `view ${shortHex(view.id)} ≠ proof ${shortHex(onChain.id.toString())}` });
  }
  if (view.createdAtAction !== onChain.createdAtAction.toString()) {
    issues.push({ field: "deployment.createdAtAction", detail: `view ${view.createdAtAction} ≠ proof ${onChain.createdAtAction.toString()}` });
  }
  if (packAscii(view.commitDisplay).toString() !== onChain.commit.toString()) {
    issues.push({ field: "deployment.commit", detail: "displayed commit does not hash to the value committed in the proof — display is forged" });
  }
  if (packAscii(view.imageDigestDisplay).toString() !== onChain.imageDigest.toString()) {
    issues.push({ field: "deployment.imageDigest", detail: "displayed image digest does not hash to the value committed in the proof — display is forged" });
  }
  if (hashAscii(view.descriptionDisplay).toString() !== onChain.description.toString()) {
    issues.push({ field: "deployment.description", detail: "displayed description does not hash to the value committed in the proof — display is forged" });
  }

  // 4. Approvals — both count and the signer pubkeys.
  const approvalCount = Number(onChain.approvalCount.toString());
  if (view.approvalCount !== onChain.approvalCount.toString()) {
    issues.push({ field: "deployment.approvalCount", detail: `view ${view.approvalCount} ≠ proof ${onChain.approvalCount.toString()}` });
  }
  if (view.approvers.length !== approvalCount) {
    issues.push({ field: "deployment.approvers.length", detail: `view shows ${view.approvers.length} signers, proof commits to ${approvalCount}` });
  }
  for (let j = 0; j < approvalCount; j++) {
    const proofPk = onChain.approvals[j].toBase58();
    const viewPk = view.approvers[j]?.pubkey;
    if (!viewPk) {
      issues.push({ field: `deployment.approvers[${j}]`, detail: `view missing entry, proof has ${shortPk(proofPk)}` });
    } else if (viewPk !== proofPk) {
      issues.push({ field: `deployment.approvers[${j}]`, detail: `view ${shortPk(viewPk)} ≠ proof ${shortPk(proofPk)}` });
    }
  }

  return issues;
}

function shortHex(s: string): string {
  return s.length > 18 ? `${s.slice(0, 12)}…${s.slice(-4)}` : s;
}
function shortPk(s: string): string {
  return s.length > 16 ? `${s.slice(0, 12)}…` : s;
}

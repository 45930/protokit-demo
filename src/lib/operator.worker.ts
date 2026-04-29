/// <reference lib="webworker" />
/**
 * Worker that owns ALL of the operator's o1js work — compile, the four prove
 * methods, and the head proof. The main thread holds only `SerializedState`
 * and a `JsonProof` snapshot for cert export, so UI rendering never blocks on
 * the prover.
 *
 * Comlink wraps `postMessage` with a proxy: callers `await client.compile()`
 * as if it were local. Argument and return shapes must be structured-cloneable,
 * so we serialize ChainState to plain JSON before returning, and accept signing
 * keys as base58 strings rather than o1js class instances.
 */
import * as Comlink from "comlink";
import { PrivateKey, PublicKey, Signature, UInt64, type JsonProof } from "o1js";
import { DeploymentChain, DeploymentProof, ADMIN_PUBKEY } from "@/chain/program";
import { ChainState, Deployment } from "@/chain/types";
import { MAX_APPROVALS_PER_DEPLOYMENT } from "@/chain/constants";
import {
  hashAscii, packAscii, deploymentId,
  signAdminAdd, signApproval,
} from "@/chain/sign";
import type { SerializedState, SerializedDeployment } from "./serialize";

let compiled = false;
let compilingPromise: Promise<void> | null = null;
let head: DeploymentProof | null = null;

function serializeState(s: ChainState): SerializedState {
  const ds: SerializedDeployment[] = s.deployments.map((d) => ({
    id: d.id.toString(),
    commit: d.commit.toString(),
    imageDigest: d.imageDigest.toString(),
    description: d.description.toString(),
    createdAtAction: d.createdAtAction.toString(),
    approvalCount: d.approvalCount.toString(),
    approvals: d.approvals.map((p) => p.toBase58()),
  }));
  return {
    genesis: s.genesis.toString(),
    actionCount: s.actionCount.toString(),
    approverCount: s.approverCount.toString(),
    approvers: s.approvers.map((a) => a.toBase58()),
    deploymentCount: s.deploymentCount.toString(),
    deployments: ds,
    hash: s.hash().toString(),
  };
}

const api = {
  // Get the admin pubkey baked into this worker's program module. The main
  // thread compares against the keystore admin so a mismatch surfaces before
  // compile rather than as a confusing prove failure.
  adminPubkey(): string {
    return ADMIN_PUBKEY.toBase58();
  },

  async compile(adminPubkeyBase58: string): Promise<{ ms: number }> {
    if (adminPubkeyBase58 !== ADMIN_PUBKEY.toBase58()) {
      throw new Error(
        `Admin keypair mismatch: caller has ${adminPubkeyBase58} but the worker baked ${ADMIN_PUBKEY.toBase58()}.`
      );
    }
    if (compiled) return { ms: 0 };
    if (compilingPromise) {
      const t = performance.now();
      await compilingPromise;
      return { ms: performance.now() - t };
    }
    const t = performance.now();
    compilingPromise = (async () => { await DeploymentChain.compile(); compiled = true; })();
    await compilingPromise;
    compilingPromise = null;
    return { ms: performance.now() - t };
  },

  isCompiled(): boolean { return compiled; },
  hasHead(): boolean { return head !== null; },

  async genesis(): Promise<{ state: SerializedState; ms: number }> {
    const t = performance.now();
    const r = await DeploymentChain.genesis();
    head = r.proof;
    return { state: serializeState(r.proof.publicOutput), ms: performance.now() - t };
  },

  async addApprover(args: { approverPkBase58: string; adminSkBase58: string }): Promise<{ state: SerializedState; ms: number }> {
    if (!head) throw new Error("no head proof — call genesis first");
    const t = performance.now();
    const adminSk = PrivateKey.fromBase58(args.adminSkBase58);
    const approver = PublicKey.fromBase58(args.approverPkBase58);
    const sig: Signature = signAdminAdd(adminSk, approver, head.publicOutput.actionCount);
    const r = await DeploymentChain.addApprover(head, approver, sig);
    head = r.proof;
    return { state: serializeState(r.proof.publicOutput), ms: performance.now() - t };
  },

  async submitDeployment(args: {
    commit: string;
    imageDigest: string;
    description: string;
  }): Promise<{ state: SerializedState; clearId: string; ms: number }> {
    if (!head) throw new Error("no head proof — call genesis first");
    const t = performance.now();
    const commit = packAscii(args.commit);
    const imageDigest = packAscii(args.imageDigest);
    const description = hashAscii(args.description);
    const id = deploymentId(commit, imageDigest, description, head.publicOutput.actionCount);

    const d = new Deployment({
      id, commit, imageDigest, description,
      createdAtAction: head.publicOutput.actionCount,
      approvals: Array.from({ length: MAX_APPROVALS_PER_DEPLOYMENT }, () => PublicKey.empty()),
      approvalCount: UInt64.zero,
    });
    const r = await DeploymentChain.submitDeployment(head, d);
    head = r.proof;
    return {
      state: serializeState(r.proof.publicOutput),
      clearId: id.toString(),
      ms: performance.now() - t,
    };
  },

  async approveDeployment(args: {
    approverIdx: number;
    deploymentIdx: number;
    approverSkBase58: string;
  }): Promise<{ state: SerializedState; ms: number }> {
    if (!head) throw new Error("no head proof — call genesis first");
    const t = performance.now();
    const sk = PrivateKey.fromBase58(args.approverSkBase58);
    const depId = head.publicOutput.deployments[args.deploymentIdx].id;
    const sig: Signature = signApproval(sk, depId, head.publicOutput.actionCount);
    const r = await DeploymentChain.approveDeployment(
      head,
      UInt64.from(args.approverIdx),
      UInt64.from(args.deploymentIdx),
      sig,
    );
    head = r.proof;
    return { state: serializeState(r.proof.publicOutput), ms: performance.now() - t };
  },

  // Cert export needs the proof JSON. Returning the full proof JSON across
  // postMessage is fine — Pickles proofs are ~30KB serialized.
  async exportProof(): Promise<{ jsonProof: JsonProof; state: SerializedState }> {
    if (!head) throw new Error("no head proof");
    return { jsonProof: head.toJSON(), state: serializeState(head.publicOutput) };
  },

  async reset(): Promise<void> { head = null; },
};

Comlink.expose(api);

export type OperatorWorkerApi = typeof api;

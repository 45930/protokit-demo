import { PublicKey, Signature, SelfProof, UInt64, ZkProgram, Bool, Provable } from "o1js";
import { ChainState, Deployment } from "./types";
import { GENESIS_SENTINEL, MAX_APPROVERS, MAX_DEPLOYMENTS, MAX_APPROVALS_PER_DEPLOYMENT } from "./constants";
import { setAt, getAt, pubkeyEquals } from "./helpers";

// The admin pubkey is baked into the verification key at compile time, so the
// operator, verifier, and CLI all need the same value. We require it at module
// load so it's part of the build-time circuit identity — no runtime mutation,
// no surprise mismatch between operator-baked and verifier-baked.
const adminPkBase58 = (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_ADMIN_PUBKEY) || "";
if (!adminPkBase58) {
  throw new Error(
    "NEXT_PUBLIC_ADMIN_PUBKEY is required. Copy .env.example to .env.local " +
    "or generate a fresh keypair with `npx tsx scripts/gen-admin-key.ts`."
  );
}
export const ADMIN_PUBKEY: PublicKey = PublicKey.fromBase58(adminPkBase58);

// Kept as an exported function so tests can inspect the admin pubkey, and so
// the previous mutation API doesn't silently no-op if anything still calls it.
export function getAdminPubkey(): PublicKey { return ADMIN_PUBKEY; }
export function setAdminPubkey(pk: PublicKey): void {
  if (pk.toBase58() !== ADMIN_PUBKEY.toBase58()) {
    throw new Error(
      `setAdminPubkey called with ${pk.toBase58()} but circuit was compiled with ${ADMIN_PUBKEY.toBase58()}. ` +
      `The admin pubkey is now baked at module load via NEXT_PUBLIC_ADMIN_PUBKEY — runtime override is no longer supported.`
    );
  }
}

const PubKeyType = PublicKey as unknown as Provable<PublicKey>;
const DeploymentType = Deployment as unknown as Provable<Deployment>;

export const DeploymentChain = ZkProgram({
  name: "DeploymentChain",
  publicOutput: ChainState,

  methods: {
    // Step 0: produce the canonical empty state. Anyone can call this.
    // The genesis field is hardcoded; verifier rejects any proof whose
    // publicOutput.genesis ≠ GENESIS_SENTINEL.
    genesis: {
      privateInputs: [],
      async method(): Promise<{ publicOutput: ChainState }> {
        const empty: ChainState = new ChainState({
          genesis: GENESIS_SENTINEL,
          actionCount: UInt64.zero,
          approvers: Array.from({ length: MAX_APPROVERS }, () => PublicKey.empty()),
          approverCount: UInt64.zero,
          deployments: Array.from({ length: MAX_DEPLOYMENTS }, () => Deployment.empty()),
          deploymentCount: UInt64.zero,
        });
        return { publicOutput: empty };
      },
    },

    // Admin registers a new approver. Signature must be over (approver, prevActionCount).
    addApprover: {
      privateInputs: [SelfProof, PublicKey, Signature],
      async method(
        prev: SelfProof<undefined, ChainState>,
        approver: PublicKey,
        adminSig: Signature
      ): Promise<{ publicOutput: ChainState }> {
        prev.verify();
        const s = prev.publicOutput;
        s.genesis.assertEquals(GENESIS_SENTINEL, "bad genesis");

        const msg = [...approver.toFields(), ...s.actionCount.toFields()];
        adminSig.verify(ADMIN_PUBKEY, msg).assertTrue("bad admin sig");

        // capacity check
        s.approverCount.assertLessThan(UInt64.from(MAX_APPROVERS), "approver capacity");

        const newApprovers = setAt(s.approvers, s.approverCount, approver, PubKeyType);

        const next: ChainState = new ChainState({
          genesis: s.genesis,
          actionCount: s.actionCount.add(UInt64.one),
          approvers: newApprovers,
          approverCount: s.approverCount.add(UInt64.one),
          deployments: s.deployments,
          deploymentCount: s.deploymentCount,
        });
        return { publicOutput: next };
      },
    },

    // Operator submits a deployment to the queue. No signature required: the
    // queue is public; only approvals are gated.
    submitDeployment: {
      privateInputs: [SelfProof, Deployment],
      async method(
        prev: SelfProof<undefined, ChainState>,
        d: Deployment
      ): Promise<{ publicOutput: ChainState }> {
        prev.verify();
        const s = prev.publicOutput;
        s.genesis.assertEquals(GENESIS_SENTINEL, "bad genesis");
        s.deploymentCount.assertLessThan(UInt64.from(MAX_DEPLOYMENTS), "deployment capacity");

        // Force approvals to start empty. Caller can supply zero array.
        const fresh: Deployment = new Deployment({
          id: d.id,
          commit: d.commit,
          imageDigest: d.imageDigest,
          description: d.description,
          createdAtAction: s.actionCount,
          approvals: Array.from({ length: MAX_APPROVALS_PER_DEPLOYMENT }, () => PublicKey.empty()),
          approvalCount: UInt64.zero,
        });

        const newDeployments = setAt(s.deployments, s.deploymentCount, fresh, DeploymentType);

        const next: ChainState = new ChainState({
          genesis: s.genesis,
          actionCount: s.actionCount.add(UInt64.one),
          approvers: s.approvers,
          approverCount: s.approverCount,
          deployments: newDeployments,
          deploymentCount: s.deploymentCount.add(UInt64.one),
        });
        return { publicOutput: next };
      },
    },

    // A registered approver signs a deployment. Sig is over (deployment.id, prev.actionCount).
    approveDeployment: {
      privateInputs: [SelfProof, UInt64, UInt64, Signature],
      async method(
        prev: SelfProof<undefined, ChainState>,
        approverIdx: UInt64,
        deploymentIdx: UInt64,
        sig: Signature
      ): Promise<{ publicOutput: ChainState }> {
        prev.verify();
        const s = prev.publicOutput;
        s.genesis.assertEquals(GENESIS_SENTINEL, "bad genesis");

        approverIdx.assertLessThan(s.approverCount, "approver oob");
        deploymentIdx.assertLessThan(s.deploymentCount, "deployment oob");

        const approver = getAt(s.approvers, approverIdx, PubKeyType, PublicKey.empty());
        const target = getAt(s.deployments, deploymentIdx, DeploymentType, Deployment.empty());

        // Verify signature
        const msg = [target.id, ...s.actionCount.toFields()];
        sig.verify(approver, msg).assertTrue("bad approver sig");

        // Check capacity
        target.approvalCount.assertLessThan(UInt64.from(MAX_APPROVALS_PER_DEPLOYMENT), "approval capacity");

        // Reject duplicate approval from same approver
        let alreadyApproved: Bool = Bool(false);
        for (let i = 0; i < MAX_APPROVALS_PER_DEPLOYMENT; i++) {
          alreadyApproved = alreadyApproved.or(pubkeyEquals(target.approvals[i], approver));
        }
        alreadyApproved.assertFalse("already approved");

        const newApprovals = setAt(target.approvals, target.approvalCount, approver, PubKeyType);

        const updated: Deployment = new Deployment({
          id: target.id,
          commit: target.commit,
          imageDigest: target.imageDigest,
          description: target.description,
          createdAtAction: target.createdAtAction,
          approvals: newApprovals,
          approvalCount: target.approvalCount.add(UInt64.one),
        });

        const newDeployments = setAt(s.deployments, deploymentIdx, updated, DeploymentType);

        const next: ChainState = new ChainState({
          genesis: s.genesis,
          actionCount: s.actionCount.add(UInt64.one),
          approvers: s.approvers,
          approverCount: s.approverCount,
          deployments: newDeployments,
          deploymentCount: s.deploymentCount,
        });
        return { publicOutput: next };
      },
    },
  },
});

export class DeploymentProof extends ZkProgram.Proof(DeploymentChain) {}

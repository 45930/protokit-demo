import { Field, PublicKey, Struct, UInt64, Provable, Poseidon } from "o1js";
import { MAX_APPROVERS, MAX_DEPLOYMENTS, MAX_APPROVALS_PER_DEPLOYMENT } from "./constants";

// A deployment record: opaque hashes of git commit + image digest + description.
// In a real system these would be verified upstream. Here they're whatever the operator types.
export class Deployment extends Struct({
  id: Field,                // poseidon(commit, imageDigest, description, createdAtAction)
  commit: Field,            // first 31 bytes of git SHA, packed
  imageDigest: Field,       // first 31 bytes of image SHA-256, packed
  description: Field,       // poseidon hash of free-text description
  createdAtAction: UInt64,  // action count at the moment of submission
  approvals: Provable.Array(PublicKey, MAX_APPROVALS_PER_DEPLOYMENT),
  approvalCount: UInt64,
}) {
  static empty(): Deployment {
    return new Deployment({
      id: Field(0),
      commit: Field(0),
      imageDigest: Field(0),
      description: Field(0),
      createdAtAction: UInt64.zero,
      approvals: Array.from({ length: MAX_APPROVALS_PER_DEPLOYMENT }, () => PublicKey.empty()),
      approvalCount: UInt64.zero,
    });
  }
}

// The chain state, captured in the proof's public output.
// Verifier reads this directly: no off-band state needed.
export class ChainState extends Struct({
  genesis: Field,
  actionCount: UInt64,
  approvers: Provable.Array(PublicKey, MAX_APPROVERS),
  approverCount: UInt64,
  deployments: Provable.Array(Deployment, MAX_DEPLOYMENTS),
  deploymentCount: UInt64,
}) {
  hash(): Field {
    // Stable digest of the state, useful for logging / external attestation.
    const fields: Field[] = [
      this.genesis,
      ...this.actionCount.toFields(),
      this.approverCount.toFields()[0],
      this.deploymentCount.toFields()[0],
    ];
    for (const a of this.approvers) fields.push(...a.toFields());
    for (const d of this.deployments) {
      fields.push(d.id, d.commit, d.imageDigest, d.description, ...d.createdAtAction.toFields(), ...d.approvalCount.toFields());
      for (const ap of d.approvals) fields.push(...ap.toFields());
    }
    return Poseidon.hash(fields);
  }
}

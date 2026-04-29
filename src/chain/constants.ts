import { Field, Poseidon } from "o1js";

// Genesis sentinel: every proof carries this in its public output. Verifier
// checks the value matches the published constant. Diverging genesis ⇒ different chain.
export const GENESIS_LABEL = "zk-gated-demo:deployment-chain:v1";

// Pack the label bytes into Field elements (31 bytes each) and hash.
function labelToFields(s: string): Field[] {
  const bytes = new TextEncoder().encode(s);
  const out: Field[] = [];
  for (let i = 0; i < bytes.length; i += 31) {
    let acc = 0n;
    for (let j = 0; j < 31 && i + j < bytes.length; j++) {
      acc |= BigInt(bytes[i + j]) << BigInt(8 * j);
    }
    out.push(Field(acc));
  }
  return out;
}

export const GENESIS_SENTINEL: Field = Poseidon.hash(labelToFields(GENESIS_LABEL));

// Sizes for in-circuit fixed arrays. Bumping these increases compile + prove time.
export const MAX_APPROVERS = 4;
export const MAX_DEPLOYMENTS = 8;
export const MAX_APPROVALS_PER_DEPLOYMENT = MAX_APPROVERS;

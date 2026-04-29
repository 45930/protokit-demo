import { Field, PrivateKey, PublicKey, Signature, UInt64, Poseidon } from "o1js";

// Helpers shared by client + verifier so message construction can't drift.
export function packAscii(s: string, maxLen: number = 31): Field {
  const bytes = new TextEncoder().encode(s).slice(0, maxLen);
  let acc = 0n;
  for (let i = 0; i < bytes.length; i++) acc |= BigInt(bytes[i]) << BigInt(8 * i);
  return Field(acc);
}

export function hashAscii(s: string): Field {
  // Hash full string in 31-byte chunks
  const bytes = new TextEncoder().encode(s);
  const fields: Field[] = [];
  for (let i = 0; i < bytes.length; i += 31) {
    let acc = 0n;
    for (let j = 0; j < 31 && i + j < bytes.length; j++) {
      acc |= BigInt(bytes[i + j]) << BigInt(8 * j);
    }
    fields.push(Field(acc));
  }
  if (fields.length === 0) fields.push(Field(0));
  return Poseidon.hash(fields);
}

export function deploymentId(commit: Field, imageDigest: Field, description: Field, createdAtAction: UInt64): Field {
  return Poseidon.hash([commit, imageDigest, description, ...createdAtAction.toFields()]);
}

export function adminMessage(approver: PublicKey, prevActionCount: UInt64): Field[] {
  return [...approver.toFields(), ...prevActionCount.toFields()];
}

export function approvalMessage(deploymentId: Field, prevActionCount: UInt64): Field[] {
  return [deploymentId, ...prevActionCount.toFields()];
}

export function signApproval(sk: PrivateKey, depId: Field, prevActionCount: UInt64): Signature {
  return Signature.create(sk, approvalMessage(depId, prevActionCount));
}

export function signAdminAdd(sk: PrivateKey, approver: PublicKey, prevActionCount: UInt64): Signature {
  return Signature.create(sk, adminMessage(approver, prevActionCount));
}

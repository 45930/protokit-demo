#!/usr/bin/env tsx
/**
 * Standalone CLI verifier — same logic as the /verify page, no browser.
 *   tsx scripts/verify.ts path/to/certificate.json
 *
 * Reads the precompiled verification key from public/vk.json (run
 * `npm run gen-vk` to regenerate). NEXT_PUBLIC_ADMIN_PUBKEY must match
 * whatever was baked into the vk at compile time, otherwise verify() fails.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Field, verify, VerificationKey } from "o1js";
import { DeploymentProof, ADMIN_PUBKEY } from "../src/chain/program.js";
import { GENESIS_SENTINEL, GENESIS_LABEL } from "../src/chain/constants.js";
import { checkViewBinding } from "../src/lib/verify.js";

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), "..");

async function main() {
  const certPath = process.argv[2];
  if (!certPath) { console.error("usage: tsx scripts/verify.ts <certificate.json>"); process.exit(1); }

  const cert = JSON.parse(fs.readFileSync(certPath, "utf8"));
  console.log(`label:    ${GENESIS_LABEL}`);
  console.log(`genesis:  ${GENESIS_SENTINEL.toString()}`);
  console.log(`admin pk: ${ADMIN_PUBKEY.toBase58()}`);

  const vkPath = path.join(repoRoot, "public", "vk.json");
  if (!fs.existsSync(vkPath)) {
    console.error(`vk.json missing at ${vkPath}. Run \`npm run gen-vk\` first.`);
    process.exit(1);
  }
  const vkJson = JSON.parse(fs.readFileSync(vkPath, "utf8"));
  if (vkJson.adminPubkey !== ADMIN_PUBKEY.toBase58()) {
    console.error(`vk.json admin ${vkJson.adminPubkey} ≠ env admin ${ADMIN_PUBKEY.toBase58()}. Re-run gen-vk.`);
    process.exit(1);
  }
  const vk = new VerificationKey({ data: vkJson.data, hash: Field(vkJson.hash) });

  const proof = await DeploymentProof.fromJSON(cert.proof);
  const t = Date.now();
  const ok = await verify(proof, vk);
  console.log(`verify: ${ok ? "✓ ok" : "✗ FAIL"} (${Date.now() - t}ms)`);

  if (!ok) process.exit(2);
  if (proof.publicOutput.genesis.toString() !== GENESIS_SENTINEL.toString()) {
    console.error("✗ genesis mismatch — different chain");
    process.exit(3);
  }

  console.log(`actionCount: ${proof.publicOutput.actionCount.toString()}`);
  console.log(`deployment:  #${cert.view.deploymentIndex}`);

  const issues = checkViewBinding(cert, proof.publicOutput);
  if (issues.length === 0) {
    console.log("view binding: ✓ deployment fields hash to the on-chain commitments");
  } else {
    console.log(`view binding: ✗ ${issues.length} field(s) FORGED — display does not match proof`);
    for (const i of issues) {
      console.log(`  [FORGED] ${i.field}: ${i.detail}`);
    }
    process.exit(4);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

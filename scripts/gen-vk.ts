#!/usr/bin/env tsx
/**
 * Compile DeploymentChain once and serialize the verification key to
 * public/vk.json. The verifier (browser /verify and the CLI) reads the file
 * directly and skips compile entirely — verifying needs vk + proof, not the
 * 500MB of prover keys we used to ship.
 *
 * The local .cache dir is reused across runs so re-running this script is
 * fast (~3s) instead of recompiling the circuit from scratch (~25s).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Cache } from "o1js";
import { DeploymentChain, ADMIN_PUBKEY } from "../src/chain/program.js";

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), "..");
const localCacheDir = path.join(repoRoot, ".cache");
const outPath = path.join(repoRoot, "public", "vk.json");

async function main() {
  const o1jsPkg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "node_modules", "o1js", "package.json"), "utf8")
  );
  const o1jsVersion: string = o1jsPkg.version;

  console.log(`gen-vk: admin pubkey ${ADMIN_PUBKEY.toBase58()}`);
  console.log(`gen-vk: o1js ${o1jsVersion}`);
  console.log(`gen-vk: local cache ${localCacheDir}`);

  fs.mkdirSync(localCacheDir, { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const t0 = Date.now();
  const { verificationKey } = await DeploymentChain.compile({ cache: Cache.FileSystem(localCacheDir) });
  console.log(`gen-vk: compiled in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const payload = {
    o1jsVersion,
    programName: "DeploymentChain",
    adminPubkey: ADMIN_PUBKEY.toBase58(),
    generatedAt: new Date().toISOString(),
    data: verificationKey.data,
    hash: verificationKey.hash.toString(),
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  const bytes = fs.statSync(outPath).size;
  console.log(`gen-vk: wrote ${outPath} (${bytes.toLocaleString()} bytes)`);
}

main().catch((e) => { console.error(e); process.exit(1); });

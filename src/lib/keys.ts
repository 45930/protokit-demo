import { PrivateKey, PublicKey } from "o1js";
import demoKeys from "../../tests/fixtures/keys.json";

const STORE_KEY = "zk-gated-demo:keys:v1";

// The admin SK that pairs with NEXT_PUBLIC_ADMIN_PUBKEY is bundled into the
// client. That's fine — the demo's threat model treats the admin as a public
// shared identity; a real deployment would bake an isolated pubkey and hold
// the SK in hardware.
export const DEMO_KEYS: KeyStore = {
  admin: { label: demoKeys.admin.label, pkBase58: demoKeys.admin.pk, skBase58: demoKeys.admin.sk },
  approvers: demoKeys.approvers.map((a) => ({
    label: a.label, pkBase58: a.pk, skBase58: a.sk,
  })),
};

export interface NamedKey {
  label: string;
  pkBase58: string;     // public key
  skBase58: string;     // private key — demo only, in plain localStorage
}

export interface KeyStore {
  admin: NamedKey | null;
  approvers: NamedKey[];
}

export function loadKeys(): KeyStore {
  if (typeof window === "undefined") return { admin: null, approvers: [] };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { admin: null, approvers: [] };
    return JSON.parse(raw);
  } catch {
    return { admin: null, approvers: [] };
  }
}

export function saveKeys(s: KeyStore) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORE_KEY, JSON.stringify(s));
}

export function generateNamed(label: string): NamedKey {
  const sk = PrivateKey.random();
  return { label, pkBase58: sk.toPublicKey().toBase58(), skBase58: sk.toBase58() };
}

// Returns the current keystore, seeding the bundled demo keys on first visit
// (no admin in localStorage) OR auto-recovering when an existing admin
// pubkey doesn't match the build-time baked one. The mismatch case can happen
// to users who used the old "generate admin key" path before the env-baked
// admin landed — without auto-recover, they'd get a compile error every time.
export function loadOrSeedKeys(): KeyStore {
  const existing = loadKeys();
  const expectedAdminPk = DEMO_KEYS.admin!.pkBase58;
  if (existing.admin && existing.admin.pkBase58 === expectedAdminPk) {
    return existing;
  }
  saveKeys(DEMO_KEYS);
  return DEMO_KEYS;
}

export function getPK(k: NamedKey): PublicKey { return PublicKey.fromBase58(k.pkBase58); }
export function getSK(k: NamedKey): PrivateKey { return PrivateKey.fromBase58(k.skBase58); }

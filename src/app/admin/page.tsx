"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { GenesisBanner } from "@/components/Genesis";
import { generateNamed, KeyStore, loadKeys, saveKeys, NamedKey } from "@/lib/keys";
import { ADMIN_PUBKEY } from "@/chain/program";
import demoKeys from "../../../tests/fixtures/keys.json";

export default function AdminPage() {
  const [keys, setKeys] = useState<KeyStore>({ admin: null, approvers: [] });
  const [newLabel, setNewLabel] = useState("");

  useEffect(() => { setKeys(loadKeys()); }, []);
  function persist(next: KeyStore) { setKeys(next); saveKeys(next); }

  const bakedAdmin = ADMIN_PUBKEY.toBase58();
  const adminMatchesBaked = keys.admin?.pkBase58 === bakedAdmin;
  const generatedDoesntMatch = keys.admin && !adminMatchesBaked;

  function loadDemoKeys() {
    const next: KeyStore = {
      admin: { label: demoKeys.admin.label, pkBase58: demoKeys.admin.pk, skBase58: demoKeys.admin.sk },
      approvers: demoKeys.approvers.map((a) => ({
        label: a.label, pkBase58: a.pk, skBase58: a.sk,
      })) as NamedKey[],
    };
    persist(next);
  }

  return (
    <div className="space-y-6">
      <GenesisBanner />

      <section className="border border-neutral-800 rounded-md p-3" data-testid="baked-admin">
        <div className="text-xs text-neutral-500">circuit baked admin (NEXT_PUBLIC_ADMIN_PUBKEY)</div>
        <div className="mono text-xs break-all text-neutral-300">{bakedAdmin}</div>
        <div className="text-xs text-neutral-500 mt-2">
          The operator&apos;s admin keypair must match this pubkey, or compile will refuse.
        </div>
      </section>

      <section>
        <div className="flex justify-between items-baseline mb-2">
          <h2 className="text-lg font-semibold">Demo keys</h2>
          <button
            data-testid="load-demo-keys"
            onClick={loadDemoKeys}
            className="px-3 py-1 text-sm border border-emerald-700 rounded hover:bg-emerald-900/30"
          >
            load demo keys (admin + alice + bob)
          </button>
        </div>
        <p className="text-sm text-neutral-400">
          Loads a deterministic keypair set whose admin pubkey matches the baked one above.
          For the interactive demo, this is the fast path.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-2">Admin key</h2>
        <p className="text-sm text-neutral-400 mb-3">
          The admin signature gates approver registration. The admin&apos;s pubkey is baked into the
          ZkProgram at build time — generating a fresh admin here will mismatch and the operator
          will refuse to compile.
        </p>
        {keys.admin ? (
          <div className="border border-neutral-800 rounded p-3" data-testid="admin-key">
            <div className="text-xs text-neutral-500">label</div>
            <div className="text-sm">{keys.admin.label}</div>
            <div className="text-xs text-neutral-500 mt-2">public key</div>
            <div className="mono text-xs break-all">{keys.admin.pkBase58}</div>
            {generatedDoesntMatch && (
              <div className="mt-2 text-xs text-amber-400" data-testid="admin-mismatch">
                ⚠ does not match baked admin — operator will fail to compile
              </div>
            )}
            {adminMatchesBaked && (
              <div className="mt-2 text-xs text-emerald-400">✓ matches baked admin</div>
            )}
            <button
              data-testid="forget-admin"
              className="mt-3 text-xs text-red-400"
              onClick={() => persist({ ...keys, admin: null })}
            >
              forget admin key
            </button>
          </div>
        ) : (
          <button
            data-testid="generate-admin"
            className="px-3 py-2 text-sm border border-neutral-700 rounded hover:bg-neutral-900"
            onClick={() => persist({ ...keys, admin: generateNamed("admin") })}
          >
            generate admin key (will mismatch)
          </button>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-2">Approvers ({keys.approvers.length})</h2>
        <div className="flex gap-2 mb-3">
          <input
            data-testid="approver-label"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder='label (e.g. "alice")'
            className="bg-neutral-900 border border-neutral-700 rounded px-2 py-1 text-sm flex-1"
          />
          <button
            data-testid="generate-approver"
            disabled={!newLabel.trim()}
            className="px-3 py-1 text-sm border border-neutral-700 rounded hover:bg-neutral-900 disabled:opacity-50"
            onClick={() => {
              persist({ ...keys, approvers: [...keys.approvers, generateNamed(newLabel.trim())] });
              setNewLabel("");
            }}
          >
            generate
          </button>
        </div>
        <ul className="space-y-2" data-testid="approver-list">
          {keys.approvers.map((k, i) => (
            <li key={i} className="border border-neutral-800 rounded p-2" data-testid={`approver-${i}`}>
              <div className="flex items-baseline gap-3">
                <span className="text-sm font-medium">{k.label}</span>
                <span className="text-xs text-neutral-500">[{i}]</span>
                <button
                  className="ml-auto text-xs text-red-400"
                  onClick={() => persist({ ...keys, approvers: keys.approvers.filter((_, j) => j !== i) })}
                >remove</button>
              </div>
              <div className="mono text-xs break-all text-neutral-300 mt-1">{k.pkBase58}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

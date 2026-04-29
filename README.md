# zk-gated-demo

Recursive proof of deployment authorization. Sovereign appchain mode (no Mina settlement). Built to argue that protokit-style state machines can produce a single, portable Pickles proof of the *entire* history — `0 → s` — and that an offline verifier can consume it without contacting any chain.

## Talk track

1. **Show the genesis banner.** The sentinel is hard-coded; the verifier rejects anything that doesn't match.
2. **Compile circuit.** ZkProgram with four recursive methods.
3. **Action 0 — genesis.** Empty state, proven.
4. **Add three approvers.** `alice`, `bob`, `carol`. Admin signs each registration.
5. **Submit a fake Mina deploy.** Git commit, image digest, description.
6. **Approve with `alice` and `bob`.** Each call extends the recursive proof.
7. **Download certificate.** Open the JSON; show `meta.actionCount = 6`, the embedded proof, and the readable view of approvers + deployment.
8. **Switch to /verify.** Upload the certificate. The page compiles the verifier, calls `verify(proof, vk)`, then surfaces the publicOutput. Crucially, it shows `0 → s` is what the proof claims, not `Sₙ → Sₙ₊₁`.
9. **Tamper test.** Edit `cert.meta.genesis` to a wrong value, re-upload — verifier rejects on the genesis check. Edit a deployment field in `view` — verifier still passes the proof but the displayed view is now inconsistent with what the verifier could re-derive (next iteration: re-derive view hashes from the proof).

## Layout

- `src/chain/` — ZkProgram, state types, helpers, signing
- `src/lib/` — orchestrator, key store, serializer, verifier
- `src/app/` — Operator (`/`), Admin (`/admin`), Verifier (`/verify`), How-it-works (`/how-it-works`)
- `scripts/verify.ts` — CLI verifier, same logic as the `/verify` page

## Running

```bash
npm install
npm run dev          # Next.js on :3000
npm run verify path/to/certificate.json
```

First compile in the browser is slow (~30–90s). Subsequent operations reuse the compiled keys until refresh.

## Known limitations (v1, intentional)

- In-browser proving on the main thread; UI freezes during prove. Web Worker upgrade is straightforward.
- Admin pubkey is a circuit constant set at compile time; rotating means recompile.
- Fixed-size approver/deployment arrays (4 / 8). Bumping = bigger circuit.
- No persistence: refresh resets the chain. The exported certificate is the only way to "save" state.
- Clear-text deployment fields (commit, image digest, description) only persist for as long as the operator session lives. The chain only stores hashes; the certificate's `view` block ships the clear text alongside the proof.

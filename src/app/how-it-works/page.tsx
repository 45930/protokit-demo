"use client";
export const dynamic = "force-dynamic";
import { GENESIS_LABEL, GENESIS_SENTINEL } from "@/chain/constants";

export default function HowItWorks() {
  return (
    <article className="prose prose-invert max-w-none text-sm space-y-4">
      <h1 className="text-xl font-semibold">How this demo works</h1>

      <section>
        <h2 className="text-lg font-semibold mt-2">The claim</h2>
        <p>Every proof exported from this app says, in one shot:</p>
        <ol className="list-decimal pl-6 space-y-1">
          <li>The state hash is <code>s</code>.</li>
          <li><code>s</code> is reached by a valid sequence of transitions from the canonical genesis (action 0).</li>
          <li>The set of signatures included in <code>s</code> is exactly what the proof discloses — nothing hidden.</li>
        </ol>
        <p>That third point is the deliberate choice that makes the demo concrete: the certificate is auditable. The verifier displays each approver pubkey and which deployment they signed.</p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">The genesis sentinel</h2>
        <p>The empty initial state is fixed:</p>
        <pre className="text-xs bg-neutral-900 border border-neutral-800 rounded p-2 overflow-x-auto">{`label    = "${GENESIS_LABEL}"
sentinel = ${GENESIS_SENTINEL.toString()}`}</pre>
        <p>Every method asserts <code>publicOutput.genesis = sentinel</code>. The verifier rejects any proof whose genesis differs, so a fork running its own genesis can&apos;t be passed off as canonical.</p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">0 → s, not Sₙ → Sₙ₊₁</h2>
        <p>
          Every action is implemented as a <code>ZkProgram</code> method that takes
          <code> SelfProof&lt;_, ChainState&gt;</code> as a private input and returns the new state.
          The proof recurses: the new proof verifies the previous proof inside its own circuit.
        </p>
        <p>
          The exported proof at action <code>n</code> is therefore a single Pickles proof that, when verified, witnesses the full chain
          <code> 0 → 1 → 2 → … → n</code>. There is no &quot;trust in the previous block&quot; — the previous block&apos;s validity is part of this block&apos;s circuit.
        </p>
        <p>
          This is exactly what protokit does internally for its block proofs in
          sovereign appchain mode (no Mina settlement). The demo is a hand-rolled, minimal version of the same pattern,
          chosen so the recursive shape is visible in code.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">What&apos;s in the certificate JSON</h2>
        <ul className="list-disc pl-6">
          <li><code>meta</code> — label, genesis, action count, timestamps. Quick visual checks for humans.</li>
          <li><code>proof</code> — the Pickles proof + public output, serialized via <code>proof.toJSON()</code>.</li>
          <li><code>view</code> — clear-text approver labels, commit SHAs, image digests, descriptions.
              These match the hashes inside the proof; the verifier could re-derive them.
              The chain itself only stores the hashes.</li>
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold">What&apos;s NOT here (intentional, for v1)</h2>
        <ul className="list-disc pl-6">
          <li>No Mina settlement. The proof is consumed offline; nothing is posted to any chain.</li>
          <li>No real identity issuer. Approvers are app-managed keypairs; production binds these to zkPassport / zkEmail / Self.</li>
          <li>No protokit runtime modules. We use raw o1js <code>ZkProgram</code> for clarity. The same recursion is what protokit&apos;s sequencer produces under the hood.</li>
          <li>No persistent storage of the proof. State + clear deployment text live in browser memory; refresh resets the chain. Re-exporting any time gives you the canonical 0 → s certificate.</li>
        </ul>
      </section>
    </article>
  );
}

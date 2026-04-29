import { PrivateKey } from "o1js";

// One-shot generator for demo / fixture keys. Run once, commit the output to
// .env.example and tests/fixtures/keys.json. Re-running rotates the demo keys
// and invalidates the precompile cache.
function gen(label: string) {
  const sk = PrivateKey.random();
  return { label, sk: sk.toBase58(), pk: sk.toPublicKey().toBase58() };
}

console.log(JSON.stringify({
  admin: gen("admin"),
  approvers: [gen("alice"), gen("bob")],
}, null, 2));

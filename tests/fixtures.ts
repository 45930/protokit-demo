import { test as base } from "@playwright/test";
import keys from "./fixtures/keys.json" with { type: "json" };

// "Preseeded" fixture: addInitScript runs before any page script, so the
// operator/admin pages will pick up the demo keys when they call loadKeys()
// in their useEffect. Avoids regenerating keys via the UI in every test, and
// guarantees the admin pubkey matches the vk-baked admin.
export const STORE_KEY = "zk-gated-demo:keys:v1";

export const PRESEED = {
  admin: { label: keys.admin.label, pkBase58: keys.admin.pk, skBase58: keys.admin.sk },
  approvers: keys.approvers.map((a) => ({
    label: a.label, pkBase58: a.pk, skBase58: a.sk,
  })),
};

export const test = base.extend<{ preseededKeys: void }>({
  preseededKeys: [
    async ({ context }, use) => {
      await context.addInitScript(
        ({ key, value }) => {
          window.localStorage.setItem(key, value);
        },
        { key: STORE_KEY, value: JSON.stringify(PRESEED) },
      );
      await use();
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";

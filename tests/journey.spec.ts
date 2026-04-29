import { test, expect } from "@playwright/test";

// Tests the user journey we previously didn't cover: visit /admin, load demo
// keys, then visit / (operator). Confirms the UX makes the on-chain
// registration step obvious — local approvers in localStorage are NOT the
// same as registered-on-chain approvers, and the dropdown is correctly empty
// until addApprover is called. This was the source of the "approvers don't
// show up in the dropdown" report on Railway.

test.describe("user journey: /admin → / without preseed", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.removeItem("zk-gated-demo:keys:v1"));
  });

  test("loading demo keys does NOT register them on-chain — guidance must say so", async ({ page }) => {
    await page.goto("/admin");
    await page.getByTestId("load-demo-keys").click();
    await expect(page.getByTestId("approver-0")).toBeVisible();

    await page.goto("/");

    // Local approvers should be visible as add-approver buttons.
    await expect(page.getByTestId("add-approver-alice")).toBeVisible();
    await expect(page.getByTestId("add-approver-bob")).toBeVisible();

    // The approve dropdown is correctly empty (no on-chain approvers yet).
    await expect(page.getByTestId("approver-select")).toContainText("no approvers registered");
    await expect(page.getByTestId("approve-button")).toBeDisabled();

    // The hint must mention the local approvers by name AND tell the user
    // exactly what to do next. Without this, users (per Railway report) load
    // demo keys, look at the empty dropdown, and assume the demo is broken.
    const hint = page.getByTestId("register-approver-hint");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("alice");
    await expect(hint).toContainText("bob");
    await expect(hint).toContainText("Add approver");
  });

  test("auto-recover: stale mismatched admin gets re-seeded with demo keys", async ({ page }) => {
    // Plant a stale admin (what the old "generate admin key" path would've
    // produced, before the env-baked admin landed).
    await page.addInitScript(() => {
      window.localStorage.setItem("zk-gated-demo:keys:v1", JSON.stringify({
        admin: {
          label: "stale-admin",
          pkBase58: "B62qqtnrNmKQaQeGp8PiSkzESEpj1sp5zGPBxYgHD7c6z9hooyjhpgU",
          skBase58: "EKE71QUEKLYsuRFvWtb56KMZH3YqXGVDvW4iy5T9KqWb9V8q3aEm",
        },
        approvers: [],
      }));
    });

    await page.goto("/");
    // After loadOrSeedKeys runs, the stale admin should have been replaced
    // with the demo admin (which matches the baked one).
    await expect(page.getByTestId("add-approver-alice")).toBeVisible({ timeout: 5_000 });

    const stored = await page.evaluate(() => window.localStorage.getItem("zk-gated-demo:keys:v1"));
    const parsed = JSON.parse(stored!);
    expect(parsed.admin.pkBase58).toBe("B62qjDfRXny88AAkgYYbFpwkYyLLYJMp9Pnv1fpUEnAUeKozh3CqZV6");
  });
});

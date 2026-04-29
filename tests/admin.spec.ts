import { test, expect } from "@playwright/test";
import { STORE_KEY } from "./fixtures";

// /admin in isolation: no preseed, just exercise the UI controls. This file
// does NOT import from ./fixtures (we want a clean localStorage), so we
// reset the store explicitly and use the bare @playwright/test.

test.describe("admin page", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.removeItem(key), STORE_KEY);
  });

  test("shows the baked admin pubkey", async ({ page }) => {
    await page.goto("/admin");
    const baked = page.getByTestId("baked-admin");
    await expect(baked).toBeVisible();
    await expect(baked).toContainText("B62q"); // base58 prefix of every Mina pubkey
  });

  test("load demo keys populates admin + 2 approvers", async ({ page }) => {
    await page.goto("/admin");
    await page.getByTestId("load-demo-keys").click();

    await expect(page.getByTestId("admin-key")).toBeVisible();
    await expect(page.getByTestId("approver-0")).toBeVisible();
    await expect(page.getByTestId("approver-1")).toBeVisible();

    // Confirm localStorage actually has them.
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), STORE_KEY);
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored!);
    expect(parsed.admin.label).toBe("admin");
    expect(parsed.approvers).toHaveLength(2);
    expect(parsed.approvers[0].label).toBe("alice");
    expect(parsed.approvers[1].label).toBe("bob");
  });

  test("manual approver generation flow", async ({ page }) => {
    await page.goto("/admin");
    await page.getByTestId("load-demo-keys").click(); // admin in place

    await page.getByTestId("approver-label").fill("carol");
    await page.getByTestId("generate-approver").click();
    await expect(page.getByTestId("approver-2")).toBeVisible();
    await expect(page.getByTestId("approver-2")).toContainText("carol");
  });

  test("freshly-generated admin flags as mismatch", async ({ page }) => {
    await page.goto("/admin");
    // Fresh random admin will not match the baked one.
    await page.getByTestId("generate-admin").click();
    await expect(page.getByTestId("admin-mismatch")).toBeVisible();
  });
});

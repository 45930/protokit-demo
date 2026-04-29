import { test, expect } from "./fixtures";
import {
  assertCrossOriginIsolated,
  compile,
  clickAndWaitForProve,
  downloadCertificate,
  tamperedCertPath,
  uploadCertificate,
} from "./helpers";
import fs from "node:fs";
import path from "node:path";

// Single sequential file: tests share state, with the full flow producing the
// certificate that downstream cases verify. Splitting these into independent
// tests would mean re-running the whole prove sequence (~2 minutes) per case.

test.describe.configure({ mode: "serial" });

const SHARED: { certJson?: any; certPath?: string } = {};

const COMMIT = "abc1234567890abc1234567890abc1234567890ab";
const IMAGE  = "sha256:fake000000000000000000000000000000fake0";
const DESC   = "production hotfix for billing rounding";

test("operator: full flow produces a 2-of-2 approved deployment", async ({ page }) => {
  // ~5 proves + one cold compile (no shipped cache). 5 minutes is generous.
  test.setTimeout(300_000);

  await page.goto("/");
  await assertCrossOriginIsolated(page);

  await test.step("compile", async () => {
    await compile(page);
  });

  await test.step("prove genesis", async () => {
    await clickAndWaitForProve(page, "genesis-button");
    // Genesis sets actionCount = 0; each subsequent method increments.
    await expect(page.getByTestId("state-action-count")).toHaveText("0");
  });

  await test.step("register alice + bob", async () => {
    await clickAndWaitForProve(page, "add-approver-alice");
    await clickAndWaitForProve(page, "add-approver-bob");
    await expect(page.getByTestId("state-approver-count")).toContainText("Approvers (2)");
  });

  await test.step("submit deployment", async () => {
    await page.getByTestId("submit-input-commit").fill(COMMIT);
    await page.getByTestId("submit-input-image").fill(IMAGE);
    await page.getByTestId("submit-input-description").fill(DESC);
    await clickAndWaitForProve(page, "submit-button");
    await expect(page.getByTestId("state-deployment-count")).toContainText("Deployments (1)");
  });

  await test.step("approve with alice", async () => {
    // approver-select default is alice (chainIdx 0)
    await clickAndWaitForProve(page, "approve-button");
    await expect(page.getByTestId("state-deployment-0-approval-count")).toHaveText("1");
  });

  await test.step("approve with bob", async () => {
    await page.getByTestId("approver-select").selectOption({ index: 1 });
    await clickAndWaitForProve(page, "approve-button");
    await expect(page.getByTestId("state-deployment-0-approval-count")).toHaveText("2");
  });

  await test.step("action log captures all 6 actions", async () => {
    // genesis + addApprover×2 + submitDeployment + approveDeployment×2 = 6
    const rows = page.locator('[data-testid="action-log-row"]');
    await expect(rows).toHaveCount(6);
  });

  await test.step("action count after 5 non-genesis actions is 5", async () => {
    await expect(page.getByTestId("state-action-count")).toHaveText("5");
  });

  await test.step("export certificate", async () => {
    // Default selected deployment is #0 — the only one we submitted.
    const { json, path: certPath } = await downloadCertificate(page);
    expect(json.meta.actionCount).toBe("5");
    expect(json.view.deploymentIndex).toBe(0);
    expect(json.view.deployment.approvalCount).toBe("2");
    expect(json.view.deployment.approvers).toHaveLength(2);
    expect(json.view.deployment.descriptionDisplay).toBe(DESC);
    expect(json.view.deployment.commitDisplay).toBe(COMMIT);
    SHARED.certJson = json;
    SHARED.certPath = certPath;

    // Save a copy as the golden fixture for the smoke spec.
    const golden = path.join(process.cwd(), "tests/fixtures/golden-certificate.json");
    fs.writeFileSync(golden, JSON.stringify(json, null, 2));
  });
});

test("verifier: happy path on the just-exported certificate", async ({ page }) => {
  test.setTimeout(120_000);
  expect(SHARED.certPath, "previous test must have produced a certificate").toBeTruthy();

  await page.goto("/verify");
  await uploadCertificate(page, SHARED.certPath!);
  await expect(page.getByTestId("verify-status")).toHaveText("ok", { timeout: 90_000 });

  await expect(page.getByTestId("verify-proof-ok")).toBeVisible();
  await expect(page.getByTestId("verify-genesis-ok")).toBeVisible();
  await expect(page.getByTestId("verify-view-bound")).toBeVisible();
  await expect(page.getByTestId("verify-display-forged")).not.toBeVisible();
});

test("verifier: forged description triggers FORGED banner", async ({ page }) => {
  test.setTimeout(120_000);
  expect(SHARED.certJson, "previous test must have produced a certificate").toBeTruthy();

  const tampered = tamperedCertPath(SHARED.certJson, (c) => {
    c.view.deployment.descriptionDisplay = "MALICIOUS — approves prod deploy of evil-image";
  });

  await page.goto("/verify");
  await uploadCertificate(page, tampered);
  await expect(page.getByTestId("verify-status")).toHaveText("ok", { timeout: 90_000 });

  // Proof still verifies, but display is forged.
  await expect(page.getByTestId("verify-proof-ok")).toBeVisible();
  await expect(page.getByTestId("verify-display-forged")).toBeVisible();
  // The forged description row should carry the FORGED badge.
  const deploymentRow = page.getByTestId("verify-deployment");
  await expect(deploymentRow.getByTestId("binding-forged").first()).toBeVisible();
});

test("verifier: tampered meta.genesis surfaces as a binding mismatch", async ({ page }) => {
  test.setTimeout(120_000);
  expect(SHARED.certJson).toBeTruthy();

  const tampered = tamperedCertPath(SHARED.certJson, (c) => {
    c.meta.genesis = "0000000000000000000000000000000000000000000000000000000000000001";
  });

  await page.goto("/verify");
  await uploadCertificate(page, tampered);
  await expect(page.getByTestId("verify-status")).toHaveText("ok", { timeout: 90_000 });

  // The proof still verifies (its own publicOutput.genesis is unchanged), but
  // the cert's meta.genesis disagrees with the proof — surfaced as a meta
  // binding mismatch + display-forged top banner.
  await expect(page.getByTestId("verify-proof-ok")).toBeVisible();
  await expect(page.getByTestId("verify-display-forged")).toBeVisible();
});

test("regression: approver dropdown is empty before any approver is registered", async ({ page }) => {
  // This is the bug we hit last session: the dropdown listed every key in
  // localStorage, including keys not yet on-chain. Clicking approve threw
  // "approver oob" inside the circuit. Fix: dropdown is derived from on-chain
  // approver list. With no approvers registered, button should be disabled.
  test.setTimeout(120_000);

  await page.goto("/");
  await compile(page);
  await clickAndWaitForProve(page, "genesis-button");

  // Submit a deployment without registering approvers.
  await page.getByTestId("submit-input-commit").fill(COMMIT);
  await page.getByTestId("submit-input-image").fill(IMAGE);
  await page.getByTestId("submit-input-description").fill(DESC);
  await clickAndWaitForProve(page, "submit-button");

  // approve button must be disabled, and the select disabled too.
  await expect(page.getByTestId("approve-button")).toBeDisabled();
  await expect(page.getByTestId("approver-select")).toBeDisabled();
});

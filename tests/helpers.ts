import { Page, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// Sanity check that COOP/COEP are reaching the browser. Without this o1js will
// fail with cryptic WASM errors deep inside the prover.
export async function assertCrossOriginIsolated(page: Page) {
  const isolated = await page.evaluate(() => crossOriginIsolated);
  expect(
    isolated,
    "crossOriginIsolated must be true. Check next.config.mjs COOP/COEP headers and Chromium --enable-features=SharedArrayBuffer.",
  ).toBe(true);
}

// Wait for the operator's worker compile to finish. Compile auto-starts on
// page mount once the keystore loads, so we don't click the button — we just
// wait for the status to flip to "ready". ~30–90s on a cold load.
export async function compile(page: Page) {
  await expect(page.getByTestId("compile-status")).toHaveText("ready", { timeout: 180_000 });
}

// Click an action button, wait for the prove to round-trip back to idle.
// Uses the hidden prove-status sentinel which Zustand updates synchronously
// when the prove resolves.
export async function clickAndWaitForProve(page: Page, testId: string) {
  await page.getByTestId(testId).click();
  // First flip to "proving" — guards against a no-op click.
  await expect(page.getByTestId("prove-status")).toHaveText("proving", { timeout: 5_000 });
  // Then back to idle (or error). 90s budget per prove.
  await expect(page.getByTestId("prove-status")).toHaveText(/idle|error/, { timeout: 90_000 });
  // Fail loudly if the prove errored — easier to debug than a downstream assertion.
  const status = await page.getByTestId("prove-status").textContent();
  if (status === "error") {
    const err = await page.getByTestId("prove-error").textContent();
    throw new Error(`prove failed after clicking ${testId}: ${err}`);
  }
}

// Trigger the certificate download and return the parsed JSON.
export async function downloadCertificate(page: Page) {
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("download-button").click();
  const download = await downloadPromise;
  const tmp = path.join(os.tmpdir(), `cert-${Date.now()}.json`);
  await download.saveAs(tmp);
  const text = fs.readFileSync(tmp, "utf8");
  return { json: JSON.parse(text), path: tmp };
}

// Write a tampered certificate and return its path.
export function tamperedCertPath(original: object, mutate: (cert: any) => void): string {
  const cloned = JSON.parse(JSON.stringify(original));
  mutate(cloned);
  const out = path.join(os.tmpdir(), `cert-tampered-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(out, JSON.stringify(cloned, null, 2));
  return out;
}

export async function uploadCertificate(page: Page, certPath: string) {
  await page.getByTestId("verify-upload").setInputFiles(certPath);
}

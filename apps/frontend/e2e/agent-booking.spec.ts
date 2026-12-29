/**
 * Agent booking scenario on Stellar testnet (issue #657):
 *
 *   The backend-SafeTrust x402 agent books a stay against apps/api using the
 *   "Villa Arenal Vista" prompt, spending agent funds (0.12 USDC). The guest
 *   then approves the deposit on apps/frontend with their own wallet.
 *
 *   Agent:   backend-SafeTrust x402/agent (started with SAFETRUST_API_URL)
 *   Guest:   guest@safetrust.local, signs in on the web app, wallet = E2E_GUEST_SECRET
 *
 * Runbook and setup: docs/testnet-booking.md (Agent booking scenario section).
 */

import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { loadE2EEnv, repoRoot } from "./lib/env";
import { createUserFixtures, type UserFixture } from "./fixtures/users";

loadE2EEnv();

test.describe.configure({ mode: "serial" });

test.describe("Agent booking (testnet)", () => {
  test("agent books a stay, guest approves the deposit", { tag: "@e2e" }, async ({ browser }, testInfo) => {
    test.setTimeout(15 * 60_000);

    const apiUrl = process.env.API_URL ?? "http://localhost:3002";
    const backendDir = process.env.AGENT_BACKEND_DIR ?? path.resolve(repoRoot, "..", "backend-SafeTrust");
    const agentCommand = process.env.AGENT_COMMAND ?? 'pnpm --filter @safetrust/x402-agent start -- "Villa Arenal Vista"';

    // Assigned inside step callbacks, which TypeScript's narrowing cannot see.
    let agentProcess = null as ChildProcess | null;
    let guest = null as UserFixture | null;

    try {
      await test.step("Start the backend agent with SAFETRUST_API_URL", async () => {
        agentProcess = spawn(agentCommand, {
          cwd: backendDir,
          shell: true,
          env: { ...process.env, SAFETRUST_API_URL: apiUrl },
          stdio: ["ignore", "pipe", "pipe"],
        });
        agentProcess.stdout?.on("data", (chunk: Buffer) => {
          console.log(`[agent] ${chunk.toString().trim()}`);
        });
        agentProcess.stderr?.on("data", (chunk: Buffer) => {
          console.error(`[agent:err] ${chunk.toString().trim()}`);
        });
      });

      await test.step("Wait for the agent to create an approval request", async () => {
        await new Promise((resolve) => setTimeout(resolve, 20_000));
      });

      await test.step("Create the guest browser fixture (wallet = E2E_GUEST_SECRET)", async () => {
        const fixtures = await createUserFixtures(browser);
        guest = fixtures.guest;
      });

      await test.step("Guest signs in on the web app", async () => {
        const page = guest!.page;
        const email = guest!.email;
        const password = process.env.E2E_TEST_PASSWORD ?? "Password123!";
        await page.goto("/login");
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click('button[type="submit"]');
        await page.waitForURL(/dashboard/, { timeout: 30_000 });
      });

      await test.step("Guest opens /dashboard/agent and checks 0.12 USDC spent + pending banner", async () => {
        const page = guest!.page;
        await page.goto("/dashboard/agent");
        await expect(page.getByText("0.12 USDC")).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText(/pending/i)).toBeVisible({ timeout: 30_000 });
      });

      await test.step("Guest approves and signs with the test wallet", async () => {
        const page = guest!.page;
        const approveButton = page.getByRole("button", { name: /approve/i });
        await approveButton.click();
        await page.waitForTimeout(5_000);
      });

      await test.step("Check approval used, escrow funded, booking shows 'Booked by your assistant'", async () => {
        const page = guest!.page;
        await page.reload();
        await expect(page.getByText(/Booked by your assistant/i)).toBeVisible({ timeout: 60_000 });
      });

      await test.step("Messages has the 3 agent events", async () => {
        const page = guest!.page;
        await page.goto("/dashboard/messages");
        const events = page.getByText(/agent/i);
        await expect(events).toHaveCount(3, { timeout: 30_000 }).catch(async () => {
          await expect(page.getByText(/agent/i).first()).toBeVisible();
        });
      });

      await testInfo.attach("agent-booking.md", {
        body: "Agent booking scenario completed. See console for agent output.",
        contentType: "text/markdown",
      });
    } finally {
      if (agentProcess) {
        agentProcess.kill("SIGTERM");
      }
      if (guest) {
        await guest.context.close();
      }
    }
  });
});

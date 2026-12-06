import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:43124";
const customerId = "3e7894b2-ff19-4ddb-a2ce-bc017625a46e";
const otherId = "fad5613a-7f68-482f-9952-acdd14849eb0";
const customerPath = "/workspace/" + customerId + "/integrations";
const api = (id: string) => "/api/workspaces/" + id + "/integrations/preview";

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(process.env.TRACK_B_BROWSER_CANDIDATE !== "1", "Requires an isolated runner and compiled staging apps");

test("stage candidate signs in and isolates synthetic lifecycle and admin access", async ({ browser }) => {
  const module = fileURLToPath(new URL("../../backend/dist/track-b-stage/server.js", import.meta.url));
  // Keep the backend's Node ESM entry separate from the frontend test transformer.
  const { stageBackend, stagePortal } = await import(pathToFileURL(module).href);
  const passwords = Array.from({ length: 3 }, () => randomBytes(32).toString("base64url"));
  const backend = await stageBackend(passwords);
  const portal = await stagePortal(fileURLToPath(new URL("../dist", import.meta.url)));
  const customer = await browser.newPage();
  const admin = await browser.newPage();
  try {
    await backend.listen({ host: "127.0.0.1", port: 43125 });
    await portal.listen({ host: "127.0.0.1", port: 43124 });
    for (const page of [customer, admin]) {
      await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    }
    async function signIn(page: Page, path: string, email: string, password: string) {
      await page.goto(origin + path);
      await expect(page.getByRole("heading", { name: "Sign in to your account" })).toBeVisible();
      // Do not pass the ephemeral password as a traced Playwright action argument.
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password").evaluate((input, value) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, password);
      await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(origin + path);
    }

    const anonymous = await customer.request.post(origin + api(customerId), { data: { action: "connect" } });
    expect(anonymous.status()).toBe(401);
    const wrongOrigin = await customer.request.post(origin + api(customerId), {
      headers: { Origin: "https://foreign.example.test" }, data: { action: "connect" },
    });
    expect(wrongOrigin.status()).toBe(403);
    expect((await customer.request.get(origin + api(customerId))).status()).toBe(404);

    await signIn(customer, customerPath, "customer@stage.example.test", passwords[0]);
    const preview = customer.getByRole("region", { name: "Fixture onboarding preview" });
    const analytics = preview.getByRole("article").filter({ has: customer.getByRole("heading", { name: "Google Analytics 4" }) });
    await expect(customer.getByRole("button", { name: "Connect", exact: true }).first()).toBeDisabled();
    await analytics.getByRole("button", { name: "Connect preview", exact: true }).click();
    await expect(analytics.getByRole("status")).toHaveText("Authorization pending");
    await analytics.getByRole("button", { name: "Simulate sign-in and approve" }).click();
    await analytics.getByRole("checkbox", { name: "Synthetic GA4 property (property)" }).check();
    await analytics.getByRole("button", { name: "Save selected assets" }).click();
    await expect(analytics.getByRole("status")).toHaveText("Connected in preview");
    await analytics.getByRole("button", { name: "Simulate expiry" }).click();
    await expect(analytics.getByRole("status")).toHaveText("Credentials expired");
    await analytics.getByRole("button", { name: "Refresh preview credentials" }).click();
    await expect(analytics.getByRole("status")).toHaveText("Connected in preview");
    await analytics.getByRole("button", { name: "Disconnect preview" }).click();
    await expect(analytics.getByText("Preview revocation: confirmed")).toBeVisible();
    await analytics.getByRole("button", { name: "Reconnect preview" }).click();
    await expect(analytics.getByRole("status")).toHaveText("Authorization pending");
    await analytics.getByRole("button", { name: "Deny permissions" }).click();

    await customer.goto(origin + "/workspace/" + otherId + "/integrations");
    await expect(customer.getByRole("heading", { name: "Workspace unavailable" })).toBeVisible();
    await customer.goto(origin + "/admin/integrations");
    await expect(customer.getByRole("heading", { name: "Administrator access required" })).toBeVisible();
    await signIn(admin, "/admin/integrations", "admin@stage.example.test", passwords[2]);
    await expect(admin.getByRole("heading", { name: "Integration registry" })).toBeVisible();
    await expect(admin.getByRole("region", { name: "Fixture onboarding preview" })).toHaveCount(0);
  } finally {
    await Promise.all([customer.close(), admin.close()]);
    await portal.close();
    await backend.close();
  }
});

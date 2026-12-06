import { expect, test, type Page } from "@playwright/test";
import { cachedSession, mockServices, root } from "./fixtures";

const card = {
  id: "M04", name: "Google Analytics", description: "Review GA4 traffic.", setup: "Verify property access.",
  capabilities: [{ id: "analytics.report", label: "Report" }], providerPermissions: ["analytics.readonly"],
  onboarding: { level: 1, billingOwner: "customer", setupComplete: false },
  security: { supportAccess: "customer_authorization_required" },
};

const data = { integrations: [card], billing: [{ name: "Advertising spend", owner: "Customer’s ad account", usage: null }], preview: null };

async function services(page: Page, admin = false) {
  await mockServices(page, { admin });
  await cachedSession(page, admin);
}

test("customer navigation shows disabled live integration and ownership information", async ({ page }) => {
  await services(page);
  await page.route("**/api/workspaces/*/integrations", route => route.fulfill({ json: data }));
  await page.goto(root + "/dashboard");
  await page.getByRole("link", { name: "Integrations", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Manage integrations" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Google Analytics" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Billing ownership" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fixture onboarding preview" })).toHaveCount(0);
});

test("fixture onboarding submits a selected business asset and can disconnect", async ({ page }) => {
  await services(page);
  let stage = "disconnected";
  let revision = 0;
  let selected: string[] = [];
  const snapshot = () => ({ mode: "fixture", support: null, providers: [{ provider: "analytics", outcome: null,
    connection: revision ? { stage, revision, assets: [{ id: "properties/123", kind: "property", label: "Synthetic property" }],
      selected, scopes: [], expiresAt: null, audit: [], remoteRevocation: stage === "disconnected" ? "confirmed" : null } : null }] });
  await page.route("**/api/workspaces/*/integrations", route => route.fulfill({ json: { ...data, preview: snapshot() } }));
  await page.route("**/api/workspaces/*/integrations/preview", route => {
    const input = route.request().postDataJSON();
    expect(input.revision).toBe(revision);
    if (input.action === "connect") stage = "sign_in";
    if (input.action === "approve") stage = "select_assets";
    if (input.action === "select") { selected = input.assets; stage = "connected"; }
    if (input.action === "disconnect") { selected = []; stage = "disconnected"; }
    revision++;
    return route.fulfill({ json: { preview: snapshot() } });
  });
  await page.goto(root + "/integrations");
  const fixture = page.getByRole("region", { name: "Fixture onboarding preview" });
  await fixture.getByRole("button", { name: "Connect preview" }).click();
  await expect(fixture.getByText("Authorization pending")).toBeVisible();
  await fixture.getByRole("button", { name: "Simulate sign-in and approve" }).click();
  await fixture.getByRole("checkbox", { name: "Synthetic property (property)" }).check();
  await fixture.getByRole("button", { name: "Save selected assets" }).click();
  await expect(fixture.getByText("Connected in preview", { exact: true })).toBeVisible();
  expect(selected).toEqual(["properties/123"]);
  await fixture.getByRole("button", { name: "Disconnect preview" }).click();
  await expect(fixture.getByText("Preview revocation: confirmed")).toBeVisible();
});

test("administrator integration route renders registry without customer fixture data", async ({ page }) => {
  await services(page, true);
  await page.route("**/api/admin/integrations", route => route.fulfill({ json: data }));
  await page.goto("/admin");
  await page.getByRole("link", { name: "Integration registry" }).click();
  await expect(page.getByRole("heading", { name: "Provider integrations" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Integration registry" })).toBeVisible();
  await expect(page.getByText("Customer authorization required", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fixture onboarding preview" })).toHaveCount(0);
});

test("mobile fixture keeps provider settings and support consent inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await services(page);
  let revision = 0;
  let stage = "";
  const snapshot = () => ({ mode: "fixture", providers: [], support: stage ? {
    stage, revision, expiresAt: stage === "authorized" ? Date.now() + 900000 : null, audit: [],
  } : null });
  await page.route("**/api/workspaces/*/integrations", route => route.fulfill({ json: { ...data, preview: snapshot() } }));
  await page.route("**/api/workspaces/*/integrations/preview", route => {
    const input = route.request().postDataJSON();
    if (input.action === "request_support") stage = "requested";
    else {
      expect(input.revision).toBe(revision);
      stage = input.action === "authorize_support" ? "authorized" : "revoked";
    }
    revision++;
    return route.fulfill({ json: { preview: snapshot() } });
  });
  await page.goto(root + "/integrations");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeDisabled();
  const preview = page.getByRole("region", { name: "Fixture onboarding preview" });
  await preview.getByRole("button", { name: "Request preview support" }).click();
  await expect(preview.getByRole("status")).toContainText("requested");
  await preview.getByRole("button", { name: "Authorize 15-minute setup access" }).click();
  await expect(preview.getByRole("status")).toContainText("Access until");
  await preview.getByRole("button", { name: "Revoke preview support" }).click();
  await expect(preview.getByRole("status")).toContainText("revoked");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

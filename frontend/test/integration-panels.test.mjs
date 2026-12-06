import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../src/integrations/IntegrationPanels.tsx", import.meta.url), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const library = {};
new Function("require", "exports", js)(require, library);

const fixture = {
  id: "M03", name: "Google Business Profile", description: "Review locations.",
  setup: "Google API approval is required.", capabilities: [{ id: "business.locations", label: "Locations" }],
  providerPermissions: ["https://www.googleapis.com/auth/business.manage"],
  externalApproval: "required", connection: "disconnected", featureEnabled: false, lastVerifiedActivity: null,
};

test("customer panel presents required permission and coming-soon setup without active actions", () => {
  const page = renderToStaticMarkup(createElement(library.CustomerIntegrationPanel, { integrations: [fixture] }));
  assert.match(page, /Coming soon.*Disconnected/);
  assert.match(page, /Google API approval is required/);
  assert.match(page, /business\.manage/);
  assert.doesNotMatch(page, /<button|<form/);
});

test("admin panel shows disabled flags, unverified configuration and unavailable live evidence", () => {
  const page = renderToStaticMarkup(createElement(library.AdminIntegrationPanel, { integrations: [fixture] }));
  assert.match(page, /Feature flag<\/dt><dd>Disabled/);
  assert.match(page, /connection health<\/dt><dd>Unverified/);
  assert.match(page, /Live audit and usage<\/dt><dd>Unavailable/);
  assert.doesNotMatch(page, /<button|<form/);
});

test("connection and support actions stay disabled with onboarding metadata and unverified billing", () => {
  const planned = { ...fixture, id: "M02", onboarding: { level: 2, billingOwner: "unverified",
    supportRequest: "unavailable", setupComplete: false, selectedAssets: [], grantedScopes: [] },
    security: { credentialStorage: "offline_fixture", auditVisibility: "unavailable", supportAccess: "customer_authorization_required" } };
  const customer = renderToStaticMarkup(createElement(library.CustomerIntegrationPanel, { integrations: [planned] }));
  assert.match(customer, /Guided technical connection/);
  assert.match(customer, /Billing ownership unverified/);
  assert.equal((customer.match(/<button[^>]* disabled=""/g) ?? []).length, 2);
  const admin = renderToStaticMarkup(createElement(library.AdminIntegrationPanel, { integrations: [planned] }));
  assert.match(admin, /Support access<\/dt><dd>Customer authorization required/);
  assert.match(admin, /Offline fixtures only/);
});

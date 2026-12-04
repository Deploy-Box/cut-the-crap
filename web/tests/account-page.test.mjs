import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = await readFile(new URL("../src/app/account/page.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const require = createRequire(import.meta.url);
const exports = {};
let user = { id: "1", name: "Alex", email: "alex@example.com" };
vm.runInNewContext(compiled, {
  exports,
  require: (name) => {
    if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
    if (name === "next/navigation") return { useRouter: () => ({ replace() {} }) };
    if (name === "@/components/auth-provider") return { useAuth: () => ({ user, ready: true, login() {}, logout() {}, deleteAccount() {} }) };
    if (name === "@/components/checkout-status") return { CheckoutStatus: () => null };
    if (name === "@/components/pro-badge") return { ProBadge: () => null };
    if (name === "@/components/subscription-action") return { SubscriptionAction: () => null };
    if (name === "@/lib/api") return { api() {} };
    if (name === "@/lib/error-messages") return { getFriendlyErrorMessage: String };
    return require(name);
  },
});

test("account page combines recipe lists with account controls", () => {
  const html = renderToStaticMarkup(React.createElement(exports.default));
  assert.match(html, /Log out/);
  assert.match(html, /Delete account/);
  assert.match(html, />Saved<\/button>/);
  assert.match(html, />History<\/button>/);
  assert.match(html, /Loading recipes/);
  assert.equal((html.match(/<section\b/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<h2>Delete account<\/h2>/);
});

test("signed-out account page explains recipes and settings require sign-in", () => {
  user = null;
  const html = renderToStaticMarkup(React.createElement(exports.default));
  assert.match(html, /Sign in to see your recipes/);
  assert.match(html, /recent history, and account settings/);
});

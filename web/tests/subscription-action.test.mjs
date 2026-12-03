import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = await readFile(new URL("../src/components/subscription-action.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const require = createRequire(import.meta.url);
const exports = {};
vm.runInNewContext(compiled, {
  exports,
  require: (name) => name === "next/link"
    ? { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) }
    : require(name),
});

test("shows only the matching subscription action", () => {
  const active = renderToStaticMarkup(React.createElement(exports.SubscriptionAction, { isPro: true }));
  assert.match(active, /Manage subscription/);
  assert.match(active, /href="\/customer-center"/);
  assert.doesNotMatch(active, /Upgrade to Pro/);

  const free = renderToStaticMarkup(React.createElement(exports.SubscriptionAction, { isPro: false }));
  assert.match(free, /Upgrade to Pro/);
  assert.match(free, /href="\/upgrade"/);
  assert.doesNotMatch(free, /Manage subscription/);
});

test("does not offer a subscription action before status is known", () => {
  const loading = renderToStaticMarkup(React.createElement(exports.SubscriptionAction, { isPro: null }));
  assert.equal(loading, "");
});

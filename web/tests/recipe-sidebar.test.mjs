import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = await readFile(new URL("../src/components/recipe-sidebar.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const require = createRequire(import.meta.url);
const exports = {};
vm.runInNewContext(compiled, {
  exports,
  require: (name) => {
    if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
    if (name === "@/lib/api") return { api() {} };
    if (name === "@/lib/error-messages") return { getFriendlyErrorMessage: String };
    if (name === "@/components/pro-badge") return { ProBadge: () => React.createElement("span", { "aria-label": "Pro subscriber" }, "Pro") };
    return require(name);
  },
});

test("profile chip shows a Pro tag only for an active subscriber", () => {
  const user = { id: "1", name: "Alex", email: "alex@example.com" };
  const active = renderToStaticMarkup(React.createElement(exports.SidebarProfile, { user, isPro: true, onNavigate() {} }));
  assert.match(active, /href="\/account"/);
  assert.match(active, /Pro subscriber/);
  assert.doesNotMatch(active, />Account settings</);
  const free = renderToStaticMarkup(React.createElement(exports.SidebarProfile, { user, isPro: false, onNavigate() {} }));
  assert.doesNotMatch(free, /Pro subscriber/);
  const pending = renderToStaticMarkup(React.createElement(exports.SidebarProfile, { user, isPro: null, onNavigate() {} }));
  assert.doesNotMatch(pending, /Pro subscriber/);
});

test("sidebar links to companion tools above the profile", () => {
  const user = { id: "1", name: "Alex", email: "alex@example.com" };
  const html = renderToStaticMarkup(React.createElement(exports.RecipeSidebar, { user, onClose() {} }));
  assert.match(html, /href="\/tools"/);
  assert.ok(html.indexOf('href="/tools"') < html.indexOf('href="/account"'));
});

test("saved recipes show five items initially and offer more", () => {
  const recipes = Array.from({ length: 6 }, (_, index) => ({ id: `id ${index}`, title: `Recipe ${index}` }));
  const html = renderToStaticMarkup(React.createElement(exports.SidebarRecipeList, { recipes, kind: "saved", onNavigate() {} }));
  assert.match(html, /href="\/result\?savedRecipeId=id%200"/);
  assert.match(html, /Recipe 4/);
  assert.doesNotMatch(html, /Recipe 5/);
  assert.match(html, /Show more/);
});

test("history recipes link to history and empty lists explain their state", () => {
  const history = renderToStaticMarkup(React.createElement(exports.SidebarRecipeList, { recipes: [{ id: "123", title: "Soup" }], kind: "history", onNavigate() {} }));
  assert.match(history, /href="\/result\?historyRecipeId=123"/);
  assert.doesNotMatch(history, /Show more/);
  const empty = renderToStaticMarkup(React.createElement(exports.SidebarRecipeList, { recipes: [], kind: "history", onNavigate() {} }));
  assert.match(empty, /No recent recipes yet/);
});

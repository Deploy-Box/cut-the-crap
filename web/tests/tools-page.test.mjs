import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
async function loadPage(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
      if (name === "next/navigation") return { useRouter: () => ({ push() {} }) };
      if (name === "@/lib/error-messages") return { getFriendlyErrorMessage: String };
      return require(name);
    },
  });
  return exports.default;
}

test("home keeps the recipe form without the companion tools section", async () => {
  const html = renderToStaticMarkup(React.createElement(await loadPage("../src/app/page.tsx")));
  assert.match(html, /Recipe URL/);
  assert.doesNotMatch(html, /More ways to get to the good part/);
});

test("tools page presents the existing companion tools", async () => {
  const html = renderToStaticMarkup(React.createElement(await loadPage("../src/app/tools/page.tsx")));
  assert.match(html, /More ways to get to the good part/);
  for (const name of ["Mobile app", "Firefox extension", "Chrome extension", "Edge extension", "ChatGPT plugin", "Amazon Alexa"]) assert.match(html, new RegExp(name));
  assert.match(html, /href="https:\/\/addons\.mozilla\.org\/en-US\/firefox\/addon\/cutthecrap\/"/);
  assert.match(html, /Get the Firefox extension/);
  assert.match(html, /<article[^>]*><a[^>]*href="https:\/\/addons\.mozilla\.org\/en-US\/firefox\/addon\/cutthecrap\/"[^>]*>[^]*?<h2>Firefox extension<\/h2>[^]*?Get the Firefox extension[^]*?<\/a><\/article>/);
  assert.equal((html.match(/In development/g) ?? []).length, 4);
  assert.match(html, /Amazon Alexa<\/h2>[^]*?Planned[^]*?<\/article>/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PaperDescription from "../src/components/paper-description.ts";
const render = (children) =>
  renderToStaticMarkup(createElement(PaperDescription, null, children));
test("Markdown preserves line breaks and basic formatting without executing HTML or unsafe URLs", () => {
  const normal = render(
    "Line one\nLine two\n\n**Bold** and [paper](https://example.org/paper)",
  );
  assert.match(normal, /<br\s*\/?>(?:\n)?Line two/);
  assert.match(normal, /<strong>Bold<\/strong>/);
  assert.match(normal, /href="https:\/\/example.org\/paper"/);
  const malicious = render(
    "<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[bad](javascript:alert%281%29)\n\n![tracking](https://example.org/pixel.png)",
  );
  assert.doesNotMatch(malicious, /<script|<img|onerror=|href="javascript:/i);
  assert.match(render("# User heading"), /<h3>User heading<\/h3>/);
});

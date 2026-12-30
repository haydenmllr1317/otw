import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { localOriginScript } from "../src/lib/local-origin.ts";
import { checkOrigin } from "../src/lib/validation.ts";
const site = "http://127.0.0.1:3003";
function destination(href) {
  let target = null;
  runInNewContext(localOriginScript(site, true), {
    URL,
    window: {
      location: {
        href,
        replace: (url) => {
          target = url;
        },
      },
    },
  });
  return target;
}
test("local navigation converges on the configured cookie host and preserves query and fragment", () => {
  assert.equal(
    destination("http://localhost:3003/auth/confirm?code=test#fragment"),
    "http://127.0.0.1:3003/auth/confirm?code=test#fragment",
  );
  assert.equal(destination("http://127.0.0.1:3003/submit"), null);
  assert.equal(
    new URL(destination("http://localhost:3003//evil.example/path")).origin,
    site,
  );
});
test("production, arbitrary hosts, protocols, ports and cross-origin POSTs stay restricted", () => {
  for (const url of [
    "http://evil.example:3003/",
    "http://localhost.evil.example:3003/",
    "http://localhost:3004/",
    "https://localhost:3003/",
  ])
    assert.equal(destination(url), null);
  assert.equal(localOriginScript(site, false), null);
  assert.equal(localOriginScript("https://otw.example", true), null);
  assert.throws(() => checkOrigin("http://localhost:3003", site));
  assert.throws(() => checkOrigin("https://evil.example", site));
  assert.doesNotThrow(() => checkOrigin(site, site));
});

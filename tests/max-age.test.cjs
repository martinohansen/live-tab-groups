const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

function provider(fetch) {
  const context = vm.createContext({ window: {}, fetch, URL, console: { log() {} } });
  vm.runInContext(readFileSync(resolve(__dirname, "..", "providers/github-prs.js"), "utf8"), context);
  return context.window.LiveTabGroupsProviders["github-prs"];
}

const now = new Date("2026-12-16T08:00:00Z");

for (const [maxAge, maxAgeUnit, expected] of [
  [10, "days", "created:>=2026-12-06"],
  [2, "weeks", "created:>=2026-12-02"],
  [3, "months", "created:>=2026-09-16"],
  [1, "years", "created:>=2025-12-16"],
  [5, undefined, "created:>=2026-12-11"],
  [0, "days", ""],
  [undefined, "days", ""],
  [-1, "days", ""]
]) {
  test(`max age ${maxAge} ${maxAgeUnit} gives "${expected}"`, () => {
    assert.equal(provider().createdQualifier({ maxAge, maxAgeUnit }, now), expected);
  });
}

test("max age is added to every search query", async () => {
  const searches = [];
  const p = provider(async url => {
    searches.push(new URL(url).searchParams.get("q"));
    return { ok: true, json: async () => ({ payload: { blackbirdSearchRoute: {
      results: [], page_count: 1, logged_in: true
    } } }) };
  });
  await p.fetchUrls({ queries: ["author:@me", "assignee:@me"], maxAge: 30, maxAgeUnit: "days" });
  const created = p.createdQualifier({ maxAge: 30, maxAgeUnit: "days" });
  assert.deepEqual(searches, [`author:@me ${created}`, `assignee:@me ${created}`]);
});

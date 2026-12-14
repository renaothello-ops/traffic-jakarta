import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("Intl formatters throw on NaN, so formatters guard non-finite timestamps", () => {
  assert.throws(() => new Intl.RelativeTimeFormat("ja").format(NaN, "day"));
  assert.throws(() => new Intl.DateTimeFormat("ja").format(NaN));
  const src = read("../src/i18n/formatters.ts");
  assert.match(src, /isUsableTimestamp\(ts\)/);
  assert.match(src, /isUsableTimestamp\(ms\)/);
});

test("map feed drops posts with unusable coordinates", () => {
  const src = read("../src/assets/lib/posts.ts");
  assert.match(src, /\.filter\(\(p\) => isValidCoordinate\(p\.lat, p\.lng\)\)/);
});

test("overlay sheets are wrapped in local error boundaries", () => {
  const src = read("../src/screens/MapScreen.tsx");
  for (const name of [
    "LiveTrafficReportsSheet",
    "PostBottomSheet",
    "PostComposer",
    "TrafficChatSheet",
    "QuickReportSheet",
  ]) {
    assert.match(src, new RegExp(`<SafeBoundary name="${name}"`));
  }
});

test("live traffic client never throws on bad responses", () => {
  const src = read("../src/assets/lib/liveTraffic/fetchLiveTrafficReports.ts");
  assert.match(src, /Array\.isArray\(data\.incidents\)/);
  assert.match(src, /catch \{\s*return unavailableResponse\(\);/);
});

test("SPA rewrite does not serve index.html for missing /assets chunks", () => {
  const cfg = JSON.parse(read("../vercel.json"));
  const source = cfg.rewrites[0].source;
  assert.match(source, /assets\//);
});

test("account deletion re-authenticates first and deletes (not renames) own posts", () => {
  const src = read("../src/assets/lib/userProfile.ts");
  const fn = src.slice(src.indexOf("export async function deleteAccountAndData"));
  assert.ok(fn.indexOf("reauthenticateWithPopup") < fn.indexOf("getDocs"));
  assert.doesNotMatch(fn, /Deleted user/);
  assert.match(fn, /batch\.delete\(d\.ref\)/);
  assert.match(fn, /publicProfiles/);
});

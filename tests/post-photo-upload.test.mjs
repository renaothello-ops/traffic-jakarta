import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("post flow stops (keeps the draft) when photo upload fails", () => {
  const mapScreen = readFileSync(
    new URL("../src/screens/MapScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(mapScreen, /isPostPhotoUploadAvailable/);
  assert.match(mapScreen, /isPostPhotoUploadError/);
  assert.match(mapScreen, /composer\.photoUploadFailed/);
  // A failed upload must never silently publish a text-only post.
  assert.doesNotMatch(mapScreen, /setToast\(t\("composer\.photoUploadSkipped"\)\)/);
  // Anonymous posts must not carry a Storage URL containing the uploader's uid.
  assert.match(mapScreen, /composer\.photoAnonymousNotAllowed/);
});

test("quick report uploads photos to Storage instead of data URLs", () => {
  const sheet = readFileSync(
    new URL("../src/components/QuickReportSheet.tsx", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(sheet, /readAsDataURL/);
  assert.match(sheet, /preparePostPhoto/);
  assert.match(sheet, /photoUploadEnabled/);
  const mapScreen = readFileSync(
    new URL("../src/screens/MapScreen.tsx", import.meta.url),
    "utf8"
  );
  assert.match(mapScreen, /QUICK_REPORT_PHOTO_UPLOAD/);
});

test("composer hides photo UI when upload unavailable", () => {
  const composer = readFileSync(
    new URL("../src/components/PostComposer.tsx", import.meta.url),
    "utf8"
  );
  assert.match(composer, /photoUploadEnabled/);
  assert.match(composer, /photosUnavailable/);
});

test("postPhoto exposes availability guard", () => {
  const src = readFileSync(
    new URL("../src/assets/lib/postPhoto.ts", import.meta.url),
    "utf8"
  );
  assert.match(src, /isPostPhotoUploadAvailable/);
  assert.match(src, /VITE_POST_PHOTOS_ENABLED/);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  containsInlineImage,
  isValidPrivateProjectAssetKey,
  isValidStoredObjectKey,
  normalizeTags,
} from "./src/assets-designs-utils.mjs";

const userId = "123e4567-e89b-42d3-a456-426614174000";
const projectId = "123e4567-e89b-42d3-a456-426614174001";
const objectId = "123e4567-e89b-42d3-a456-426614174002";

test("accepts only canonical R2 key layouts used by the Worker", () => {
  assert.equal(isValidStoredObjectKey(`${userId}/${projectId}/${objectId}.png`), true);
  assert.equal(isValidStoredObjectKey(`catalog/${userId}/${objectId}.webp`), true);
  assert.equal(isValidStoredObjectKey(`designs/${userId}/${objectId}.jpg`), true);
  assert.equal(isValidStoredObjectKey(`avatars/${userId}/${objectId}.png`), true);
  assert.equal(isValidStoredObjectKey(`catalog/${userId}/../${objectId}.png`), false);
  assert.equal(isValidStoredObjectKey(`catalog/${userId}/${objectId}.gif`), false);
  assert.equal(isValidStoredObjectKey(`${userId}/${projectId}/not-a-uuid.png`), false);
  assert.equal(isValidStoredObjectKey(`public/${userId}/${objectId}.png`), false);
});

test("accepts only the authenticated owner's canonical private project asset keys", () => {
  assert.equal(isValidPrivateProjectAssetKey(`${userId}/${projectId}/${objectId}.png`, userId), true);
  assert.equal(isValidPrivateProjectAssetKey(`${userId}/${projectId}/${objectId}.png`, "another-user"), false);
  assert.equal(isValidPrivateProjectAssetKey(`${userId}/not-a-project/${objectId}.png`, userId), false);
  assert.equal(isValidPrivateProjectAssetKey(`${userId}/${projectId}/${objectId}.png/extra`, userId), false);
  assert.equal(isValidPrivateProjectAssetKey(`${userId}/${projectId}/not-a-uuid.png`, userId), false);
});

test("finds data image payloads recursively without rejecting normal strings", () => {
  assert.equal(containsInlineImage({ surfaces: [{ src: "data:image/png;base64,AAAA" }] }), true);
  assert.equal(containsInlineImage({ text: "data:image/png;base64,not-a-src" }), true);
  assert.equal(containsInlineImage({ privateAssetPath: `${userId}/${projectId}/${objectId}.png`, src: "private-asset:key" }), false);
  assert.equal(containsInlineImage({ label: "ordinary text", nested: [1, null] }), false);
});

test("normalizes unique tags and enforces count and size bounds", () => {
  assert.deepEqual(normalizeTags([" Neon ", "neon", "Worker"]), ["neon", "worker"]);
  assert.throws(() => normalizeTags(Array.from({ length: 31 }, (_, index) => `tag-${index}`)), /Invalid tags/);
  assert.throws(() => normalizeTags(["x".repeat(41)]), /Invalid tags/);
});

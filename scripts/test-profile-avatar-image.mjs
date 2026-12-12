import assert from "node:assert/strict";
import sharp from "sharp";
import { normalizeProfileAvatar, profilePhotoMaxBytes } from "../src/lib/saas/profile-avatar-image.ts";

const source = sharp({ create: { width: 72, height: 48, channels: 3, background: "#5a6f83" } });
for (const format of ["jpeg", "png", "webp"]) {
  const input = await source.clone().withMetadata({ orientation: 6 }).toFormat(format).toBuffer();
  const result = await normalizeProfileAvatar(new File([input], "photo." + format, { type: "image/" + format }));
  assert.ok(result);
  const metadata = await sharp(result).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 384);
  assert.equal(metadata.height, 384);
  assert.equal(metadata.exif, undefined);
}

const png = await source.clone().png().toBuffer();
assert.equal(await normalizeProfileAvatar(new File([png], "malformed.jpg", { type: "image/jpeg" })), null);
assert.equal(await normalizeProfileAvatar(new File(["not an image"], "fake.png", { type: "image/png" })), null);
assert.equal(await normalizeProfileAvatar(new File([png.slice(0, 15)], "truncated.png", { type: "image/png" })), null);
assert.equal(await normalizeProfileAvatar(new File([png], "image.svg", { type: "image/svg+xml" })), null);
assert.equal(await normalizeProfileAvatar(new File([new Uint8Array(profilePhotoMaxBytes + 1)], "large.png", { type: "image/png" })), null);
const pngLarge = await source.clone().resize(5000, 5000, { fit: "fill" }).png().toBuffer();
assert.equal(await normalizeProfileAvatar(new File([pngLarge], "oversized.png", { type: "image/png" })), null);
console.log("Avatar normalization, MIME, decoding, pixel and byte limits passed.");

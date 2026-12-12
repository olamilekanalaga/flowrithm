import sharp from "sharp";

export const profilePhotoMaxBytes = 3 * 1024 * 1024;
const outputSize = 384;
const supportedImageFormats = new Map([["image/jpeg", "jpeg"], ["image/png", "png"], ["image/webp", "webp"]]);

export async function normalizeProfileAvatar(photo: File) {
  const format = supportedImageFormats.get(photo.type);
  if (!format || photo.size === 0 || photo.size > profilePhotoMaxBytes) return null;

  try {
    const reader = sharp(Buffer.from(await photo.arrayBuffer()), { failOn: "warning", limitInputPixels: 24_000_000 });
    const metadata = await reader.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) !== 1) return null;
    // Rotation uses orientation before cropping. The new image retains no input metadata.
    const image = await reader.autoOrient().resize(outputSize, outputSize, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    return new Uint8Array(image);
  } catch {
    return null;
  }
}

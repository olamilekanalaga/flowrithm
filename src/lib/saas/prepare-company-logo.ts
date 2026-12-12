const maxLogoBytes = 8 * 1024 * 1024;
const maxLogoDimension = 512;

export async function prepareCompanyLogo(file: File) {
  if (file.size > maxLogoBytes) throw new Error("Choose a logo under 8 MB.");

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, maxLogoDimension / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new Error("The logo could not be opened.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", .92);
  } finally {
    bitmap.close();
  }
}

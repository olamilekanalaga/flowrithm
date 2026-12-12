export async function prepareAvatarPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const size = Math.min(bitmap.width, bitmap.height);
    canvas.width = canvas.height = Math.min(size, 320);
    const context = canvas.getContext("2d");
    if (!context || !size) throw new Error("The photo could not be opened.");
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", .86);
  } finally {
    bitmap.close();
  }
}

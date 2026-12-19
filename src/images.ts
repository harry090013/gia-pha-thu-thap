import { imageSize } from "./model.ts";

// Kiểm đầu tệp sau khi trình duyệt mã hoá lại, trước khi tải lên.
export function cleanJpeg(bytes: Uint8Array) {
  if (bytes.length > 300000 || bytes[0] !== 255 || bytes[1] !== 216) return false;
  for (let i = 2; i < bytes.length; ) {
    if (bytes[i++] !== 255) return false;
    const marker = bytes[i++];
    if (marker === 0xe1) return false;
    const size = bytes[i] * 256 + bytes[i + 1];
    if (!Number.isInteger(size) || size < 2 || i + size > bytes.length) return false;
    if (marker === 0xda) return bytes.at(-2) === 255 && bytes.at(-1) === 217;
    i += size;
  }
  return false;
}

export async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Máy không hỗ trợ thu nhỏ ảnh.");
    for (const limit of [1600, 1280, 1024, 800, 600, 400]) {
      const { width, height } = imageSize(bitmap.width, bitmap.height, limit);
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.8),
      );
      if (
        blob?.type === "image/jpeg" &&
        blob.size <= 300000 &&
        cleanJpeg(new Uint8Array(await blob.arrayBuffer()))
      )
        return blob;
    }
    throw new Error("Không thể thu nhỏ ảnh.");
  } finally {
    bitmap.close();
  }
}

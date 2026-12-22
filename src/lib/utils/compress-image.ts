/**
 * Zero-dependency HTML5 Canvas client-side image compressor.
 * Reduces storage footprint dramatically before uploading to Supabase Storage (`school-assets`).
 */

export type ImageCompressPreset = "photo" | "branding";

const PRESET_OPTIONS: Record<
  ImageCompressPreset,
  { maxWidth: number; maxHeight: number; quality: number; preserveAlpha: boolean }
> = {
  photo: {
    maxWidth: 400,
    maxHeight: 400,
    quality: 0.78,
    preserveAlpha: false,
  },
  branding: {
    maxWidth: 600,
    maxHeight: 600,
    quality: 0.85,
    preserveAlpha: true,
  },
};

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image for compression."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

export async function compressImageFile(
  file: File,
  preset: ImageCompressPreset = "photo"
): Promise<File> {
  // Gracefully bypass in non-browser contexts or non-raster images
  if (
    typeof window === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml"
  ) {
    return file;
  }

  try {
    const cfg = PRESET_OPTIONS[preset];
    const img = await loadImageFromFile(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    const scale = Math.min(1, cfg.maxWidth / srcW, cfg.maxHeight / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // Preserve transparency for PNG/WEBP branding assets (logo, stamp, signature)
    const isPngOrWebp =
      file.type === "image/png" || file.type === "image/webp";
    const outMime =
      cfg.preserveAlpha && isPngOrWebp
        ? file.type === "image/png"
          ? "image/png"
          : "image/webp"
        : "image/jpeg";

    if (outMime === "image/jpeg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const blob = await canvasToBlob(canvas, outMime, cfg.quality);
    if (!blob) return file;

    // Keep original if compressed result isn't smaller and already fits dimensions
    if (blob.size >= file.size && scale === 1) {
      return file;
    }

    const ext =
      outMime === "image/png" ? "png" : outMime === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${baseName}.${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

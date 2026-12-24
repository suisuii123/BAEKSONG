/**
 * Lightweight client-side image optimizer for CMS uploads.
 * Resizes oversized smartphone / KakaoTalk photos (e.g. 4-6 MB, 4000px) down to
 * crisp web dimensions (max 1400px) and compresses to JPEG so pages load instantly.
 */
export async function optimizeImageFileForUpload(
  file: File,
  options?: { maxDim?: number; quality?: number; skipUnderBytes?: number }
): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  // Skip non-raster or animated formats
  if (!file.type.startsWith('image/') || /svg|gif|ico/i.test(file.type)) {
    return file;
  }

  const maxDim = options?.maxDim ?? 1400;
  const quality = options?.quality ?? 0.84;
  const skipUnderBytes = options?.skipUnderBytes ?? 350 * 1024;

  // Already compact enough (keep original untouched)
  if (file.size <= skipUnderBytes && /^image\/(jpeg|webp|png)$/i.test(file.type)) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) return file;

    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch (err) {
    console.warn('[Image Optimizer] Fallback to original file:', err);
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

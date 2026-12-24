/**
 * ============================================================================
 * [AI Product Studio White Background Processor]
 * ----------------------------------------------------------------------------
 * Uses client-side deep-learning object segmentation (@imgly/background-removal,
 * ISNet FP16 ONNX/WASM) running directly in the browser before uploading.
 *
 * - Understands actual 3D object shape (handles silver aluminum, brushed steel,
 *   dark anodized housings, reflections, cloth/foam/desk/workshop backgrounds).
 * - Works identically on AI Studio and static Netlify hosting (no API key needed).
 * - Skips processing if border is already pure studio white.
 * - Trims empty outer margins, centers the part with clean 6% white studio
 *   padding, and adds an ultra-subtle natural ambient contour shadow so bright
 *   silver/white metallic rims stay unmistakably crisp on pure #FFFFFF.
 * - Never damages an image on failure: safely returns the original File.
 * ============================================================================
 */

export type WhiteBgProgressCallback = (message: string) => void;

const MODEL_PUBLIC_PATH =
  'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';

function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

/**
 * Checks whether the image already has a clean white/studio-white background,
 * including warm off-white backgrounds (228–255) or parts touching one edge.
 */
function isAlreadyPureWhiteBackground(img: HTMLImageElement): boolean {
  const probeSize = 240;
  const scale = Math.min(1, probeSize / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(8, Math.round((img.naturalWidth || probeSize) * scale));
  const h = Math.max(8, Math.round((img.naturalHeight || probeSize) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const isNeutralWhite = (r: number, g: number, b: number) =>
    Math.min(r, g, b) >= 228 && Math.max(r, g, b) - Math.min(r, g, b) <= 18;

  const cornerCoords = [
    [2, 2],
    [Math.max(0, w - 3), 2],
    [2, Math.max(0, h - 3)],
    [Math.max(0, w - 3), Math.max(0, h - 3)],
  ];
  let whiteCorners = 0;
  for (const [cx, cy] of cornerCoords) {
    const p = (cy * w + cx) * 4;
    if (isNeutralWhite(data[p], data[p + 1], data[p + 2])) {
      whiteCorners++;
    }
  }

  const marginX = Math.max(2, Math.round(w * 0.03));
  const marginY = Math.max(2, Math.round(h * 0.03));
  let total = 0;
  let neutralWhiteCount = 0;
  let pureWhiteCount = 0;

  for (let y = 0; y < h; y++) {
    const isRowBorder = y < marginY || y >= h - marginY;
    for (let x = 0; x < w; x++) {
      if (!isRowBorder && x >= marginX && x < w - marginX) continue;
      const p = (y * w + x) * 4;
      total++;
      if (isNeutralWhite(data[p], data[p + 1], data[p + 2])) {
        neutralWhiteCount++;
      }
      if (data[p] >= 242 && data[p + 1] >= 242 && data[p + 2] >= 242) {
        pureWhiteCount++;
      }
    }
  }

  if (total === 0) return false;
  const neutralRatio = neutralWhiteCount / total;
  const pureRatio = pureWhiteCount / total;

  return (whiteCorners >= 3 && neutralRatio >= 0.65) || pureRatio >= 0.85;
}

/**
 * Downscales very large smartphone photos (> 1600px) so AI segmentation runs fast and crisply.
 */
async function prepareInputBlob(file: File, img: HTMLImageElement): Promise<Blob> {
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const maxDim = 1600;

  if (Math.max(origW, origH) <= maxDim && /^image\/(jpeg|png|webp)$/.test(file.type)) {
    return file;
  }

  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
  );
  return blob || file;
}

/**
 * Composites a transparent AI cutout PNG onto a pure #FFFFFF studio canvas,
 * auto-centering the object with balanced white padding and a delicate contour shadow.
 */
async function compositeCutoutOntoWhiteStudio(
  cutoutBlob: Blob,
  baseName: string
): Promise<File | null> {
  const cutoutImg = await loadImageElementFromBlob(cutoutBlob);
  const cw = cutoutImg.naturalWidth || cutoutImg.width;
  const ch = cutoutImg.naturalHeight || cutoutImg.height;
  if (!cw || !ch) return null;

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = cw;
  alphaCanvas.height = ch;
  const aCtx = alphaCanvas.getContext('2d', { willReadFrequently: true });
  if (!aCtx) return null;

  aCtx.drawImage(cutoutImg, 0, 0, cw, ch);
  const { data } = aCtx.getImageData(0, 0, cw, ch);

  // Find tight foreground bounding box while ignoring faint stray alpha noise (< 40)
  let minX = cw;
  let minY = ch;
  let maxX = -1;
  let maxY = -1;
  let fgPixels = 0;

  for (let y = 0; y < ch; y++) {
    const row = y * cw;
    for (let x = 0; x < cw; x++) {
      const alpha = data[(row + x) * 4 + 3];
      if (alpha >= 40) {
        fgPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Safety guard: reject empty or broken masks (< 1% of image)
  if (maxX < minX || maxY < minY || fgPixels < cw * ch * 0.01) {
    return null;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  // Frame the cropped object inside a balanced studio canvas with 6% white padding on each side
  const padRatio = 0.06;
  const targetLongest = Math.max(cropW, cropH);
  const pad = Math.round(targetLongest * padRatio);
  const outW = Math.min(1600, cropW + pad * 2);
  const outH = Math.min(1600, cropH + pad * 2);
  const drawScale = Math.min((outW - pad * 2) / cropW, (outH - pad * 2) / cropH);
  const drawW = Math.round(cropW * drawScale);
  const drawH = Math.round(cropH * drawScale);
  const offsetX = Math.round((outW - drawW) / 2);
  const offsetY = Math.round((outH - drawH) / 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return null;

  // Pure studio white background
  oCtx.fillStyle = '#FFFFFF';
  oCtx.fillRect(0, 0, outW, outH);

  // Subtle ambient contour shadow behind the cutout so bright silver/white metal edges pop crisply
  const shadowBlur = Math.max(6, Math.round(Math.min(outW, outH) * 0.012));
  oCtx.save();
  oCtx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  oCtx.shadowBlur = shadowBlur;
  oCtx.shadowOffsetX = 0;
  oCtx.shadowOffsetY = Math.max(2, Math.round(shadowBlur * 0.25));
  oCtx.drawImage(cutoutImg, minX, minY, cropW, cropH, offsetX, offsetY, drawW, drawH);
  oCtx.restore();

  // Draw crisp foreground cleanly on top of its soft shadow
  oCtx.drawImage(cutoutImg, minX, minY, cropW, cropH, offsetX, offsetY, drawW, drawH);

  const finalBlob = await new Promise<Blob | null>((resolve) =>
    outCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94)
  );
  if (!finalBlob) return null;

  return new File([finalBlob], `${baseName}_whitebg.jpg`, { type: 'image/jpeg' });
}

export async function processImageToWhiteBackground(
  file: File,
  onProgress?: WhiteBgProgressCallback
): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const origImg = await loadImageElementFromBlob(file);
  if (isAlreadyPureWhiteBackground(origImg)) {
    return file;
  }

  onProgress?.('AI 배경 제거 엔진을 불러오는 중...');
  const preparedBlob = await prepareInputBlob(file, origImg);

  const { removeBackground } = await import('@imgly/background-removal');

  const cutoutBlob = await removeBackground(preparedBlob, {
    publicPath: MODEL_PUBLIC_PATH,
    model: 'isnet_fp16',
    device: 'cpu',
    proxyToWorker: false,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      if (!onProgress) return;
      if (total > 0) {
        const pct = Math.min(100, Math.round((current / total) * 100));
        if (key.includes('fetch')) {
          onProgress(`AI 배경 제거 모델 준비 중 (최초 1회 다운로드) ${pct}%`);
        } else if (key.includes('compute')) {
          onProgress(`AI 제품 윤곽 분리 중 ${pct}%`);
        }
      }
    },
  });

  onProgress?.('흰색 배경 합성 및 여백 정리 중...');
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'product';
  const studioFile = await compositeCutoutOntoWhiteStudio(cutoutBlob, baseName);

  // If segmentation returned an empty/invalid mask, keep the untouched original photo
  return studioFile || file;
}

export async function processUrlToWhiteBackgroundFile(
  imageUrl: string,
  fileName = 'product.jpg',
  onProgress?: WhiteBgProgressCallback
): Promise<File> {
  const isHttp = imageUrl.startsWith('http://') || imageUrl.startsWith('https://');
  const fetchTarget = isHttp
    ? `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`
    : imageUrl;

  onProgress?.('기존 사진을 불러오는 중...');
  const res = await fetch(fetchTarget);
  if (!res.ok) {
    throw new Error(`이미지를 불러오지 못했습니다 (${res.status})`);
  }
  const blob = await res.blob();
  const rawFile = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  return processImageToWhiteBackground(rawFile, onProgress);
}

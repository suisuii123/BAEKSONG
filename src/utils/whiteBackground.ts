/**
 * ============================================================================
 * [Automatic Product Studio White Background Processor]
 * ----------------------------------------------------------------------------
 * Converts table/cloth/mat backgrounds on uploaded product photos to pure
 * studio white (#FFFFFF) using:
 *   1. Fast border whiteness check (skips already-white studio photos)
 *   2. Separable 5x5 multi-pass box smoothing (removes fabric weave noise)
 *   3. Opponent chroma + directional lightness gates (distinguishes warm
 *      metallic surfaces from shaded neutral table/cloth backgrounds)
 *   4. Multi-channel edge-guided flood fill + enclosed bore/hole detection
 *   5. Frontier refinement & isolated speckle island removal
 * ============================================================================
 */

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function rgbToOpp(r: number, g: number, b: number): [number, number, number] {
  return [
    0.299 * r + 0.587 * g + 0.114 * b,
    r - g,
    0.5 * (r + g) - b,
  ];
}

function medianSorted(arr: number[]): number {
  if (arr.length === 0) return 255;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[(sorted.length / 2) | 0];
}

function boxBlurH(src: ArrayLike<number>, dst: Float32Array, w: number, h: number, rad: number) {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(w - 1, x + rad);
      for (let k = x0; k <= x1; k++) {
        const p = (row + k) * 4;
        sr += src[p];
        sg += src[p + 1];
        sb += src[p + 2];
        cnt++;
      }
      const dp = (row + x) * 4;
      dst[dp] = sr / cnt;
      dst[dp + 1] = sg / cnt;
      dst[dp + 2] = sb / cnt;
      dst[dp + 3] = 255;
    }
  }
}

function boxBlurV(src: ArrayLike<number>, dst: Float32Array, w: number, h: number, rad: number) {
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      const y0 = Math.max(0, y - rad);
      const y1 = Math.min(h - 1, y + rad);
      for (let k = y0; k <= y1; k++) {
        const p = (k * w + x) * 4;
        sr += src[p];
        sg += src[p + 1];
        sb += src[p + 2];
        cnt++;
      }
      const dp = (y * w + x) * 4;
      dst[dp] = sr / cnt;
      dst[dp + 1] = sg / cnt;
      dst[dp + 2] = sb / cnt;
      dst[dp + 3] = 255;
    }
  }
}

export async function processImageToWhiteBackground(file: File): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const bitmap = await loadImageElementFromFile(file);
  const origW = bitmap.naturalWidth || bitmap.width;
  const origH = bitmap.naturalHeight || bitmap.height;
  if (!origW || !origH) return file;

  // Keep high crisp resolution up to 1600px max dimension
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return file;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;

  // 1. Fast perimeter whiteness check: if already studio white, skip untouched
  const marginX = Math.max(4, Math.round(w * 0.03));
  const marginY = Math.max(4, Math.round(h * 0.03));
  let rawBorderCount = 0;
  let pureWhiteCount = 0;

  for (let y = 0; y < h; y++) {
    const isRowBorder = y < marginY || y >= h - marginY;
    for (let x = 0; x < w; x++) {
      if (!isRowBorder && x >= marginX && x < w - marginX) continue;
      if ((x + y) % 2 !== 0) continue;
      const idx = (y * w + x) * 4;
      rawBorderCount++;
      if (data[idx] >= 242 && data[idx + 1] >= 242 && data[idx + 2] >= 242) {
        pureWhiteCount++;
      }
    }
  }

  if (rawBorderCount > 0 && pureWhiteCount / rawBorderCount >= 0.85) {
    return file;
  }

  // 2. Separable 5x5 two-pass smoothing suppresses fabric/table weave completely while preserving part edges
  const blurTmp = new Float32Array(total * 4);
  const blur = new Float32Array(total * 4);
  boxBlurH(data, blurTmp, w, h, 2);
  boxBlurV(blurTmp, blur, w, h, 2);
  boxBlurH(blur, blurTmp, w, h, 2);
  boxBlurV(blurTmp, blur, w, h, 2);

  // Sample perimeter color model on smoothed background pixels
  const rSamples: number[] = [];
  const gSamples: number[] = [];
  const bSamples: number[] = [];
  for (let y = 0; y < h; y++) {
    const isRowBorder = y < marginY || y >= h - marginY;
    for (let x = 0; x < w; x++) {
      if (!isRowBorder && x >= marginX && x < w - marginX) continue;
      if ((x + y) % 2 !== 0) continue;
      const p = (y * w + x) * 4;
      rSamples.push(blur[p]);
      gSamples.push(blur[p + 1]);
      bSamples.push(blur[p + 2]);
    }
  }

  const bgR = medianSorted(rSamples);
  const bgG = medianSorted(gSamples);
  const bgB = medianSorted(bSamples);
  const [bgL, bgRG, bgBY] = rgbToOpp(bgR, bgG, bgB);

  const lDists = rSamples.map((r, i) =>
    Math.abs(0.299 * r + 0.587 * gSamples[i] + 0.114 * bSamples[i] - bgL)
  );
  const cDists = rSamples.map((r, i) => {
    const [, rg, by] = rgbToOpp(r, gSamples[i], bSamples[i]);
    return Math.hypot(rg - bgRG, by - bgBY);
  });

  const lSpread = medianSorted(lDists);
  const cSpread = medianSorted(cDists);

  // Separate chroma gate + directional lightness gate (protects bright warm aluminum while removing grey cloth shadows)
  const chromaTol = Math.max(8.0, Math.min(11.0, cSpread * 3.5 + 5.5));
  const lightTolUp = Math.max(18, Math.min(26, lSpread * 3.0 + 13));
  const lightTolDown = Math.max(32, Math.min(62, lSpread * 4.5 + 26));
  const holeDownTol = Math.min(82, lightTolDown + 26);

  const isBgColor = (
    r: number,
    g: number,
    b: number,
    cMult = 1.0,
    downOverride = lightTolDown
  ): boolean => {
    const [L, rg, by] = rgbToOpp(r, g, b);
    const cD = Math.hypot(rg - bgRG, by - bgBY);
    if (cD > chromaTol * cMult) return false;
    const dL = L - bgL;
    if (dL > lightTolUp) return false;
    if (dL < -downOverride) return false;
    return true;
  };

  // 3. Multi-channel Sobel edge barrier (luminance + yellow-blue chroma edges)
  const lum = new Float32Array(total);
  const byArr = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const [L, , by] = rgbToOpp(blur[p], blur[p + 1], blur[p + 2]);
    lum[i] = L;
    byArr[i] = by;
  }

  const grad = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const gLx =
        -lum[i - w - 1] +
        lum[i - w + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + w - 1] +
        lum[i + w + 1];
      const gLy =
        -lum[i - w - 1] -
        2 * lum[i - w] -
        lum[i - w + 1] +
        lum[i + w - 1] +
        2 * lum[i + w] +
        lum[i + w + 1];
      const gL = Math.hypot(gLx, gLy) * 0.25;

      const gBx =
        -byArr[i - w - 1] +
        byArr[i - w + 1] -
        2 * byArr[i - 1] +
        2 * byArr[i + 1] -
        byArr[i + w - 1] +
        byArr[i + w + 1];
      const gBy =
        -byArr[i - w - 1] -
        2 * byArr[i - w] -
        byArr[i - w + 1] +
        byArr[i + w - 1] +
        2 * byArr[i + w] +
        byArr[i + w + 1];
      const gB = Math.hypot(gBx, gBy) * 0.25;

      grad[i] = Math.max(gL, gB * 2.5);
    }
  }

  const edgeStop = Math.max(8, Math.min(13, lSpread * 2.0 + 6));

  // 4. Edge-guided BFS flood fill from all perimeter edges
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (x: number, y: number) => {
    const i = y * w + x;
    if (bgMask[i]) return;
    const p = i * 4;
    if (isBgColor(blur[p], blur[p + 1], blur[p + 2]) && grad[i] <= edgeStop * 1.5) {
      bgMask[i] = 1;
      queue[qTail++] = i;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % w;
    const cy = (cur - cx) / w;

    for (let k = 0; k < 4; k++) {
      const nx = cx + dx4[k];
      const ny = cy + dy4[k];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const ni = ny * w + nx;
      if (bgMask[ni] || grad[ni] > edgeStop) continue;
      const np = ni * 4;
      if (!isBgColor(blur[np], blur[np + 1], blur[np + 2])) continue;
      bgMask[ni] = 1;
      queue[qTail++] = ni;
    }
  }

  // 5. Enclosed circular bores / cutouts matching border neutral cloth (handles bore shadow cleanly)
  const visited = new Uint8Array(total);
  const comp = new Int32Array(total);
  const minHoleArea = Math.round(total * 0.0025);

  if (qTail > total * 0.03) {
    for (let i = 0; i < total; i++) {
      if (bgMask[i] || visited[i]) continue;
      if (grad[i] > edgeStop * 1.3) continue;
      const p = i * 4;
      if (!isBgColor(blur[p], blur[p + 1], blur[p + 2], 1.1, holeDownTol)) continue;

      let ch = 0;
      let ct = 0;
      visited[i] = 1;
      comp[ct++] = i;
      let sumC = 0;

      while (ch < ct) {
        const cur = comp[ch++];
        const cp = cur * 4;
        const [, rg, by] = rgbToOpp(blur[cp], blur[cp + 1], blur[cp + 2]);
        sumC += Math.hypot(rg - bgRG, by - bgBY);
        const cx = cur % w;
        const cy = (cur - cx) / w;

        for (let k = 0; k < 4; k++) {
          const nx = cx + dx4[k];
          const ny = cy + dy4[k];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = ny * w + nx;
          if (bgMask[ni] || visited[ni] || grad[ni] > edgeStop * 1.3) continue;
          const np = ni * 4;
          if (isBgColor(blur[np], blur[np + 1], blur[np + 2], 1.1, holeDownTol)) {
            visited[ni] = 1;
            comp[ct++] = ni;
          }
        }
      }

      if (ct >= minHoleArea && sumC / ct <= chromaTol * 0.85) {
        for (let j = 0; j < ct; j++) {
          bgMask[comp[j]] = 1;
        }
      }
    }
  }

  // 6. Expand background frontier slightly along raw pixels strictly bounded by neutral chroma + shadow gate
  let frontier = new Uint8Array(bgMask);
  for (let step = 0; step < 6; step++) {
    const next = new Uint8Array(frontier);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (frontier[i]) continue;
        if (frontier[i - 1] || frontier[i + 1] || frontier[i - w] || frontier[i + w]) {
          const p = i * 4;
          if (isBgColor(data[p], data[p + 1], data[p + 2], 1.05, holeDownTol)) {
            next[i] = 1;
          }
        }
      }
    }
    frontier = next;
  }

  // 7. Remove tiny foreground speckles/dots surrounded by background (< 0.2% area) -> ZERO speckles
  const fgVisited = new Uint8Array(total);
  const minFgIsland = Math.round(total * 0.002);
  for (let i = 0; i < total; i++) {
    if (frontier[i] || fgVisited[i]) continue;
    let fh = 0;
    let ft = 0;
    fgVisited[i] = 1;
    comp[ft++] = i;

    while (fh < ft) {
      const cur = comp[fh++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (let k = 0; k < 4; k++) {
        const nx = cx + dx4[k];
        const ny = cy + dy4[k];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const ni = ny * w + nx;
        if (frontier[ni] || fgVisited[ni]) continue;
        fgVisited[ni] = 1;
        comp[ft++] = ni;
      }
    }

    if (ft < minFgIsland) {
      for (let j = 0; j < ft; j++) {
        frontier[comp[j]] = 1;
      }
    }
  }

  // Safety check so blank/solid images aren't wiped
  let bgCount = 0;
  for (let i = 0; i < total; i++) {
    if (frontier[i]) bgCount++;
  }
  if (bgCount < total * 0.02 || bgCount > total * 0.96) {
    return file;
  }

  // 8. Composite onto pure studio #FFFFFF with 1px soft anti-aliased boundary
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      if (frontier[i]) {
        data[p] = 255;
        data[p + 1] = 255;
        data[p + 2] = 255;
        data[p + 3] = 255;
      } else if (
        x > 0 &&
        x < w - 1 &&
        y > 0 &&
        y < h - 1 &&
        (frontier[i - 1] || frontier[i + 1] || frontier[i - w] || frontier[i + w])
      ) {
        const a = 0.65;
        data[p] = clampByte(data[p] * a + 255 * (1 - a));
        data[p + 1] = clampByte(data[p + 1] * a + 255 * (1 - a));
        data[p + 2] = clampByte(data[p + 2] * a + 255 * (1 - a));
        data[p + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94)
  );
  if (!blob) return file;

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'product';
  return new File([blob], `${baseName}_whitebg.jpg`, { type: 'image/jpeg' });
}

export async function processUrlToWhiteBackgroundFile(
  imageUrl: string,
  fileName = 'product.jpg'
): Promise<File> {
  const isHttp = imageUrl.startsWith('http://') || imageUrl.startsWith('https://');
  const fetchTarget = isHttp
    ? `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`
    : imageUrl;

  const res = await fetch(fetchTarget);
  if (!res.ok) {
    throw new Error(`이미지를 불러오지 못했습니다 (${res.status})`);
  }
  const blob = await res.blob();
  const rawFile = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  return processImageToWhiteBackground(rawFile);
}

function loadImageElementFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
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

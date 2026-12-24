/**
 * ============================================================================
 * [SEO Watermarked Product Image Generator]
 * ----------------------------------------------------------------------------
 * CMS 데이터(data/cms_persistent_data.json)에 등록된 모든 실제 제품 사진을
 * 자사 도메인 정적 경로(/public/product-images/{slug}.jpg)로 저장하고,
 * (주)백송이엔지 공식 워터마크(BAEKSONG ENG · PRECISION · QUALITY · TRUST)를
 * 이미지 자체에 선명하게 합성합니다.
 *
 * 효과:
 * 1. 구글 이미지 검색 결과에 회사 로고(B) 대신 '워터마크가 적용된 실제 제품 사진'이 노출됩니다.
 * 2. 이미지 파일명이 부품번호(예: 0021-36743.jpg)로 저장되어 부품번호 검색 순위가 상승합니다.
 * 3. Netlify 자사 도메인(https://baeksongeng.com/product-images/...)에서 직접 제공됩니다.
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { toProductSlug } from '../src/data/products';

const CMS_PATH = path.resolve(process.cwd(), 'data', 'cms_persistent_data.json');
const OUT_DIR = path.resolve(process.cwd(), 'public', 'product-images');

function buildWatermarkSvg(imgWidth: number, imgHeight: number): Buffer {
  // Match ProductWatermarkOverlay proportions naturally across any image aspect ratio
  const minDim = Math.min(imgWidth, imgHeight);
  const wmWidth = Math.round(Math.max(220, Math.min(imgWidth * 0.62, minDim * 0.85)));
  const wmHeight = Math.round((wmWidth * 460) / 600);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wmWidth}" height="${wmHeight}" viewBox="0 0 600 460" fill="none">
  <g opacity="0.52">
    <rect x="220" y="30" width="160" height="160" rx="38" fill="#94A3B8" fill-opacity="0.4" stroke="#94A3B8" stroke-width="3.5" stroke-opacity="0.6" />
    <circle cx="300" cy="110" r="56" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" fill="none" stroke-dasharray="145 35" stroke-dashoffset="18" stroke-opacity="0.95" />
    <path d="M 264 58 L 278 52 L 274 66 Z" fill="#FFFFFF" fill-opacity="0.95" />
    <path d="M 336 162 L 322 168 L 326 154 Z" fill="#FFFFFF" fill-opacity="0.95" />
    <path d="M 284 76 C 284 76 290 76 304 76 C 316 76 323 81 323 89 C 323 96 317 100 309 102 C 319 104 326 109 326 119 C 326 129 316 136 301 136 C 287 136 284 136 284 136 L 284 76 Z M 294 85 L 294 99 L 303 99 C 310 99 313 96 313 92 C 313 88 309 85 303 85 L 294 85 Z M 294 108 L 294 127 L 304 127 C 311 127 315 123 315 117 C 315 112 310 108 303 108 L 294 108 Z" fill="#FFFFFF" fill-opacity="0.98" />
    <path d="M 276 76 C 280 76 284 73 285 69 L 285 78 Z" fill="#10B981" />
    <text x="300" y="242" text-anchor="middle" fill="#475569" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="38" font-weight="bold" letter-spacing="6">BAEKSONG ENG</text>
    <line x1="80" y1="274" x2="175" y2="274" stroke="#64748B" stroke-width="2.5" stroke-linecap="round" stroke-opacity="0.85" />
    <text x="300" y="279" text-anchor="middle" fill="#475569" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="14.5" font-weight="bold" letter-spacing="5">PRECISION · QUALITY · TRUST</text>
    <line x1="425" y1="274" x2="520" y2="274" stroke="#64748B" stroke-width="2.5" stroke-linecap="round" stroke-opacity="0.85" />
  </g>
</svg>`;

  return Buffer.from(svg, 'utf-8');
}

async function main() {
  if (!fs.existsSync(CMS_PATH)) {
    console.warn('[Image SEO] cms_persistent_data.json not found, skipping.');
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const raw = fs.readFileSync(CMS_PATH, 'utf-8');
  const cms = JSON.parse(raw);
  const products: any[] = Array.isArray(cms.products) ? cms.products : [];

  const manifestPath = path.resolve(process.cwd(), 'src', 'data', 'watermarkedImages.json');
  const sourcesManifestPath = path.resolve(process.cwd(), 'src', 'data', 'watermarkedImageSources.json');
  let previousSources: Record<string, string> = {};
  if (fs.existsSync(sourcesManifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(sourcesManifestPath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        previousSources = parsed;
      }
    } catch {
      previousSources = {};
    }
  }
  const nextSources: Record<string, string> = { ...previousSources };

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const item of products) {
    const partNo = (item.pn || item.pl || item.pnEn || item.pnCn || '').trim();
    const slug = toProductSlug(partNo);
    const imgUrl: string = (item.imageUrl || '').trim();

    if (!slug || !imgUrl || !imgUrl.startsWith('http')) {
      skipped++;
      continue;
    }

    const outPath = path.join(OUT_DIR, `${slug}.jpg`);
    const prevUrl = previousSources[slug];
    const urlChanged = prevUrl !== undefined && prevUrl !== imgUrl;

    // Reuse existing cached file only when source URL has not changed and --force is not passed
    if (
      fs.existsSync(outPath) &&
      !urlChanged &&
      !process.argv.includes('--force')
    ) {
      const stat = fs.statSync(outPath);
      if (stat.size > 5000) {
        nextSources[slug] = imgUrl;
        skipped++;
        continue;
      }
    }

    try {
      const { default: sharp } = await import('sharp');
      const res = await fetch(imgUrl, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) {
        console.warn(`[Image SEO] Failed HTTP ${res.status} for ${slug}`);
        failed++;
        continue;
      }
      const arrayBuf = await res.arrayBuffer();
      const inputBuf = Buffer.from(arrayBuf);

      const image = sharp(inputBuf).rotate();
      const meta = await image.metadata();
      const width = meta.width || 800;
      const height = meta.height || 600;

      // Ensure minimum 800px width for crisp Google Images indexing if small, or keep high-res
      const targetWidth = width < 600 ? 800 : Math.min(width, 1400);
      const resizedBuf =
        targetWidth !== width
          ? await image.resize({ width: targetWidth, withoutEnlargement: false }).toBuffer()
          : await image.toBuffer();

      const resizedMeta = await sharp(resizedBuf).metadata();
      const finalW = resizedMeta.width || width;
      const finalH = resizedMeta.height || height;

      const wmBuffer = buildWatermarkSvg(finalW, finalH);

      await sharp(resizedBuf)
        .flatten({ background: '#ffffff' })
        .composite([{ input: wmBuffer, gravity: 'center' }])
        .jpeg({ quality: 88, mozjpeg: true })
        .toFile(outPath);

      nextSources[slug] = imgUrl;
      created++;
    } catch (err: any) {
      console.warn(`[Image SEO] Error processing ${slug}:`, err?.message || err);
      failed++;
    }
  }

  // Write manifests of verified pre-watermarked product slugs and their exact source URLs
  const availableSlugs = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.endsWith('.jpg'))
    .map((f) => f.replace(/\.jpg$/, ''))
    .sort();
  fs.writeFileSync(manifestPath, JSON.stringify(availableSlugs, null, 2), 'utf-8');

  const sortedSources: Record<string, string> = {};
  for (const slug of Object.keys(nextSources).sort()) {
    sortedSources[slug] = nextSources[slug];
  }
  fs.writeFileSync(sourcesManifestPath, JSON.stringify(sortedSources, null, 2), 'utf-8');

  const failNote = failed > 0 ? `, ${failed} failed` : '';
  console.log(`[Image SEO] Watermarked product images ready: ${created} generated, ${skipped} cached/skipped${failNote} (manifest: ${availableSlugs.length} items).`);

  // Optimize oversized (>350KB) additional gallery photos into fast full + thumbnail static copies
  const GALLERY_DIR = path.join(OUT_DIR, 'gallery');
  fs.mkdirSync(GALLERY_DIR, { recursive: true });
  const galleryManifestPath = path.resolve(process.cwd(), 'src', 'data', 'optimizedGalleryImages.json');
  const smallCachePath = path.resolve(process.cwd(), 'data', 'gallery_small_cache.json');
  let galleryMap: Record<string, { full: string; thumb: string }> = {};
  if (fs.existsSync(galleryManifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(galleryManifestPath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        galleryMap = parsed;
      }
    } catch {
      galleryMap = {};
    }
  }
  const smallCache = new Set<string>();
  if (!process.argv.includes('--force') && fs.existsSync(smallCachePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(smallCachePath, 'utf-8'));
      if (Array.isArray(parsed)) {
        for (const u of parsed) {
          if (typeof u === 'string' && u) smallCache.add(u);
        }
      }
    } catch {
      // Ignore corrupt cache and rebuild
    }
  }

  let gCreated = 0;
  let gSkipped = 0;
  let gSmall = 0;
  let gFailed = 0;
  const activeExtraUrls = new Set<string>();
  const pendingToProcess: Array<{ slug: string; idx: number; extraUrl: string }> = [];

  // Merge live Firestore products so gallery optimization covers newly registered products too
  let gallerySourceProducts: any[] = [...products];
  try {
    const fbCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(fbCfgPath)) {
      const fbCfg = JSON.parse(fs.readFileSync(fbCfgPath, 'utf-8'));
      const projectId = fbCfg?.projectId;
      const dbId = fbCfg?.firestoreDatabaseId;
      if (projectId && dbId) {
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/cms_content/products`;
        const fsRes = await fetch(fsUrl, { signal: AbortSignal.timeout(5000) });
        if (fsRes.ok) {
          const fsDoc = await fsRes.json();
          const values = fsDoc?.fields?.list?.arrayValue?.values;
          if (Array.isArray(values)) {
            const liveProducts = values.map((v: any) => {
              const f = v?.mapValue?.fields || {};
              const extrasRaw = f?.additionalImages?.arrayValue?.values;
              return {
                id: f?.id?.stringValue || '',
                pn: f?.pn?.stringValue || '',
                pl: f?.pl?.stringValue || '',
                pnEn: f?.pnEn?.stringValue || '',
                pnCn: f?.pnCn?.stringValue || '',
                additionalImages: Array.isArray(extrasRaw)
                  ? extrasRaw.map((x: any) => x?.stringValue || '').filter(Boolean)
                  : [],
              };
            });
            gallerySourceProducts = [...liveProducts, ...products];
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('[Image SEO] Could not read live Firestore products for gallery optimization:', err?.message || err);
  }

  for (const item of gallerySourceProducts) {
    const partNo = (item.pn || item.pl || item.pnEn || item.pnCn || item.id || '').trim();
    const slug = toProductSlug(partNo) || 'part';
    const extras: any[] = Array.isArray(item.additionalImages) ? item.additionalImages : [];

    for (let idx = 0; idx < extras.length; idx++) {
      const extraUrl = typeof extras[idx] === 'string' ? extras[idx].trim() : '';
      if (!extraUrl || !extraUrl.startsWith('http')) continue;
      if (activeExtraUrls.has(extraUrl)) continue;
      activeExtraUrls.add(extraUrl);

      const existing = galleryMap[extraUrl];
      if (existing && !process.argv.includes('--force')) {
        const fullDisk = path.resolve(process.cwd(), 'public', existing.full.replace(/^\//, ''));
        const thumbDisk = path.resolve(process.cwd(), 'public', existing.thumb.replace(/^\//, ''));
        if (fs.existsSync(fullDisk) && fs.existsSync(thumbDisk)) {
          gSkipped++;
          continue;
        }
      }

      if (smallCache.has(extraUrl)) {
        gSmall++;
        continue;
      }

      pendingToProcess.push({ slug, idx, extraUrl });
    }
  }

  // Process only brand-new uncached gallery URLs in small parallel batches
  const CONCURRENCY = 6;
  for (let i = 0; i < pendingToProcess.length; i += CONCURRENCY) {
    const batch = pendingToProcess.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async ({ slug, idx, extraUrl }) => {
        try {
          const headRes = await fetch(extraUrl, {
            method: 'HEAD',
            signal: AbortSignal.timeout(8000),
          });
          const contentLen = Number(headRes.headers.get('content-length') || 0);
          if (headRes.ok && contentLen > 0 && contentLen <= 350 * 1024) {
            smallCache.add(extraUrl);
            gSmall++;
            return;
          }

          const { default: sharp } = await import('sharp');
          const res = await fetch(extraUrl, { signal: AbortSignal.timeout(12000) });
          if (!res.ok) {
            gFailed++;
            return;
          }
          const inputBuf = Buffer.from(await res.arrayBuffer());
          if (inputBuf.length <= 350 * 1024) {
            smallCache.add(extraUrl);
            gSmall++;
            return;
          }

          const fileBase = `${slug}-extra-${idx + 1}`;
          const fullRel = `/product-images/gallery/${fileBase}.jpg`;
          const thumbRel = `/product-images/gallery/${fileBase}-thumb.jpg`;
          const fullDisk = path.join(GALLERY_DIR, `${fileBase}.jpg`);
          const thumbDisk = path.join(GALLERY_DIR, `${fileBase}-thumb.jpg`);

          await sharp(inputBuf)
            .rotate()
            .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 82, progressive: true, mozjpeg: true })
            .toFile(fullDisk);

          await sharp(inputBuf)
            .rotate()
            .resize({ width: 280, height: 280, fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 76, mozjpeg: true })
            .toFile(thumbDisk);

          galleryMap[extraUrl] = { full: fullRel, thumb: thumbRel };
          gCreated++;
        } catch (err: any) {
          console.warn(`[Image SEO] Error optimizing gallery image ${slug}#${idx + 1}:`, err?.message || err);
          gFailed++;
        }
      })
    );
  }

  const prunedGalleryMap: Record<string, { full: string; thumb: string }> = {};
  for (const key of Object.keys(galleryMap).sort()) {
    if (activeExtraUrls.has(key)) {
      prunedGalleryMap[key] = galleryMap[key];
    }
  }
  fs.writeFileSync(galleryManifestPath, JSON.stringify(prunedGalleryMap, null, 2), 'utf-8');

  const prunedSmallCache = Array.from(smallCache)
    .filter((u) => activeExtraUrls.has(u))
    .sort();
  fs.mkdirSync(path.dirname(smallCachePath), { recursive: true });
  fs.writeFileSync(smallCachePath, JSON.stringify(prunedSmallCache, null, 2), 'utf-8');

  const gFailNote = gFailed > 0 ? `, ${gFailed} failed` : '';
  console.log(`[Image SEO] Gallery images optimized: ${gCreated} created, ${gSkipped} cached, ${gSmall} already small${gFailNote} (manifest: ${Object.keys(prunedGalleryMap).length} items).`);
}

main().catch((err) => {
  console.error('[Image SEO] Fatal error:', err);
  process.exit(1);
});

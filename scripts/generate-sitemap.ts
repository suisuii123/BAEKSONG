/**
 * ============================================================================
 * [Sitemap.xml Generator Script]
 * ----------------------------------------------------------------------------
 * CMS 데이터(data/cms_persistent_data.json)의 실제 검증된 제품 목록을 기반으로
 * Google, Naver, Bing 검색엔진 표준 sitemap.xml 파일을
 * /public/sitemap.xml 및 /dist/sitemap.xml 에 자동 생성 및 갱신합니다.
 *
 * [SEO 핵심 원칙]
 * 1. Netlify 실제 대표 도메인(https://baeksongeng.com)으로 완전 통일합니다.
 * 2. 워터마크가 합성된 자사 도메인 제품 이미지(https://baeksongeng.com/product-images/{slug}.jpg)를
 *    sitemap <image:loc> 및 개별 상품 페이지에 연결하여 구글 이미지 검색에 제품 사진이 뜨도록 합니다.
 * 3. 홈페이지 루트(index.html)에는 숨겨진 sr-only 제품 이미지 덤프를 넣지 않고
 *    개별 상품 상세 페이지(/product/{slug}/)로 깔끔한 링크만 제공하여
 *    구글이 제품 번호 검색 시 홈(로고)이 아닌 개별 상품 페이지와 제품 사진을 노출하도록 합니다.
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import { products, getProductImageSrc, getProductImageAlt, toProductSlug } from '../src/data/products';

export const BASE_URL = 'https://baeksongeng.com';
const TODAY = new Date().toISOString().split('T')[0];

export interface SitemapProduct {
  pn: string;
  slug: string;
  name: string;
  maker?: string;
  spec?: string;
  categoryName?: string;
  imageUrl?: string;
}

export interface SectionSeoMeta {
  nav: string;
  path: string;
  title: string;
  heading: string;
  description: string;
  priority: string;
  changefreq: string;
}

export const SECTIONS_META: SectionSeoMeta[] = [
  {
    nav: 'about',
    path: '/about/',
    title: '회사소개 | (주)백송이엔지 - 반도체 장비 메탈 부품 정밀가공',
    heading: '(주)백송이엔지 회사소개',
    description: '(주)백송이엔지 기업 개요, 경영 이념, 회사 연혁 및 반도체 장비 메탈 부품 초정밀 5축 가공 사업 소개.',
    priority: '0.9',
    changefreq: 'weekly',
  },
  {
    nav: 'orgchart',
    path: '/orgchart/',
    title: '조직도 | (주)백송이엔지 - 반도체 장비 메탈 부품 정밀가공',
    heading: '(주)백송이엔지 조직도',
    description: '(주)백송이엔지 경영관리부, 생산부, 품질관리부, 기술연구소 체계적 전담 조직 구성 안내.',
    priority: '0.8',
    changefreq: 'monthly',
  },
  {
    nav: 'equipment',
    path: '/equipment/',
    title: '설비현황 | (주)백송이엔지 - 5축 MCT 및 3D CMM 검사 설비',
    heading: '(주)백송이엔지 가공 및 검사 설비현황',
    description: 'DN Solutions 5축 및 수직형 머시닝센터(VM 960L, MYNX 7500/6500, DNM 5700) 및 3D CMM 정밀 측정 장비 현황.',
    priority: '0.8',
    changefreq: 'monthly',
  },
  {
    nav: 'products',
    path: '/products/',
    title: '제품소개 | (주)백송이엔지 - TEL, AMAT, LAM 반도체 장비 부품',
    heading: '(주)백송이엔지 반도체 장비 정밀가공 제품 카탈로그',
    description: 'Tokyo Electron(TEL), Applied Materials(AMAT), Lam Research 200mm/300mm Chamber, Liner, Plate, Electrode 초정밀 메탈 부품 카탈로그.',
    priority: '0.9',
    changefreq: 'daily',
  },
  {
    nav: 'contact',
    path: '/contact/',
    title: '찾아오시는 길 및 견적문의 | (주)백송이엔지',
    heading: '(주)백송이엔지 찾아오시는 길 및 가공 견적 상담',
    description: '인천 남동국가산업단지 (주)백송이엔지 제1·2공장 위치 안내, 전화/팩스/이메일 및 CAD 도면 견적 문의.',
    priority: '0.8',
    changefreq: 'monthly',
  },
];

function resolveLocalOrRemoteImage(slug: string, rawImgSrc: string): string {
  const localWatermarked = path.resolve(process.cwd(), 'public', 'product-images', `${slug}.jpg`);
  if (slug && fs.existsSync(localWatermarked)) {
    return `${BASE_URL}/product-images/${slug}.jpg`;
  }
  if (!rawImgSrc || !rawImgSrc.trim()) return '';
  if (rawImgSrc.startsWith('http://') || rawImgSrc.startsWith('https://')) {
    return rawImgSrc;
  }
  const cleanRel = rawImgSrc.replace(/^\//, '');
  const publicFile = path.resolve(process.cwd(), 'public', cleanRel);
  return fs.existsSync(publicFile) ? `${BASE_URL}/${cleanRel}` : '';
}

export function getAllProducts(): SitemapProduct[] {
  const list: SitemapProduct[] = [];
  const seenSlugs = new Set<string>();

  // 1. CMS 영구 데이터 파일에서 실제 등록된 최신 제품 로드
  try {
    const cmsPath = path.resolve(process.cwd(), 'data', 'cms_persistent_data.json');
    if (fs.existsSync(cmsPath)) {
      const raw = fs.readFileSync(cmsPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.products)) {
        for (const item of parsed.products) {
          const partNo = (item.pn || item.pl || item.pnEn || item.pnCn || '').trim();
          const slug = toProductSlug(partNo);
          const resolvedImg = resolveLocalOrRemoteImage(slug, item.imageUrl || '');
          if (partNo && slug && !seenSlugs.has(slug) && resolvedImg) {
            seenSlugs.add(slug);
            list.push({
              pn: partNo,
              slug,
              name: item.title || item.titleEn || item.name || partNo,
              maker: item.maker || item.makerEn || 'Applied Materials',
              spec: item.spec || item.description || item.categoryName || '반도체 장비 메탈 정밀가공 부품',
              categoryName: item.categoryName || '',
              imageUrl: resolvedImg,
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('[SEO] Failed to parse CMS persistent data:', err);
  }

  // 2. static products 데이터 중 실제 이미지 파일이 존재하는 항목만 보조 병합
  for (const item of products) {
    const partNo = (item.pn || '').trim();
    const slug = toProductSlug(partNo);
    const resolvedImg = resolveLocalOrRemoteImage(slug, getProductImageSrc(item));
    if (partNo && slug && !seenSlugs.has(slug) && resolvedImg) {
      seenSlugs.add(slug);
      list.push({
        pn: partNo,
        slug,
        name: item.name,
        maker: item.maker,
        spec: item.spec,
        categoryName: item.categoryName,
        imageUrl: resolvedImg,
      });
    }
  }

  return list;
}

export function escapeXml(unsafe: string): string {
  return (unsafe || '').replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}

export function generateSitemapXml(): string {
  const allProducts = getAllProducts();

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
  xml += `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n\n`;

  // 1. 홈페이지 대표 메인 URL
  xml += `  <!-- Main Website Entry -->\n`;
  xml += `  <url>\n`;
  xml += `    <loc>${BASE_URL}/</loc>\n`;
  xml += `    <lastmod>${TODAY}</lastmod>\n`;
  xml += `    <changefreq>daily</changefreq>\n`;
  xml += `    <priority>1.0</priority>\n`;
  xml += `  </url>\n\n`;

  // 2. 주요 메뉴 정적 페이지 URL
  xml += `  <!-- Main Section Pages -->\n`;
  SECTIONS_META.forEach((sec) => {
    xml += `  <url>\n`;
    xml += `    <loc>${BASE_URL}${sec.path}</loc>\n`;
    xml += `    <lastmod>${TODAY}</lastmod>\n`;
    xml += `    <changefreq>${sec.changefreq}</changefreq>\n`;
    xml += `    <priority>${sec.priority}</priority>\n`;
    xml += `  </url>\n`;
  });
  xml += `\n`;

  // 3. 실제 이미지가 검증된 전체 제품 개별 정적 페이지 URL (/product/{slug}/) 및 워터마크 합성 제품 이미지
  xml += `  <!-- Verified Product Pages (${allProducts.length} items) -->\n`;
  allProducts.forEach((product) => {
    const productUrl = `${BASE_URL}/product/${product.slug}/`;
    const fullImgUrl = product.imageUrl || `${BASE_URL}/product-images/${product.slug}.jpg`;
    const imgTitle = `${product.pn} | Baeksong Eng - ${product.name} ${product.maker || ''}`.trim();

    xml += `  <url>\n`;
    xml += `    <loc>${productUrl}</loc>\n`;
    xml += `    <lastmod>${TODAY}</lastmod>\n`;
    xml += `    <changefreq>weekly</changefreq>\n`;
    xml += `    <priority>0.85</priority>\n`;
    xml += `    <image:image>\n`;
    xml += `      <image:loc>${escapeXml(fullImgUrl)}</image:loc>\n`;
    xml += `      <image:title>${escapeXml(imgTitle)}</image:title>\n`;
    xml += `      <image:caption>${escapeXml(product.pn)} ${escapeXml(product.name)} - Baeksong Eng ((주)백송이엔지)</image:caption>\n`;
    xml += `    </image:image>\n`;
    xml += `  </url>\n`;
  });

  xml += `</urlset>\n`;
  return xml;
}

export function updateSitemapFiles(): string {
  const allProducts = getAllProducts();
  const sitemapContent = generateSitemapXml();
  try {
    const publicPath = path.resolve(process.cwd(), 'public', 'sitemap.xml');
    fs.writeFileSync(publicPath, sitemapContent, 'utf-8');
  } catch (e) {
    console.warn('[SEO] Failed to update public/sitemap.xml:', e);
  }

  try {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      const distPath = path.resolve(distDir, 'sitemap.xml');
      fs.writeFileSync(distPath, sitemapContent, 'utf-8');
    }
  } catch (e) {
    console.warn('[SEO] Failed to update dist/sitemap.xml:', e);
  }

  try {
    syncIndexHtmlWithProducts(allProducts);
  } catch (e) {
    console.warn('[SEO] Failed to sync index.html with products:', e);
  }

  return sitemapContent;
}

export function syncIndexHtmlWithProducts(productsList: SitemapProduct[]): void {
  // 홈페이지(/)에는 개별 상품 덤프(sr-only 이미지/제품 스키마)를 넣지 않아
  // 구글이 부품번호 검색 시 홈페이지 로고 대신 개별 상품 페이지(/product/{slug}/)와 제품 사진을 연결하도록 합니다.
  const homeCatalogPointerJsonLd = `<!-- START_SCHEMA_PRODUCT_JSONLD -->
    <script type="application/ld+json" id="schema-products-catalog">
${JSON.stringify(
  {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${BASE_URL}/products/#webpage`,
    "url": `${BASE_URL}/products/`,
    "name": "백송이엔지 반도체 장비 메탈 부품 정밀가공 카탈로그",
    "description": "Tokyo Electron(TEL), Applied Materials(AMAT), LAM Research 반도체 장비 200mm/300mm 메탈 부품 초정밀 가공 카탈로그",
    "isPartOf": { "@id": `${BASE_URL}/#website` }
  },
  null,
  2
)}
    </script>
    <!-- END_SCHEMA_PRODUCT_JSONLD -->`;

  const productLinksHtml = productsList
    .map(
      (product) =>
        `        <li><a href="${BASE_URL}/product/${product.slug}/">${escapeXml(product.pn)} ${escapeXml(product.name)} (${escapeXml(product.maker || '')})</a></li>`
    )
    .join('\n');

  const crawlerLinksNav = `<!-- START_SEO_PRODUCT_CRAWLER_CATALOG -->
    <nav class="sr-only" aria-label="반도체 장비 정밀가공 부품 상세 페이지 목록">
      <ul>
${productLinksHtml}
      </ul>
    </nav>
    <!-- END_SEO_PRODUCT_CRAWLER_CATALOG -->`;

  const targetFiles = [
    path.resolve(process.cwd(), 'index.html'),
    path.resolve(process.cwd(), 'dist', 'index.html')
  ];

  for (const filePath of targetFiles) {
    if (!fs.existsSync(filePath)) continue;
    let html = fs.readFileSync(filePath, 'utf-8');

    if (html.includes('<!-- START_SCHEMA_PRODUCT_JSONLD -->')) {
      html = html.replace(/<!-- START_SCHEMA_PRODUCT_JSONLD -->[\s\S]*?<!-- END_SCHEMA_PRODUCT_JSONLD -->/, homeCatalogPointerJsonLd);
    } else {
      html = html.replace('</head>', `  ${homeCatalogPointerJsonLd}\n  </head>`);
    }

    if (html.includes('<!-- START_SEO_PRODUCT_CRAWLER_CATALOG -->')) {
      html = html.replace(/<!-- START_SEO_PRODUCT_CRAWLER_CATALOG -->[\s\S]*?<!-- END_SEO_PRODUCT_CRAWLER_CATALOG -->/, crawlerLinksNav);
    } else {
      html = html.replace('</nav>', `</nav>\n    ${crawlerLinksNav}`);
    }

    fs.writeFileSync(filePath, html, 'utf-8');
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('generate-sitemap.ts');

if (isDirectRun) {
  updateSitemapFiles();
  console.log(`[SEO] sitemap.xml and index.html links updated successfully (${getAllProducts().length} verified products).`);
}

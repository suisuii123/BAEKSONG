/**
 * ============================================================================
 * [Static SEO Pre-renderer for Netlify & Static Hosting]
 * ----------------------------------------------------------------------------
 * vite build 직후 dist/index.html을 기반으로
 * 1) 주요 섹션 페이지 (/about/, /orgchart/, /equipment/, /products/, /contact/)
 * 2) 실제 등록된 전체 제품 개별 상세 페이지 (/product/{slug}/)
 * 각각에 고유한 <title>, <meta description>, 자기참조 <link rel="canonical">,
 * OpenGraph 이미지, Schema.org Product JSON-LD, 그리고 <div id="root"> 내부에
 * 완전히 노출되는(non-hidden, visible) 고화질 제품 카드 마크업을 생성합니다.
 *
 * 효과:
 * - 구글 이미지 봇이 각 제품 상세 페이지(/product/0021-36743/)를 방문할 때
 *   로고(B)가 아닌 '워터마크가 적용된 실제 제품 사진'을 페이지의 대표 이미지로 즉시 색인합니다.
 * - 구글 이미지에서 클릭해 들어오면 React가 즉시 해당 제품 1개만 필터링해 화면에 표시합니다.
 * ============================================================================
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  BASE_URL,
  SECTIONS_META,
  getAllProducts,
  escapeXml,
  SitemapProduct,
  SectionSeoMeta,
} from './generate-sitemap';
import { getProductImageAlt } from '../src/data/products';

function replaceMetaTags(
  baseHtml: string,
  opts: {
    title: string;
    description: string;
    canonicalUrl: string;
    ogImage: string;
    jsonLdBlock?: string;
    crawlerBlock?: string;
    rootInnerHtml: string;
    initScript: string;
  }
): string {
  let html = baseHtml;
  const safeTitle = escapeXml(opts.title);
  const safeDesc = escapeXml(opts.description);
  const safeUrl = escapeXml(opts.canonicalUrl);
  const safeImg = escapeXml(opts.ogImage);

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`);
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${safeUrl}" />`
  );
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:url" content="${safeUrl}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:image" content="${safeImg}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:image" content="${safeImg}" />`
  );

  if (opts.jsonLdBlock && html.includes('<!-- START_SCHEMA_PRODUCT_JSONLD -->')) {
    html = html.replace(
      /<!-- START_SCHEMA_PRODUCT_JSONLD -->[\s\S]*?<!-- END_SCHEMA_PRODUCT_JSONLD -->/,
      opts.jsonLdBlock
    );
  }

  if (opts.crawlerBlock !== undefined && html.includes('<!-- START_SEO_PRODUCT_CRAWLER_CATALOG -->')) {
    html = html.replace(
      /<!-- START_SEO_PRODUCT_CRAWLER_CATALOG -->[\s\S]*?<!-- END_SEO_PRODUCT_CRAWLER_CATALOG -->/,
      opts.crawlerBlock
    );
  }

  // <div id="root"></div> 안에 초기 visible SSR/Prerender 마크업을 주입 (React 마운트 시 자동 교체)
  html = html.replace(
    /<div\s+id="root"\s*><\/div>/,
    `<div id="root">\n${opts.rootInnerHtml}\n    </div>`
  );

  // React 초기 진입 상태 주입
  html = html.replace('</head>', `    <script>${opts.initScript}</script>\n  </head>`);

  return html;
}

function buildSectionPage(
  baseHtml: string,
  sec: SectionSeoMeta,
  productsList: SitemapProduct[]
): string {
  const canonicalUrl = `${BASE_URL}${sec.path}`;
  const isProductsSection = sec.nav === 'products';

  if (isProductsSection) {
    const firstImg =
      productsList[0]?.imageUrl || `${BASE_URL}/hero/hero_slide_1.jpg`;

    const schemaProducts = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      '@id': `${BASE_URL}/products/#catalog`,
      name: '백송이엔지 반도체 장비 메탈 부품 정밀가공 품목',
      description: sec.description,
      numberOfItems: productsList.length,
      itemListElement: productsList.map((product, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${product.pn} ${product.name}`,
        url: `${BASE_URL}/product/${product.slug}/`,
        image: product.imageUrl || `${BASE_URL}/product-images/${product.slug}.jpg`,
      })),
    };

    const jsonLdBlock = `<!-- START_SCHEMA_PRODUCT_JSONLD -->
    <script type="application/ld+json" id="schema-products-catalog">
${JSON.stringify(schemaProducts, null, 2)}
    </script>
    <!-- END_SCHEMA_PRODUCT_JSONLD -->`;

    const cardsHtml = productsList
      .map((product) => {
        const imgUrl = product.imageUrl || `${BASE_URL}/product-images/${product.slug}.jpg`;
        const altText = getProductImageAlt(product);
        return `        <article style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:16px;">
          <a href="${BASE_URL}/product/${product.slug}/" style="text-decoration:none;color:inherit;display:block;">
            <img src="${escapeXml(imgUrl)}" alt="${escapeXml(altText)}" width="600" height="400" loading="eager" style="width:100%;height:auto;border-radius:10px;" />
            <h2 style="font-size:18px;font-weight:700;margin:12px 0 4px;">${escapeXml(product.name)}</h2>
            <p style="font-family:monospace;font-weight:700;color:#047857;margin:0 0 4px;">P/N: ${escapeXml(product.pn)}</p>
            <p style="font-size:13px;color:#475569;margin:0;">${escapeXml(product.maker || '')}</p>
          </a>
        </article>`;
      })
      .join('\n');

    const rootInnerHtml = `      <main style="max-width:1200px;margin:0 auto;padding:96px 20px 48px;font-family:sans-serif;color:#0f172a;">
        <h1 style="font-size:32px;font-weight:800;text-align:center;margin:0 0 12px;">${escapeXml(sec.heading)}</h1>
        <p style="text-align:center;color:#475569;margin:0 0 32px;">${escapeXml(sec.description)}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:24px;">
${cardsHtml}
        </div>
      </main>`;

    return replaceMetaTags(baseHtml, {
      title: sec.title,
      description: sec.description,
      canonicalUrl,
      ogImage: firstImg,
      jsonLdBlock,
      crawlerBlock: '',
      rootInnerHtml,
      initScript: `window.__INITIAL_NAV__="products";`,
    });
  }

  const sectionJsonLd = `<!-- START_SCHEMA_PRODUCT_JSONLD -->
    <script type="application/ld+json" id="schema-section-page">
${JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: sec.title,
    description: sec.description,
    isPartOf: { '@id': `${BASE_URL}/#website` },
    inLanguage: 'ko-KR',
  },
  null,
  2
)}
    </script>
    <!-- END_SCHEMA_PRODUCT_JSONLD -->`;

  const rootInnerHtml = `      <main style="max-width:960px;margin:0 auto;padding:96px 20px 48px;font-family:sans-serif;color:#0f172a;">
        <h1 style="font-size:32px;font-weight:800;margin:0 0 16px;">${escapeXml(sec.heading)}</h1>
        <p style="font-size:16px;line-height:1.7;color:#334155;">${escapeXml(sec.description)}</p>
        <img src="${BASE_URL}/hero/hero_slide_1.jpg" alt="${escapeXml(sec.heading)}" width="1200" height="675" style="width:100%;height:auto;border-radius:16px;margin-top:24px;" />
      </main>`;

  return replaceMetaTags(baseHtml, {
    title: sec.title,
    description: sec.description,
    canonicalUrl,
    ogImage: `${BASE_URL}/hero/hero_slide_1.jpg`,
    jsonLdBlock: sectionJsonLd,
    crawlerBlock: '',
    rootInnerHtml,
    initScript: `window.__INITIAL_NAV__=${JSON.stringify(sec.nav)};`,
  });
}

function buildProductPage(baseHtml: string, product: SitemapProduct, productsList: SitemapProduct[]): string {
  const canonicalUrl = `${BASE_URL}/product/${product.slug}/`;
  const fullImgUrl = product.imageUrl || `${BASE_URL}/product-images/${product.slug}.jpg`;
  const altText = getProductImageAlt(product);
  const maker = product.maker || 'Applied Materials';
  const spec = product.spec || product.categoryName || '반도체 장비 메탈 부품 정밀가공';
  const title = `${product.pn} | Baeksong Eng`;
  const description = `${product.pn} ${product.name} (${maker}) - ${spec}. 반도체 장비 메탈 부품 초정밀 5축 가공 전문기업 (주)백송이엔지 (Baeksong Eng).`;

  // 동일 제조사·인접 품목을 우선 연결해 구글봇이 전체 40개 제품 페이지를 빠짐없이 크롤링하도록 내부 링크 구성
  const otherProducts = productsList.filter((p) => p.slug !== product.slug);
  const sameMaker = otherProducts.filter((p) => (p.maker || '') === maker);
  const diffMaker = otherProducts.filter((p) => (p.maker || '') !== maker);
  const relatedProducts = [...sameMaker, ...diffMaker].slice(0, 8);

  const productSchema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: 'ko-KR',
        isPartOf: { '@id': `${BASE_URL}/#website` },
        primaryImageOfPage: {
          '@type': 'ImageObject',
          '@id': `${canonicalUrl}#primaryimage`,
          url: fullImgUrl,
          contentUrl: fullImgUrl,
          caption: `${product.pn} ${product.name} (${maker}) - Baeksong Eng`,
          representativeOfPage: true,
        },
        mainEntity: {
          '@type': 'Thing',
          name: `${product.pn} ${product.name}`,
          alternateName: product.pn,
          identifier: product.pn,
          image: fullImgUrl,
          description,
          url: canonicalUrl,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: '백송이엔지',
            item: `${BASE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: '제품',
            item: `${BASE_URL}/products/`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${product.pn} ${product.name}`,
            item: canonicalUrl,
          },
        ],
      },
    ],
  };

  const jsonLdBlock = `<!-- START_SCHEMA_PRODUCT_JSONLD -->
    <script type="application/ld+json" id="schema-product-detail">
${JSON.stringify(productSchema, null, 2)}
    </script>
    <!-- END_SCHEMA_PRODUCT_JSONLD -->`;

  const relatedLinksHtml = relatedProducts
    .map(
      (rp) =>
        `          <li style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;">
            <a href="${BASE_URL}/product/${rp.slug}/" style="text-decoration:none;color:#0f172a;display:block;">
              <strong style="display:block;font-family:monospace;color:#047857;font-size:13px;">${escapeXml(rp.pn)}</strong>
              <span style="display:block;font-size:13px;font-weight:600;margin-top:4px;">${escapeXml(rp.name)}</span>
              <span style="display:block;font-size:11px;color:#64748b;margin-top:2px;">${escapeXml(rp.maker || '')}</span>
            </a>
          </li>`
    )
    .join('\n');

  // 완전히 노출되는(non-hidden, visible) 고화질 제품 카드 HTML (구글 이미지 봇이 로고가 아닌 제품 사진을 색인하도록 보장)
  const rootInnerHtml = `      <main style="max-width:860px;margin:0 auto;padding:96px 20px 64px;font-family:sans-serif;color:#0f172a;">
        <nav aria-label="breadcrumb" style="margin-bottom:20px;font-size:13px;color:#475569;">
          <a href="${BASE_URL}/" style="color:#047857;text-decoration:none;">(주)백송이엔지</a> &gt;
          <a href="${BASE_URL}/products/" style="color:#047857;text-decoration:none;">주요 가공 제품 카탈로그</a> &gt;
          <span>${escapeXml(product.pn)}</span>
        </nav>
        <article style="background:#ffffff;border:1px solid #e2e8f0;border-radius:24px;padding:24px;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
          <figure style="margin:0 0 24px;text-align:center;">
            <img src="${escapeXml(fullImgUrl)}" alt="${escapeXml(altText)}" title="${escapeXml(altText)}" width="800" height="533" loading="eager" style="display:block;width:100%;max-width:640px;height:auto;margin:0 auto;border-radius:12px;" />
            <figcaption style="margin-top:8px;font-size:12px;color:#64748b;">${escapeXml(product.pn)} ${escapeXml(product.name)} (${escapeXml(maker)}) - Baeksong Eng ((주)백송이엔지)</figcaption>
          </figure>
          <h1 style="font-size:24px;font-weight:800;margin:0 0 12px;color:#0f172a;">${escapeXml(product.pn)} ${escapeXml(product.name)}</h1>
          <p style="margin:6px 0;font-size:15px;"><strong>부품번호(P/N):</strong> <span style="font-family:monospace;color:#047857;font-weight:700;">${escapeXml(product.pn)}</span></p>
          <p style="margin:6px 0;font-size:15px;"><strong>적용 설비/제조사(MAKER):</strong> ${escapeXml(maker)}${product.categoryName ? ` (${escapeXml(product.categoryName)})` : ''}</p>
          <p style="margin:6px 0;font-size:14px;color:#475569;"><strong>규격 및 가공 특징:</strong> ${escapeXml(spec)}. (주)백송이엔지(Baeksong Eng)는 인천 남동국가산업단지 내 5축 MCT 및 3D CMM 정밀 측정 설비를 보유하고 반도체 공정 챔버·라이너·전극 메탈 부품을 초정밀 가공·품질 검증하여 공급합니다.</p>
          <p style="margin:16px 0 0;font-size:13px;color:#64748b;">도면 견적 및 제작 문의: 032-816-3690 | <a href="${BASE_URL}/contact/" style="color:#047857;">찾아오시는 길</a></p>
        </article>
        <section aria-label="관련 정밀가공 부품" style="margin-top:36px;">
          <h2 style="font-size:18px;font-weight:700;margin:0 0 14px;color:#0f172a;">관련 반도체 장비 정밀가공 부품 (${escapeXml(maker)})</h2>
          <ul style="list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;">
${relatedLinksHtml}
          </ul>
        </section>
      </main>`;

  return replaceMetaTags(baseHtml, {
    title,
    description,
    canonicalUrl,
    ogImage: fullImgUrl,
    jsonLdBlock,
    crawlerBlock: '',
    rootInnerHtml,
    initScript: `window.__INITIAL_NAV__="products";window.__INITIAL_PN__=${JSON.stringify(product.pn)};`,
  });
}

function prerenderAll() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const baseIndexPath = path.join(distDir, 'index.html');

  if (!fs.existsSync(baseIndexPath)) {
    throw new Error('dist/index.html not found. Run vite build first.');
  }

  const baseHtml = fs.readFileSync(baseIndexPath, 'utf-8');
  const productsList = getAllProducts();
  let generatedCount = 0;

  // 1. 주요 섹션 정적 페이지 생성
  for (const sec of SECTIONS_META) {
    const outDir = path.join(distDir, sec.nav);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'index.html'),
      buildSectionPage(baseHtml, sec, productsList),
      'utf-8'
    );
    generatedCount++;
  }

  // 2. 전체 제품 정적 상세 페이지 생성
  for (const product of productsList) {
    const outDir = path.join(distDir, 'product', product.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), buildProductPage(baseHtml, product, productsList), 'utf-8');
    generatedCount++;
  }

  console.log(
    `[SEO Prerender] Generated ${generatedCount} static SEO pages (${SECTIONS_META.length} sections + ${productsList.length} products) in dist/.`
  );
}

prerenderAll();

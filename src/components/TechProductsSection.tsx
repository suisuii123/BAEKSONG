import React, { useState, useMemo, useEffect } from 'react';
import { useCMS } from '../context/CMSContext';
import { useLanguage } from '../context/LanguageContext';
import { Product } from '../types';
import { Layers, Search, X, RotateCcw, Hash } from 'lucide-react';
import { initialProducts } from '../data/initialData';
import { ProductCard } from './ProductCard';
import { ProductDetailView } from './ProductDetailView';
import { getProductImageSrc, getProductImageAlt, toProductSlug } from '../data/products';

const defaultFallbackMap: Record<string, string> = {};
(initialProducts || []).forEach((p) => {
  if (p && p.imageUrl) defaultFallbackMap[p.id] = p.imageUrl;
});

export const TechProductsSection: React.FC = () => {
  const { products, productCategories } = useCMS();
  const { t, language } = useLanguage();

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const initialPn = (window as any).__INITIAL_PN__;
      if (typeof initialPn === 'string' && initialPn.trim()) {
        return initialPn.trim();
      }
      const pathMatch = window.location.pathname.match(/^\/product\/([^/]+)\/?$/i);
      if (pathMatch && pathMatch[1]) {
        return decodeURIComponent(pathMatch[1]);
      }
      const params = new URLSearchParams(window.location.search);
      return params.get('pn') || params.get('search') || params.get('q') || params.get('product') || '';
    }
    return '';
  });

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(null);

  // Sync Search Query & Direct Product Detail URL (/product/{slug}/ or ?pn=...)
  useEffect(() => {
    const syncFromLocation = () => {
      if (typeof window === 'undefined') return;
      const pathMatch = window.location.pathname.match(/^\/product\/([^/]+)\/?$/i);
      if (pathMatch && pathMatch[1]) {
        const initialPn = (window as any).__INITIAL_PN__;
        const slugFromPath = decodeURIComponent(pathMatch[1]).toLowerCase();
        const matchedProd = products.find(
          (p) => toProductSlug(p.pn || p.pl || p.title || '') === slugFromPath
        );
        setSelectedProductSlug(slugFromPath);
        if (matchedProd) {
          setSelectedProductId(matchedProd.id);
        }
        if (typeof initialPn === 'string' && initialPn.trim()) {
          setSearchQuery(initialPn.trim());
          delete (window as any).__INITIAL_PN__;
          return;
        }
        const resolvedPn = matchedProd
          ? matchedProd.pn || matchedProd.pl || slugFromPath
          : slugFromPath;
        if (resolvedPn && resolvedPn !== searchQuery) {
          setSearchQuery(resolvedPn);
        }
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const urlPn = params.get('pn') || params.get('search') || params.get('q') || params.get('product');
      if (urlPn) {
        setSearchQuery(urlPn);
        const normQuery = urlPn.trim().toLowerCase().replace(/[\s-_]/g, '');
        const exactMatch = products.find((p) => {
          const pnVal = (p.pn || p.pl || '').toLowerCase().replace(/[\s-_]/g, '');
          return pnVal && pnVal === normQuery;
        });
        if (exactMatch) {
          setSelectedProductId(exactMatch.id);
        }
      } else {
        setSelectedProductId(null);
        setSelectedProductSlug(null);
        if (window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase() === 'products') {
          setSearchQuery('');
        }
      }
    };

    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [products]);

  // Dynamic Google & Naver Schema.org Structured Data (JSON-LD) for Products with Image SEO
  useEffect(() => {
    if (typeof document === 'undefined' || !products.length) return;

    let scriptEl = document.getElementById('baeksong-products-schema') as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = 'baeksong-products-schema';
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }

    const schemaData = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      '@id': 'https://baeksongeng.com/products/#catalog',
      name: '백송이엔지 반도체 장비 메탈 부품 정밀가공 카탈로그',
      numberOfItems: products.length,
      itemListElement: products.map((p, idx) => {
        const partNo = p.pn || p.pl || p.id;
        const slug = toProductSlug(partNo || p.title);
        const rawSeoImg = getProductImageSrc({
          pn: partNo,
          pl: p.pl,
          imageUrl: p.imageUrl || defaultFallbackMap[p.id],
        });
        const seoImg = rawSeoImg.startsWith('http')
          ? rawSeoImg
          : `https://baeksongeng.com/${rawSeoImg.replace(/^\//, '')}`;
        const seoAlt = getProductImageAlt({
          pn: partNo,
          pl: p.pl,
          name: p.title,
          title: p.title,
          maker: p.maker,
          spec: p.spec || p.description,
        });

        return {
          '@type': 'ListItem',
          position: idx + 1,
          name: `${partNo} ${p.title}`,
          url: `https://baeksongeng.com/product/${slug}/`,
          image: seoImg,
          description: seoAlt,
        };
      }),
    };

    scriptEl.textContent = JSON.stringify(schemaData);
  }, [products]);

  const categories = [
    { id: 'all', label: t.products.filterAll },
    ...(productCategories || []).map((cat) => ({
      id: cat.id,
      label: language === 'EN' ? (cat.nameEn || cat.name) : language === 'CN' ? (cat.nameCn || cat.name) : cat.name,
    })),
  ];

  // Filtering by Category & Search Query (Part Number / Title / Maker)
  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const queryNormalized = query.replace(/[\s-_]/g, '');

    return products.filter((prod) => {
      // 1. Category check
      if (activeCategory !== 'all' && prod.category !== activeCategory) {
        return false;
      }

      // 2. Search query check
      if (!query) return true;

      const pns = [
        prod.pn,
        prod.pnEn,
        prod.pnCn,
        prod.pl,
        prod.plEn,
        prod.plCn,
      ].filter(Boolean) as string[];

      const titles = [
        prod.title,
        prod.titleEn,
        prod.titleCn,
      ].filter(Boolean) as string[];

      const makers = [
        prod.maker,
        prod.makerEn,
        prod.makerCn,
      ].filter(Boolean) as string[];

      const catObj = (productCategories || []).find((c) => c.id === prod.category);
      const catNames = [
        catObj?.name,
        catObj?.nameEn,
        catObj?.nameCn,
        prod.categoryName,
        prod.categoryNameEn,
        prod.categoryNameCn,
        prod.category,
      ].filter(Boolean) as string[];

      // Check PN exact / substring / normalized match
      const isPnMatch = pns.some((pn) => {
        const pnLower = pn.toLowerCase();
        const pnNorm = pnLower.replace(/[\s-_]/g, '');
        return pnLower.includes(query) || (queryNormalized && pnNorm.includes(queryNormalized));
      });

      if (isPnMatch) return true;

      // Check Title match
      const isTitleMatch = titles.some((title) => title.toLowerCase().includes(query));
      if (isTitleMatch) return true;

      // Check Maker match
      const isMakerMatch = makers.some((m) => m.toLowerCase().includes(query));
      if (isMakerMatch) return true;

      // Check Category match
      const isCatMatch = catNames.some((c) => c.toLowerCase().includes(query));
      if (isCatMatch) return true;

      return false;
    });
  }, [products, activeCategory, searchQuery, productCategories]);

  const selectedProduct = useMemo(() => {
    if (selectedProductId) {
      const byId = products.find((p) => p.id === selectedProductId);
      if (byId) return byId;
    }
    if (selectedProductSlug) {
      return (
        products.find(
          (p) => toProductSlug(p.pn || p.pl || p.title || '') === selectedProductSlug
        ) || null
      );
    }
    return null;
  }, [products, selectedProductId, selectedProductSlug]);

  // Sync document.title when viewing a single product (/product/{slug}/ or single search match)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (selectedProduct) {
      const targetPn = selectedProduct.pn || selectedProduct.pl || selectedProduct.title;
      document.title = `${targetPn} | Baeksong Eng`;
      return;
    }
    if (searchQuery.trim() && filteredProducts.length === 1) {
      const targetPn = filteredProducts[0].pn || filteredProducts[0].pl || searchQuery.trim();
      document.title = `${targetPn} | Baeksong Eng`;
    } else if (!searchQuery.trim() && window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase() === 'products') {
      document.title = '제품소개 | (주)백송이엔지 - TEL, AMAT, LAM 반도체 장비 부품';
    }
  }, [selectedProduct, searchQuery, filteredProducts]);

  const handleSelectProduct = (prod: Product) => {
    const partNo = prod.pn || prod.pl || prod.title;
    const slug = toProductSlug(partNo || prod.id);
    setSelectedProductId(prod.id);
    setSelectedProductSlug(slug || null);
    if (typeof window !== 'undefined') {
      try {
        if (slug && window.history.pushState) {
          window.history.pushState({}, '', `/product/${slug}/`);
        }
      } catch (err) {
        console.warn('Product pushState warning:', err);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToCatalog = () => {
    setSelectedProductId(null);
    setSelectedProductSlug(null);
    setSearchQuery('');
    if (typeof window !== 'undefined' && window.history.pushState) {
      try {
        if ((window as any).__INITIAL_PN__) {
          delete (window as any).__INITIAL_PN__;
        }
        const url = new URL(window.location.href);
        url.searchParams.delete('pn');
        url.searchParams.delete('search');
        url.searchParams.delete('q');
        url.searchParams.delete('product');
        if (url.pathname.toLowerCase().startsWith('/product/')) {
          url.pathname = '/products/';
        }
        window.history.pushState({}, '', url.toString());
      } catch (err) {
        console.warn('Back to catalog pushState warning:', err);
      }
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    if (typeof window !== 'undefined' && window.history.pushState) {
      if ((window as any).__INITIAL_PN__) {
        delete (window as any).__INITIAL_PN__;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('pn');
      url.searchParams.delete('search');
      url.searchParams.delete('q');
      url.searchParams.delete('product');
      if (url.pathname.toLowerCase().startsWith('/product/')) {
        url.pathname = '/products/';
      }
      window.history.pushState({}, '', url.toString());
    }
  };

  const handleResetFilters = () => {
    setActiveCategory('all');
    handleClearSearch();
  };

  const handleCopyProductLink = (pn: string, id: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://baeksongeng.com';
    const slug = toProductSlug(pn || id);
    const link = slug ? `${origin}/product/${slug}/` : `${origin}/products/`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(link).then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2500);
      });
    }
  };

  if (selectedProduct) {
    const catObj = (productCategories || []).find((c) => c.id === selectedProduct.category);
    const selectedCategoryLabel =
      language === 'EN'
        ? catObj?.nameEn || selectedProduct.categoryNameEn || catObj?.name || selectedProduct.categoryName || selectedProduct.category
        : language === 'CN'
        ? catObj?.nameCn || selectedProduct.categoryNameCn || catObj?.name || selectedProduct.categoryName || selectedProduct.category
        : catObj?.name || selectedProduct.categoryName || selectedProduct.category;

    const sameMakerOrCat = products.filter(
      (p) =>
        p.id !== selectedProduct.id &&
        ((selectedProduct.maker && p.maker === selectedProduct.maker) ||
          p.category === selectedProduct.category)
    );
    const fallbackOthers = products.filter(
      (p) => p.id !== selectedProduct.id && !sameMakerOrCat.some((s) => s.id === p.id)
    );
    const relatedProducts = [...sameMakerOrCat, ...fallbackOthers].slice(0, 3);

    return (
      <section id="products" className="py-16 sm:py-24 bg-slate-50 relative border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <ProductDetailView
            product={selectedProduct}
            relatedProducts={relatedProducts}
            categoryLabel={selectedCategoryLabel}
            onBack={handleBackToCatalog}
            onSelectProduct={handleSelectProduct}
            onCopyLink={handleCopyProductLink}
            isCopied={copiedId === selectedProduct.id}
          />
        </div>
      </section>
    );
  }

  return (
    <section id="products" className="py-24 bg-slate-50 relative border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold mb-3">
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            <span>TECHNOLOGY & PRODUCTS</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight font-sans">
            {t.products.title}
          </h2>
          {t.products.subtitle && (
            <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
              {t.products.subtitle}
            </p>
          )}
        </div>

        {/* Search Bar - Part Number (P/N), Product Name, Maker Search */}
        <div className="max-w-2xl mx-auto mb-8">
          <div className="relative flex items-center">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
              <Search className="w-5 h-5 text-emerald-600" />
            </div>
            <input
              type="text"
              id="product-part-number-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredProducts.length === 1) {
                  e.preventDefault();
                  handleSelectProduct(filteredProducts[0]);
                }
              }}
              placeholder={t.products.searchPlaceholder || '품번(P/N), 제품명, 제조사를 입력하세요 (예: 0020-34694 / 0021-09625)'}
              className="w-full pl-11 pr-12 py-3.5 bg-white border-2 border-slate-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 rounded-2xl text-sm sm:text-base text-slate-900 placeholder:text-slate-400 font-medium shadow-sm transition-all duration-200 outline-none font-pn"
            />
            {searchQuery && (
              <button
                type="button"
                id="product-search-clear-btn"
                onClick={handleClearSearch}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                title="검색어 지우기"
              >
                <div className="p-1 rounded-full hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </div>
              </button>
            )}
          </div>

          {/* Active Search & Filter Status */}
          <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 px-2">
            <div className="flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                <strong className="text-slate-900 font-bold">{filteredProducts.length}</strong>
                {t.products.searchCount ? ` ${t.products.searchCount}` : '개의 부품'}
              </span>
              {searchQuery && (
                <span className="text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                  "{searchQuery}"
                </span>
              )}
            </div>

            {(searchQuery || activeCategory !== 'all') && (
              <button
                type="button"
                id="product-reset-filter-btn"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-600 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.products.resetSearch || '초기화'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-12">
          {categories.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                id={`product-cat-${cat.id}`}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all duration-300 border ${
                  isActive
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200 shadow-sm'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Product Cards Grid - Product Image, Title, P/N, MAKER with Automated Google Image SEO */}
        {filteredProducts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 mb-12">
            {filteredProducts.map((prod) => {
              const title =
                language === 'EN'
                  ? prod.titleEn || prod.title
                  : language === 'CN'
                  ? prod.titleCn || prod.title
                  : prod.title;

              const pn =
                language === 'EN'
                  ? prod.pnEn || prod.pn || prod.plEn || prod.pl
                  : language === 'CN'
                  ? prod.pnCn || prod.pn || prod.plCn || prod.pl
                  : prod.pn || prod.pl;

              const maker =
                language === 'EN'
                  ? prod.makerEn || prod.maker
                  : language === 'CN'
                  ? prod.makerCn || prod.maker
                  : prod.maker;

              const spec =
                language === 'EN'
                  ? prod.specEn || prod.spec || prod.descriptionEn || prod.description
                  : language === 'CN'
                  ? prod.specCn || prod.spec || prod.descriptionCn || prod.description
                  : prod.spec || prod.description;

              const catObj = (productCategories || []).find((c) => c.id === prod.category);
              const categoryLabel =
                language === 'EN'
                  ? catObj?.nameEn || prod.categoryNameEn || catObj?.name || prod.categoryName || prod.category
                  : language === 'CN'
                  ? catObj?.nameCn || prod.categoryNameCn || catObj?.name || prod.categoryName || prod.category
                  : catObj?.name || prod.categoryName || prod.category;

              const isCopied = copiedId === prod.id;

              return (
                <ProductCard
                  key={prod.id}
                  product={prod}
                  title={title}
                  pn={pn}
                  maker={maker}
                  spec={spec}
                  categoryLabel={categoryLabel}
                  isCopied={isCopied}
                  onCopyLink={handleCopyProductLink}
                  onSelectProduct={handleSelectProduct}
                />
              );
            })}
          </div>
        ) : (
          /* Empty Search State */
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-xl mx-auto shadow-sm mb-12">
            <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
              <Search className="w-7 h-7" />
            </div>
            <h4 className="text-lg font-bold text-slate-800 mb-2">
              {t.products.noResults || '일치하는 부품이 없습니다.'}
            </h4>
            <p className="text-sm text-slate-500 mb-6">
              입력하신 품번이나 검색어("<span className="font-semibold text-slate-700">{searchQuery}</span>")를 다시 확인해 주세요.
            </p>
            <button
              type="button"
              id="empty-state-reset-btn"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.products.resetSearch || '검색 초기화'}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};


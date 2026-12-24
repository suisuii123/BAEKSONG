import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Product } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useCMS } from '../context/CMSContext';
import { ProductWatermarkOverlay } from './ProductWatermarkOverlay';
import {
  getProductImageSrc,
  getProductImageAlt,
  isPreWatermarkedImageSrc,
} from '../data/products';
import optimizedGalleryMapRaw from '../data/optimizedGalleryImages.json';

const OPTIMIZED_GALLERY_MAP = (optimizedGalleryMapRaw || {}) as Record<
  string,
  { full: string; thumb: string }
>;
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Mail,
  Link2,
  Check,
  Copy,
  ImageOff,
} from 'lucide-react';

interface ProductDetailViewProps {
  product: Product;
  relatedProducts: Product[];
  categoryLabel?: string;
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
  onCopyLink: (pn: string, id: string) => void;
  isCopied: boolean;
}

interface GalleryImageItem {
  src: string;
  thumbSrc: string;
  fallbackSrc?: string;
  alt: string;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  relatedProducts,
  categoryLabel,
  onBack,
  onSelectProduct,
  onCopyLink,
  isCopied,
}) => {
  const { language } = useLanguage();
  const { setIsQuoteModalOpen, setQuotePrefillMessage, productCategories } = useCMS();

  const title =
    language === 'EN'
      ? product.titleEn || product.title
      : language === 'CN'
      ? product.titleCn || product.title
      : product.title;

  const partNumber =
    (language === 'EN'
      ? product.pnEn || product.pn || product.plEn || product.pl
      : language === 'CN'
      ? product.pnCn || product.pn || product.plCn || product.pl
      : product.pn || product.pl) || '';

  const makerName =
    (language === 'EN'
      ? product.makerEn || product.maker
      : language === 'CN'
      ? product.makerCn || product.maker
      : product.maker) || 'Applied Materials';

  const baseAlt = getProductImageAlt({
    pn: partNumber,
    pl: product.pl,
    name: title,
    title,
    maker: makerName,
    spec: title,
  });

  // Build ordered gallery list: primary image + any CMS additionalImages (deduplicated)
  const galleryImages = useMemo<GalleryImageItem[]>(() => {
    const primarySrc = getProductImageSrc({
      pn: partNumber,
      pl: product.pl,
      imageUrl: product.imageUrl,
    });

    const items: GalleryImageItem[] = [];
    const seen = new Set<string>();

    if (primarySrc) {
      seen.add(primarySrc);
      if (product.imageUrl) seen.add(product.imageUrl);
      items.push({
        src: primarySrc,
        thumbSrc: primarySrc,
        fallbackSrc: product.imageUrl && product.imageUrl !== primarySrc ? product.imageUrl : undefined,
        alt: baseAlt,
      });
    }

    const extras = Array.isArray(product.additionalImages) ? product.additionalImages : [];
    extras.forEach((rawUrl, index) => {
      const trimmed = (rawUrl || '').trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      const optimized = OPTIMIZED_GALLERY_MAP[trimmed];
      items.push({
        src: optimized?.full || trimmed,
        thumbSrc: optimized?.thumb || optimized?.full || trimmed,
        fallbackSrc: optimized ? trimmed : undefined,
        alt: `${baseAlt} - 사진 ${index + 2}`,
      });
    });

    return items;
  }, [product, partNumber, baseAlt]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [fallbackIndices, setFallbackIndices] = useState<Record<number, boolean>>({});
  const [brokenIndices, setBrokenIndices] = useState<Record<number, boolean>>({});
  const [loadedMainIndices, setLoadedMainIndices] = useState<Record<number, boolean>>({});
  const [loadedThumbIndices, setLoadedThumbIndices] = useState<Record<number, boolean>>({});
  const [pnCopied, setPnCopied] = useState(false);

  const thumbStripRef = useRef<HTMLDivElement | null>(null);
  const thumbBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Reset active photo when product changes
  useEffect(() => {
    setActiveIndex(0);
    setFallbackIndices({});
    setBrokenIndices({});
    setLoadedMainIndices({});
    setLoadedThumbIndices({});
    if (thumbStripRef.current) {
      thumbStripRef.current.scrollTo({ left: 0 });
    }
  }, [product.id]);

  const safeIndex = activeIndex < galleryImages.length ? activeIndex : 0;

  // Preload adjacent slides so prev/next clicks feel instantaneous
  useEffect(() => {
    if (galleryImages.length <= 1 || typeof window === 'undefined') return;
    const indicesToPreload = [
      (safeIndex + 1) % galleryImages.length,
      (safeIndex - 1 + galleryImages.length) % galleryImages.length,
    ];
    indicesToPreload.forEach((idx) => {
      const item = galleryImages[idx];
      const preloadSrc = fallbackIndices[idx] && item?.fallbackSrc ? item.fallbackSrc : item?.src;
      if (!preloadSrc) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = preloadSrc;
    });
  }, [safeIndex, galleryImages, fallbackIndices]);

  // Keep the active thumbnail & bottom scrollbar synced whenever arrow buttons or thumbnails are clicked
  useEffect(() => {
    const container = thumbStripRef.current;
    const activeBtn = thumbBtnRefs.current[safeIndex];
    if (!container || !activeBtn) return;

    const containerRect = container.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const btnCenterOffset =
      btnRect.left - containerRect.left + container.scrollLeft + btnRect.width / 2;
    const targetLeft = btnCenterOffset - container.clientWidth / 2;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const clampedLeft = Math.max(0, Math.min(targetLeft, maxScroll));

    container.scrollTo({
      left: clampedLeft,
      behavior: 'smooth',
    });
  }, [safeIndex, product.id, galleryImages.length]);
  const activeItem = galleryImages[safeIndex];
  const resolvedActiveSrc = activeItem
    ? fallbackIndices[safeIndex] && activeItem.fallbackSrc
      ? activeItem.fallbackSrc
      : activeItem.src
    : '';
  const showActiveWatermark =
    resolvedActiveSrc !== '' &&
    (!isPreWatermarkedImageSrc(resolvedActiveSrc) || !!fallbackIndices[safeIndex]);

  const handlePrevImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
  };

  const handleNextImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % galleryImages.length);
  };

  const handleCopyPartNo = () => {
    if (!partNumber || !navigator.clipboard) return;
    navigator.clipboard.writeText(partNumber).then(() => {
      setPnCopied(true);
      setTimeout(() => setPnCopied(false), 2000);
    });
  };

  const handleSendInquiry = () => {
    const prefillLines = [
      `[제품 견적 / 제작 문의]`,
      `Maker : ${makerName}`,
      `Part no : ${partNumber || '-'}`,
      `Description : ${title}`,
      ``,
      `요청 수량 / 희망 납기 / 추가 문의사항을 입력해 주세요:`,
    ];
    setQuotePrefillMessage(prefillLines.join('\n'));
    setIsQuoteModalOpen(true);
  };

  const labels = {
    backToList:
      language === 'EN' ? 'All Products' : language === 'CN' ? '全部产品' : '전체 제품 목록',
    sendInquiry:
      language === 'EN' ? 'Send Inquiry' : language === 'CN' ? '发送询盘' : '견적 문의하기',
    copyLink:
      language === 'EN' ? 'Copy Link' : language === 'CN' ? '复制链接' : '제품 링크 복사',
    copiedLink:
      language === 'EN' ? 'Link Copied' : language === 'CN' ? '已复制链接' : '링크 복사됨',
    relatedHeading:
      language === 'EN'
        ? 'Related Precision Parts'
        : language === 'CN'
        ? '相关精密加工零件'
        : '관련 정밀가공 제품',
  };

  return (
    <div id="product-detail-view" className="max-w-6xl mx-auto">
      {/* Top Clean Breadcrumb Navigation (Zero-pill unboxed metadata) */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-slate-200">
        <button
          type="button"
          id="product-detail-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:border-emerald-600 hover:text-emerald-700 text-slate-700 text-sm font-semibold transition-colors cursor-pointer min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="whitespace-nowrap">{labels.backToList}</span>
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm text-slate-500">
          <button
            type="button"
            onClick={onBack}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            {labels.backToList}
          </button>
          {categoryLabel && (
            <>
              <span aria-hidden="true">/</span>
              <span className="text-slate-600 font-medium">{categoryLabel}</span>
            </>
          )}
          {partNumber && (
            <>
              <span aria-hidden="true">/</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{partNumber}</span>
            </>
          )}
        </nav>
      </div>

      {/* Main 2-Column Product Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* LEFT COLUMN: Large Showcase Image + Clickable Thumbnail Strip */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative bg-white border border-slate-200 rounded-2xl overflow-hidden aspect-[4/3] flex items-center justify-center p-4 sm:p-8">
            {activeItem && !brokenIndices[safeIndex] ? (
              <>
                {!loadedMainIndices[safeIndex] && (
                  <div className="absolute inset-6 rounded-xl bg-slate-100/80 animate-pulse pointer-events-none" />
                )}
                <img
                  key={`${product.id}-${safeIndex}-${resolvedActiveSrc}`}
                  ref={(el) => {
                    if (el?.complete && el.naturalWidth > 0 && !loadedMainIndices[safeIndex]) {
                      setLoadedMainIndices((prev) => (prev[safeIndex] ? prev : { ...prev, [safeIndex]: true }));
                    }
                  }}
                  src={resolvedActiveSrc}
                  alt={activeItem.alt}
                  title={activeItem.alt}
                  decoding="async"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    setLoadedMainIndices((prev) => ({ ...prev, [safeIndex]: true }));
                  }}
                  onError={() => {
                    if (activeItem.fallbackSrc && !fallbackIndices[safeIndex]) {
                      setFallbackIndices((prev) => ({ ...prev, [safeIndex]: true }));
                    } else {
                      setBrokenIndices((prev) => ({ ...prev, [safeIndex]: true }));
                    }
                  }}
                  className={`w-full h-full object-contain select-none relative z-0 transition-opacity duration-200 ${
                    loadedMainIndices[safeIndex] ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                {showActiveWatermark && loadedMainIndices[safeIndex] && (
                  <ProductWatermarkOverlay size="lg" />
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-400 gap-2">
                <ImageOff className="w-10 h-10" />
                <span className="text-sm font-medium">{partNumber || title}</span>
              </div>
            )}

            {/* Main Viewer Prev / Next Arrows when multiple photos exist */}
            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrevImage}
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-700 hover:text-slate-900 flex items-center justify-center shadow-sm transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-700 hover:text-slate-900 flex items-center justify-center shadow-sm transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="absolute bottom-3 right-3 z-20 px-2.5 py-1 bg-slate-900/75 text-white text-xs font-mono tabular-nums rounded-lg">
                  {safeIndex + 1} / {galleryImages.length}
                </div>
              </>
            )}
          </div>

          {/* Thumbnail Selector Strip below Main Image */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handlePrevImage}
              disabled={galleryImages.length <= 1}
              aria-label="Previous thumbnail"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div
              ref={thumbStripRef}
              className="flex items-center gap-3 overflow-x-auto py-1 flex-1 scroll-smooth"
            >
              {galleryImages.map((imgItem, idx) => {
                const isActive = idx === safeIndex;
                const thumbSrc =
                  fallbackIndices[idx] && imgItem.fallbackSrc ? imgItem.fallbackSrc : imgItem.thumbSrc;
                const showThumbWatermark =
                  !isPreWatermarkedImageSrc(thumbSrc) || !!fallbackIndices[idx];
                const isThumbLoaded = !!loadedThumbIndices[idx];

                return (
                  <button
                    key={`${product.id}-thumb-${idx}`}
                    ref={(el) => {
                      thumbBtnRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`View image ${idx + 1}`}
                    aria-pressed={isActive}
                    className={`relative w-20 h-16 sm:w-24 sm:h-20 rounded-xl bg-white overflow-hidden shrink-0 flex items-center justify-center p-1.5 transition-all cursor-pointer border ${
                      isActive
                        ? 'border-slate-900 ring-2 ring-slate-900/20'
                        : 'border-slate-200 hover:border-slate-400 opacity-75 hover:opacity-100'
                    }`}
                  >
                    {!isThumbLoaded && (
                      <div className="absolute inset-1.5 rounded-lg bg-slate-100 animate-pulse pointer-events-none" />
                    )}
                    <img
                      ref={(el) => {
                        if (el?.complete && el.naturalWidth > 0 && !loadedThumbIndices[idx]) {
                          setLoadedThumbIndices((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
                        }
                      }}
                      src={thumbSrc}
                      alt={imgItem.alt}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onLoad={() => {
                        setLoadedThumbIndices((prev) => ({ ...prev, [idx]: true }));
                      }}
                      onError={() => {
                        if (imgItem.fallbackSrc && !fallbackIndices[idx]) {
                          setFallbackIndices((prev) => ({ ...prev, [idx]: true }));
                        } else {
                          setLoadedThumbIndices((prev) => ({ ...prev, [idx]: true }));
                        }
                      }}
                      className={`w-full h-full object-contain relative z-0 transition-opacity duration-200 ${
                        isThumbLoaded ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                    {showThumbWatermark && isThumbLoaded && <ProductWatermarkOverlay size="sm" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleNextImage}
              disabled={galleryImages.length <= 1}
              aria-label="Next thumbnail"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Product Title, Maker / Part no / Description, and Actions */}
        <div className="lg:col-span-5 lg:sticky lg:top-28 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          {categoryLabel && (
            <div className="text-xs font-semibold text-emerald-700 tracking-wide mb-2">
              {categoryLabel}
            </div>
          )}

          <h1
            className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug font-tech-heading"
            style={{ textWrap: 'balance' }}
          >
            {partNumber ? `${partNumber} ${title}` : title}
          </h1>

          <div className="border-t border-slate-200 my-6" />

          {/* Clean Structured Specification Rows (Maker / Part no / Description) */}
          <dl className="space-y-4 text-sm sm:text-base">
            <div className="grid grid-cols-[110px_1fr] items-baseline gap-3">
              <dt className="font-bold text-slate-900">Maker :</dt>
              <dd className="text-slate-700 font-medium">{makerName}</dd>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-center gap-3">
              <dt className="font-bold text-slate-900">Part no :</dt>
              <dd className="flex items-center gap-2 min-w-0">
                <span className="font-pn font-bold text-slate-900 tabular-nums select-all">
                  {partNumber || '-'}
                </span>
                {partNumber && (
                  <button
                    type="button"
                    onClick={handleCopyPartNo}
                    title="Part no 복사"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    {pnCopied ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-baseline gap-3">
              <dt className="font-bold text-slate-900">Description :</dt>
              <dd className="text-slate-700 leading-relaxed font-medium break-words">
                {title}
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-200 my-6" />

          {/* Primary Actions (Send Inquiry + Copy Link) */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              id="product-detail-inquiry-btn"
              onClick={handleSendInquiry}
              className="flex-1 min-w-[150px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>{labels.sendInquiry}</span>
            </button>

            <button
              type="button"
              id="product-detail-copy-link-btn"
              onClick={() => onCopyLink(partNumber || title, product.id)}
              className="px-5 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
            >
              {isCopied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-emerald-700">{labels.copiedLink}</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>{labels.copyLink}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Related Products Strip */}
      {relatedProducts.length > 0 && (
        <div className="mt-14 pt-10 border-t border-slate-200">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-6">
            {labels.relatedHeading}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {relatedProducts.map((relProd) => {
              const relTitle =
                language === 'EN'
                  ? relProd.titleEn || relProd.title
                  : language === 'CN'
                  ? relProd.titleCn || relProd.title
                  : relProd.title;
              const relPn =
                (language === 'EN'
                  ? relProd.pnEn || relProd.pn || relProd.plEn || relProd.pl
                  : language === 'CN'
                  ? relProd.pnCn || relProd.pn || relProd.plCn || relProd.pl
                  : relProd.pn || relProd.pl) || '';
              const relMaker =
                language === 'EN'
                  ? relProd.makerEn || relProd.maker
                  : language === 'CN'
                  ? relProd.makerCn || relProd.maker
                  : relProd.maker;
              const relImgSrc = getProductImageSrc({
                pn: relPn,
                pl: relProd.pl,
                imageUrl: relProd.imageUrl,
              });
              const relCat = (productCategories || []).find((c) => c.id === relProd.category);
              const relCatLabel =
                language === 'EN'
                  ? relCat?.nameEn || relProd.categoryNameEn || relCat?.name || relProd.categoryName
                  : language === 'CN'
                  ? relCat?.nameCn || relProd.categoryNameCn || relCat?.name || relProd.categoryName
                  : relCat?.name || relProd.categoryName;

              return (
                <button
                  key={relProd.id}
                  type="button"
                  onClick={() => onSelectProduct(relProd)}
                  className="text-left bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 transition-colors overflow-hidden flex flex-col cursor-pointer group"
                >
                  <div className="relative h-44 bg-white border-b border-slate-100 flex items-center justify-center p-4 w-full">
                    <img
                      src={relImgSrc}
                      alt={`${relPn} ${relTitle}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (relProd.imageUrl && e.currentTarget.src !== relProd.imageUrl) {
                          e.currentTarget.src = relProd.imageUrl;
                        }
                      }}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                    {!isPreWatermarkedImageSrc(relImgSrc) && <ProductWatermarkOverlay size="sm" />}
                  </div>
                  <div className="p-4 space-y-1">
                    {relCatLabel && (
                      <div className="text-[11px] font-medium text-slate-400">
                        {relCatLabel}
                        {relMaker ? ` · ${relMaker}` : ''}
                      </div>
                    )}
                    <div className="font-bold text-slate-900 group-hover:text-emerald-700 transition-colors text-sm truncate">
                      {relTitle}
                    </div>
                    {relPn && (
                      <div className="font-pn text-xs font-bold text-emerald-700 tabular-nums">
                        {relPn}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

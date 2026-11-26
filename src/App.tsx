import React, { useEffect } from 'react';
import { CMSProvider, useCMS } from './context/CMSContext';
import { LanguageProvider } from './context/LanguageContext';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { AboutSection } from './components/AboutSection';
import { OrgChartSection } from './components/OrgChartSection';
import { EquipmentSection } from './components/EquipmentSection';
import { TechProductsSection } from './components/TechProductsSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { QuoteCalculatorModal } from './components/QuoteCalculatorModal';
import { SEOPreviewModal } from './components/SEOPreviewModal';
import { AdminDashboardModal } from './components/admin/AdminDashboardModal';
import { DevCmsButton } from './components/DevCmsButton';

function MainContent() {
  const { activeNav, setActiveNav } = useCMS();

  useEffect(() => {
    const syncNavWithLocation = () => {
      const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
      if (cleanPath.startsWith('product/') || cleanPath === 'products') {
        setActiveNav('products');
        return;
      }
      if (['about', 'orgchart', 'equipment', 'contact'].includes(cleanPath)) {
        setActiveNav(cleanPath);
        return;
      }
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (['about', 'orgchart', 'equipment', 'products', 'contact'].includes(hash)) {
        setActiveNav(hash);
        return;
      }
      const params = new URLSearchParams(window.location.search);
      if (params.has('pn') || params.has('prod') || params.has('search') || params.has('product') || params.has('q')) {
        setActiveNav('products');
        return;
      }
      if (!cleanPath) {
        setActiveNav('home');
      }
    };

    syncNavWithLocation();
    window.addEventListener('hashchange', syncNavWithLocation);
    window.addEventListener('popstate', syncNavWithLocation);
    return () => {
      window.removeEventListener('hashchange', syncNavWithLocation);
      window.removeEventListener('popstate', syncNavWithLocation);
    };
  }, [setActiveNav]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '');
    const params = new URLSearchParams(window.location.search);
    const pnParam = params.get('pn') || params.get('search') || params.get('q') || params.get('product');
    if (cleanPath.toLowerCase().startsWith('product/') || pnParam) {
      if (pnParam) {
        document.title = `${pnParam} | Baeksong Eng`;
      }
      return; // Keep SEO pre-rendered "{P/N} | Baeksong Eng" title
    }
    const titleMap: Record<string, string> = {
      home: '백송이엔지 | (주)백송이엔지 - 반도체 장비 메탈 부품 정밀가공',
      about: '회사소개 | (주)백송이엔지 - 반도체 장비 메탈 부품 정밀가공',
      orgchart: '조직도 | (주)백송이엔지 - 반도체 장비 메탈 부품 정밀가공',
      equipment: '설비현황 | (주)백송이엔지 - 5축 MCT 및 3D CMM 검사 설비',
      products: '제품소개 | (주)백송이엔지 - TEL, AMAT, LAM 반도체 장비 부품',
      contact: '찾아오시는 길 및 견적문의 | (주)백송이엔지',
    };
    if (titleMap[activeNav]) {
      document.title = titleMap[activeNav];
    }
  }, [activeNav]);

  return (
    <main id="main-content" className="pt-20">
      {(activeNav === 'about' || activeNav === 'home' || !activeNav) && (
        <section id="about-section">
          <Hero />
          <AboutSection />
        </section>
      )}

      {activeNav === 'orgchart' && (
        <section id="orgchart-section">
          <OrgChartSection />
        </section>
      )}

      {activeNav === 'equipment' && (
        <section id="equipment-section">
          <EquipmentSection />
        </section>
      )}

      {activeNav === 'products' && (
        <section id="products-section">
          <TechProductsSection />
        </section>
      )}

      {activeNav === 'contact' && (
        <section id="contact-section">
          <ContactSection />
        </section>
      )}
    </main>
  );
}

export default function App() {
  return (
    <CMSProvider>
      <LanguageProvider>
        <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-emerald-600 selection:text-white antialiased">
          {/* Navigation Header */}
          <Header />

          {/* Dynamic Main Section according to selected menu tab */}
          <MainContent />

          {/* Corporate Footer */}
          <Footer />

          {/* Interactive Modals */}
          <QuoteCalculatorModal />
          <SEOPreviewModal />
          <AdminDashboardModal />

          {/* AI Studio / Dev Only Floating CMS Quick Launch Button */}
          <DevCmsButton />
        </div>
      </LanguageProvider>
    </CMSProvider>
  );
}

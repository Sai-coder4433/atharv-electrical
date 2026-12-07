import React from 'react';
import { ArrowRight, ShieldCheck, Zap, Award, Store, PhoneCall, MessageCircle, MapPin, Sparkles, RefreshCw, AlertCircle } from 'lucide-react';
import { HeroCarousel } from './HeroCarousel';
import { QuickCategorySection } from './QuickCategorySection';
import { ProductCard } from './ProductCard';
import { ProductCardSkeleton } from './ProductCardSkeleton';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { STORE_LOCATION_DATA } from '../../data/demoData';
import { isProductActiveForCustomer } from '../../utils/pricing';

interface HomePageProps {
  onOpenProductDetail: (product: Product) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onOpenProductDetail }) => {
  const {
    products,
    brands,
    isProductsLoading,
    isProductsError,
    productsErrorMessage,
    retryFetchProducts,
    setSelectedCategory,
    setSelectedBrand,
    setCustomerView,
    storeSettings,
  } = useApp();

  const activeProducts = React.useMemo(
    () => products.filter((p) => isProductActiveForCustomer(p)),
    [products]
  );
  const activeBrands = React.useMemo(
    () => brands.filter((b) => b.isActive !== false),
    [brands]
  );

  // Helper to sort by order fields with safe numeric fallback
  const sortByOrder = (aOrder?: number, bOrder?: number, aDisplay?: number, bDisplay?: number) => {
    const valA = aOrder !== undefined ? aOrder : (aDisplay !== undefined ? aDisplay : 9999);
    const valB = bOrder !== undefined ? bOrder : (bDisplay !== undefined ? bDisplay : 9999);
    return valA - valB;
  };

  // 1. New Arrivals Collection
  const isNewArrivalValid = (p: Product) => {
    if (!p.isNewArrival) return false;
    if (p.newArrivalExpiryDate) {
      const expiry = new Date(p.newArrivalExpiryDate).getTime();
      if (!isNaN(expiry) && expiry < Date.now()) return false;
    }
    return true;
  };

  const newArrivals = activeProducts
    .filter(isNewArrivalValid)
    .sort((a, b) => sortByOrder(a.newArrivalOrder, b.newArrivalOrder, a.displayOrder, b.displayOrder))
    .slice(0, storeSettings?.maxNewArrivalsCount || 8);

  const showNewArrivals = (storeSettings?.enableNewArrivalsSection !== false) && (newArrivals.length > 0 || isProductsLoading);

  // 2. Best Sellers Collection
  const bestSellers = activeProducts
    .filter((p) => p.isBestSeller || (p.rating && p.rating >= 4.8))
    .sort((a, b) => sortByOrder(a.bestSellerOrder, b.bestSellerOrder, a.displayOrder, b.displayOrder))
    .slice(0, 4);

  // 3. Featured Collection
  const explicitFeatured = activeProducts.filter((p) => p.isFeatured);
  const featuredProducts = (explicitFeatured.length > 0 ? explicitFeatured : (bestSellers.length > 0 ? bestSellers : activeProducts))
    .sort((a, b) => sortByOrder(a.featuredOrder, b.featuredOrder, a.displayOrder, b.displayOrder))
    .slice(0, storeSettings?.maxFeaturedCount || 4);

  // 4. Category-wise Collections
  const fansCollection = activeProducts
    .filter((p) => p.categoryId === 'fans')
    .sort((a, b) => sortByOrder(a.categoryOrder, b.categoryOrder, a.displayOrder, b.displayOrder))
    .slice(0, 4);

  const lightsCollection = activeProducts
    .filter((p) => p.categoryId === 'lights')
    .sort((a, b) => sortByOrder(a.categoryOrder, b.categoryOrder, a.displayOrder, b.displayOrder))
    .slice(0, 4);

  const switchesCollection = activeProducts
    .filter((p) => p.categoryId === 'switches')
    .sort((a, b) => sortByOrder(a.categoryOrder, b.categoryOrder, a.displayOrder, b.displayOrder))
    .slice(0, 4);

  const wiresCollection = activeProducts
    .filter((p) => p.categoryId === 'wires')
    .sort((a, b) => sortByOrder(a.categoryOrder, b.categoryOrder, a.displayOrder, b.displayOrder))
    .slice(0, 4);

  return (
    <div className="space-y-16 lg:space-y-24 pb-20">
      {/* 1. COMPACT 3-SLIDE HERO CAROUSEL */}
      <ErrorBoundary sectionName="Hero Carousel">
        <section className="pt-2 sm:pt-4">
          <HeroCarousel />
        </section>
      </ErrorBoundary>

      {/* 2. SHOP BY CATEGORY (Hidden on mobile <640px; visible on desktop/laptop) */}
      <ErrorBoundary sectionName="Category Navigation">
        <section className="hidden sm:block">
          <QuickCategorySection />
        </section>
      </ErrorBoundary>

      {/* 2.5 NEW ARRIVALS (Admin Configured Section) */}
      {showNewArrivals && (
        <ErrorBoundary sectionName="New Arrivals">
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between mb-6 sm:mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] flex items-center gap-1.5 mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Fresh In Store
                </span>
                <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                  New Arrivals
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  Latest genuine electrical arrivals handpicked for home and commercial installations.
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory(null);
                  setCustomerView('shop');
                }}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {isProductsLoading && products.length === 0 ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                <ProductCardSkeleton count={4} />
              </div>
            ) : newArrivals.length > 0 ? (
              <>
                {/* Mobile Horizontal Carousel */}
                <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
                  {newArrivals.map((product) => (
                    <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                      <ProductCard product={product} onOpenDetail={onOpenProductDetail} />
                    </div>
                  ))}
                </div>
                {/* Desktop Grid */}
                <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                  {newArrivals.map((product) => (
                    <ProductCard key={product.id} product={product} onOpenDetail={onOpenProductDetail} />
                  ))}
                </div>
              </>
            ) : null}
          </section>
        </ErrorBoundary>
      )}

      {/* 3. BEST SELLERS */}
      <ErrorBoundary sectionName="Best Sellers">
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between mb-6 sm:mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                Top Rated Products
              </span>
              <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                Best Sellers
              </h2>
              <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                Popular products customers are choosing for their homes.
              </p>
            </div>
            <button
              onClick={() => {
                setSelectedCategory(null);
                setCustomerView('shop');
              }}
              className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* 4-State Lifecycle Rendering */}
          {isProductsLoading && products.length === 0 ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <ProductCardSkeleton count={4} />
            </div>
          ) : isProductsError && products.length === 0 ? (
            <div className="p-8 sm:p-12 text-center bg-[#FFF8F7] rounded-3xl border border-red-100 shadow-xs">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <h3 className="font-heading font-bold text-lg text-[#171717]">
                Unable to load products
              </h3>
              <p className="text-xs text-[#666666] mt-1.5 max-w-sm mx-auto">
                {productsErrorMessage || 'We encountered a network delay synchronizing with the catalog server.'}
              </p>
              <button
                onClick={retryFetchProducts}
                className="mt-4 px-4 py-2 bg-[#FF6A00] hover:bg-[#F4511E] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Loading
              </button>
            </div>
          ) : products.length === 0 ? (
            <div className="p-8 sm:p-12 text-center bg-[#FFFCF9] rounded-3xl border border-orange-100 shadow-xs">
              <h3 className="font-heading font-bold text-lg text-[#171717]">
                No products available yet.
              </h3>
              <p className="text-xs text-[#666666] mt-1.5 max-w-sm mx-auto">
                Our inventory catalog is currently being updated. Please check back shortly.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Swipeable Horizontal Row (Blinkit / Flipkart style) */}
              <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
                {featuredProducts.map((product) => (
                  <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                    <ProductCard
                      product={product}
                      onOpenDetail={onOpenProductDetail}
                    />
                  </div>
                ))}
              </div>

              {/* Desktop Multi-column Grid */}
              <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                {featuredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onOpenDetail={onOpenProductDetail}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      </ErrorBoundary>

      {/* 4. FANS */}
      {fansCollection.length > 0 && (
        <ErrorBoundary sectionName="Fans Collection">
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between mb-6 sm:mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                  Orient Electric
                </span>
                <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                  Fans
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  Energy-saving BLDC and high-speed fans designed for silent, powerful airflow.
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory('fans');
                  setCustomerView('shop');
                }}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
              >
                <span>View All Fans</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Mobile Swipeable Horizontal Row */}
            <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
              {fansCollection.map((product) => (
                <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                  <ProductCard
                    product={product}
                    onOpenDetail={onOpenProductDetail}
                  />
                </div>
              ))}
            </div>

            {/* Desktop Multi-column Grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {fansCollection.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenDetail={onOpenProductDetail}
                />
              ))}
            </div>
          </section>
        </ErrorBoundary>
      )}

      {/* 5. LIGHTS */}
      {lightsCollection.length > 0 && (
        <ErrorBoundary sectionName="Lights Collection">
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between mb-6 sm:mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                  Goldmedal LED
                </span>
                <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                  Lights
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  Architectural slim panels, downlights, and bright battens for every room.
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory('lights');
                  setCustomerView('shop');
                }}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
              >
                <span>View All Lights</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Mobile Swipeable Horizontal Row */}
            <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
              {lightsCollection.map((product) => (
                <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                  <ProductCard
                    product={product}
                    onOpenDetail={onOpenProductDetail}
                  />
                </div>
              ))}
            </div>

            {/* Desktop Multi-column Grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {lightsCollection.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenDetail={onOpenProductDetail}
                />
              ))}
            </div>
          </section>
        </ErrorBoundary>
      )}

      {/* 6. SWITCHES & SOCKETS */}
      {switchesCollection.length > 0 && (
        <ErrorBoundary sectionName="Switches Collection">
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between mb-6 sm:mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                  Modular Wiring
                </span>
                <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                  Switches & Sockets
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  Designer modular switches, touch regulators, and acoustic plates.
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory('switches');
                  setCustomerView('shop');
                }}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
              >
                <span>View All Switches</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Mobile Swipeable Horizontal Row */}
            <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
              {switchesCollection.map((product) => (
                <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                  <ProductCard
                    product={product}
                    onOpenDetail={onOpenProductDetail}
                  />
                </div>
              ))}
            </div>

            {/* Desktop Multi-column Grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {switchesCollection.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenDetail={onOpenProductDetail}
                />
              ))}
            </div>
          </section>
        </ErrorBoundary>
      )}

      {/* 7. WIRES & CABLES */}
      {wiresCollection.length > 0 && (
        <ErrorBoundary sectionName="Wires Collection">
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
            <div className="flex items-end justify-between mb-6 sm:mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                  Pure Copper Safety
                </span>
                <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                  Wires & Cables
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  Flame-retardant multi-strand copper house wires and industrial power cables.
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory('wires');
                  setCustomerView('shop');
                }}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
              >
                <span>View All Wires</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Mobile Swipeable Horizontal Row */}
            <div className="flex sm:hidden overflow-x-auto snap-x snap-mandatory no-scrollbar gap-3 px-4 -mx-4 pb-3">
              {wiresCollection.map((product) => (
                <div key={product.id} className="w-[175px] shrink-0 snap-start flex">
                  <ProductCard
                    product={product}
                    onOpenDetail={onOpenProductDetail}
                  />
                </div>
              ))}
            </div>

            {/* Desktop Multi-column Grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {wiresCollection.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenDetail={onOpenProductDetail}
                />
              ))}
            </div>
          </section>
        </ErrorBoundary>
      )}

      {/* 8. FEATURED BRANDS */}
      <ErrorBoundary sectionName="Featured Brands">
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="bg-[#F8F8F7] rounded-3xl border border-[#EAEAEA] p-6 sm:p-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
                  Authorized Partners
                </span>
                <h2 className="font-heading text-xl sm:text-2xl font-extrabold text-[#171717]">
                  Featured Brands
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] mt-1 font-medium">
                  100% genuine products with manufacturer warranty and direct store support.
                </p>
              </div>
              <button
                onClick={() => setCustomerView('brands')}
                className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 whitespace-nowrap"
              >
                <span>View All Brands</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeBrands.map((brand) => {
                const displayBrandName =
                  brand.id === 'orient'
                    ? 'ORIENT Electric'
                    : brand.id === 'goldmedal'
                    ? 'Goldmedal Systems'
                    : brand.id === 'pride-lighting'
                    ? 'PRIDE'
                    : brand.name;
                return (
                  <div
                    key={brand.id}
                    onClick={() => {
                      setSelectedBrand(brand.name);
                      setSelectedCategory(null);
                      setCustomerView('shop');
                    }}
                    className="p-6 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FFB000] cursor-pointer transition-all hover:shadow-sm flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {brand.logoUrl && (
                        <div className="w-12 h-12 rounded-xl bg-[#F8F8F7] border border-[#EAEAEA] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                          <img src={brand.logoUrl} alt={brand.name} className="w-full h-full object-contain" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[#168A45] flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Official Authorized Partner</span>
                        </span>
                        <h3 className="font-heading font-extrabold text-lg text-[#171717] mt-0.5 truncate">
                          {displayBrandName}
                        </h3>
                        <p className="text-xs text-[#666666] mt-0.5 line-clamp-2">
                          {brand.description || 'Genuine manufacturer products with full official warranty'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#FF6A00] whitespace-nowrap shrink-0">Shop Now →</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </ErrorBoundary>

      {/* 9. OFFERS */}
      <ErrorBoundary sectionName="Special Offers">
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between mb-6 sm:mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#F4511E] block mb-1">
                Deals & Coupons
              </span>
              <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] tracking-tight">
                Special Offers
              </h2>
            </div>
            <button
              onClick={() => setCustomerView('offers')}
              className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1 group whitespace-nowrap"
            >
              <span>View All Offers</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-gradient-to-r from-[#171717] to-[#2B2B2B] text-white p-6 sm:p-8 flex flex-col justify-between min-h-[180px]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-[#FF6A00] text-white px-2.5 py-0.5 rounded">
                  Flat 10% OFF
                </span>
                <h3 className="font-heading text-lg sm:text-xl font-bold mt-3">
                  Storewide Savings on Orders Above ₹1,999
                </h3>
                <p className="text-xs text-gray-300 mt-1">
                  Use code <strong className="font-mono text-[#FFB000]">ATHARV10</strong> at checkout for instant discount.
                </p>
              </div>
              <div className="mt-5">
                <button
                  onClick={() => {
                    setSelectedCategory(null);
                    setCustomerView('shop');
                  }}
                  className="px-4 py-2 rounded-lg text-white font-bold text-xs bg-atharvay-gradient shadow-xs inline-flex items-center gap-1.5"
                >
                  <span>Shop Now</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FFF3E6] border border-[#FFE0B2] p-6 sm:p-8 flex flex-col justify-between min-h-[180px]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-[#168A45] text-white px-2.5 py-0.5 rounded">
                  Free Delivery
                </span>
                <h3 className="font-heading text-lg sm:text-xl font-bold text-[#171717] mt-3">
                  Free Express Delivery in Chakan & Pune Area
                </h3>
                <p className="text-xs text-[#666666] mt-1">
                  All retail orders over ₹1,999 ship free directly from our Manik Chowk showroom depot.
                </p>
              </div>
              <div className="mt-5">
                <button
                  onClick={() => {
                    setSelectedCategory(null);
                    setCustomerView('shop');
                  }}
                  className="px-4 py-2 rounded-lg text-white font-bold text-xs bg-[#171717] hover:bg-black shadow-xs inline-flex items-center gap-1.5"
                >
                  <span>Shop Now</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </ErrorBoundary>

      {/* 10. WHY ATHARV ELECTRICAL */}
      <ErrorBoundary sectionName="Why Atharv Electrical">
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-xl mx-auto mb-8 sm:mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-1">
              Trust & Quality
            </span>
            <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717]">
              Why ATHARV ELECTRICAL
            </h2>
            <p className="text-xs sm:text-sm text-[#666666] mt-2 font-medium">
              Trusted products, genuine brands, easy shopping, and dedicated local store support.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EAEAEA] text-center space-y-2.5 shadow-xs">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF3E6] text-[#FF6A00] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#171717]">Trusted Products</h3>
              <p className="text-xs text-[#666666] leading-relaxed">
                Every item is tested for safety, ISI certification, and long service life.
              </p>
            </div>

            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EAEAEA] text-center space-y-2.5 shadow-xs">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF3E6] text-[#FF6A00] flex items-center justify-center mx-auto">
                <Award className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#171717]">Genuine Brands</h3>
              <p className="text-xs text-[#666666] leading-relaxed">
                Direct factory partnerships with Orient Electric and Goldmedal Systems.
              </p>
            </div>

            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EAEAEA] text-center space-y-2.5 shadow-xs">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF3E6] text-[#FF6A00] flex items-center justify-center mx-auto">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#171717]">Easy Shopping</h3>
              <p className="text-xs text-[#666666] leading-relaxed">
                Browse variants, select sizes, pay securely via Razorpay, and view orders.
              </p>
            </div>

            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EAEAEA] text-center space-y-2.5 shadow-xs">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF3E6] text-[#FF6A00] flex items-center justify-center mx-auto">
                <Store className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#171717]">Local Store Support</h3>
              <p className="text-xs text-[#666666] leading-relaxed">
                Visit our showroom at Manik Chowk, Chakan or reach our team on WhatsApp.
              </p>
            </div>
          </div>
        </section>
      </ErrorBoundary>

      {/* 11. STORE LOCATION (Strictly simplified: Manik Chowk, Chakan, India) */}
      <ErrorBoundary sectionName="Store Location">
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="p-6 sm:p-10 rounded-3xl bg-white border border-[#EAEAEA] shadow-xs flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="space-y-3 max-w-xl text-center lg:text-left">
              <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] bg-[#FFF3E6] px-3 py-1 rounded-full">
                Visit Our Store
              </span>
              <h2 className="font-heading text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717]">
                ATHARV ELECTRICAL
              </h2>
              <div className="text-sm font-semibold text-[#171717] leading-relaxed flex items-center gap-2 justify-center lg:justify-start">
                <MapPin className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <span>Manik Chowk, Chakan, India</span>
              </div>
              <p className="text-xs text-[#929292]">
                Open All 7 Days: 9:30 AM to 9:00 PM · Live BLDC Fan & LED Demo Available
              </p>
            </div>

            {/* Action Buttons as specified */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a
                href="https://maps.google.com/?q=Manik+Chowk+Chakan+India"
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl text-white font-bold text-xs bg-atharvay-gradient shadow-xs hover:shadow flex items-center gap-2"
              >
                <MapPin className="w-4 h-4" />
                <span>Get Directions</span>
              </a>

              <a
                href="tel:+917720036820"
                className="px-5 py-2.5 rounded-xl border border-[#EAEAEA] font-bold text-xs text-[#171717] hover:bg-[#F8F8F7] flex items-center gap-2"
              >
                <PhoneCall className="w-4 h-4 text-[#FF6A00]" />
                <span>Call Store</span>
              </a>

              <a
                href={`https://wa.me/917720036820?text=Hello%20ATHARV%20ELECTRICAL,%20I%20want%20to%20inquire%20about%20store%20products.`}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl bg-[#25D366] text-white font-bold text-xs shadow-xs hover:bg-[#1EBE5D] flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>WhatsApp Us</span>
              </a>
            </div>
          </div>
        </section>
      </ErrorBoundary>
    </div>
  );
};

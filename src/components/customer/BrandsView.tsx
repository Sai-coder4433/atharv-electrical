import React from 'react';
import { ArrowRight, ShieldCheck, Zap, Award } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isProductActiveForCustomer } from '../../utils/pricing';

export const BrandsView: React.FC = () => {
  const { brands, products, setSelectedBrand, setSelectedCategory, setCustomerView } = useApp();

  const activeBrands = brands.filter((b) => b.isActive !== false);
  const activeProducts = products.filter((p) => isProductActiveForCustomer(p));

  const handleSelectBrand = (brandName: string) => {
    setSelectedBrand(brandName);
    setSelectedCategory(null);
    setCustomerView('shop');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Title */}
      <div className="text-center max-w-2xl mx-auto mb-10">
        <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] bg-[#FFF3E6] px-3 py-1 rounded-full">
          Authorized Electrical Brands
        </span>
        <h1 className="font-heading text-2xl sm:text-4xl font-extrabold text-[#171717] mt-2">
          Partnered with India's Most Trusted Electrical Brands
        </h1>
        <p className="text-xs sm:text-sm text-[#666666] mt-2 font-medium">
          ATHARV ELECTRICAL is an official authorized channel dealer for leading electrical and lighting brands. All products include original manufacturer warranty cards.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {activeBrands.map((brand) => {
          const displayTitle =
            brand.id === 'orient'
              ? 'ORIENT Electric'
              : brand.id === 'goldmedal'
              ? 'Goldmedal Systems'
              : brand.id === 'pride-lighting'
              ? 'PRIDE'
              : brand.name;
          const initials = brand.name
            .split(/\s+/)
            .map((w) => w[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();
          const brandProductCount = activeProducts.filter(
            (p) =>
              p.brand?.toLowerCase() === brand.name?.toLowerCase() ||
              p.brandId?.toLowerCase() === brand.id?.toLowerCase()
          ).length;

          return (
            <div
              key={brand.id}
              className="bg-white rounded-2xl border border-[#EAEAEA] p-6 sm:p-8 shadow-xs hover:border-[#FFB000] transition-colors flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#EAEAEA] gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#F8F8F7] border border-[#EAEAEA] flex items-center justify-center font-heading font-black text-lg text-[#171717] overflow-hidden p-1.5 shrink-0">
                      {brand.logoUrl ? (
                        <img src={brand.logoUrl} alt={brand.name} className="w-full h-full object-contain" />
                      ) : (
                        <span>{initials}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-heading text-xl font-bold text-[#171717] truncate">
                        {displayTitle}
                      </h2>
                      <span className="text-xs font-semibold text-[#168A45] flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Official Authorized Channel</span>
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] bg-[#FFF3E6] text-[#FF6A00] font-bold px-2.5 py-1 rounded-full shrink-0">
                    Official
                  </span>
                </div>

                <p className="text-xs text-[#666666] mt-4 leading-relaxed">
                  {brand.description || 'Official authorized electrical brand partner with manufacturer warranty.'}
                </p>

                <div className="mt-5 space-y-2 text-xs text-[#171717]">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-[#FF6A00]" />
                    <span>100% Genuine BIS / ISI Certified Products</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-[#FF6A00]" />
                    <span>Original Manufacturer Warranty &amp; GST Invoicing</span>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-[#EAEAEA] flex items-center justify-between">
                <span className="text-xs text-[#929292]">
                  {brandProductCount} active product{brandProductCount === 1 ? '' : 's'}
                </span>
                <button
                  onClick={() => handleSelectBrand(brand.name)}
                  className="px-5 py-2.5 rounded-xl text-white font-bold text-xs bg-atharvay-gradient shadow-xs flex items-center gap-1.5"
                >
                  <span>Explore {brand.id === 'pride-lighting' ? 'PRIDE' : brand.name}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

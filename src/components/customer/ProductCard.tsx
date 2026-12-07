import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Star, ShoppingBag, Eye, Zap, Check, Truck } from 'lucide-react';
import { Product, ProductVariant } from '../../types';
import { useApp } from '../../context/AppContext';
import {
  calculateProductUnitPrice,
  getReadableColorName,
  getSafeHexColor,
  isColorVariant,
  isProductActiveForCustomer,
  sortVariantsByNumber,
} from '../../utils/pricing';

interface ProductCardProps {
  product: Product;
  onOpenDetail?: (product: Product) => void;
  priority?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onOpenDetail,
  priority = false,
}) => {
  const { addToCart, wishlist, toggleWishlist, setSelectedProductId, setCustomerView } = useApp();
  const [isAdded, setIsAdded] = useState(false);
  const [isImgLoaded, setIsImgLoaded] = useState(false);
  const cardImgRef = React.useRef<HTMLImageElement | null>(null);

  // Identify color variants stably sorted by Admin variantNumber
  const orderedVariants = sortVariantsByNumber(product.variants || []);
  const colorVariants: ProductVariant[] = orderedVariants.filter((v) => isColorVariant(v));

  const defaultVariant = orderedVariants.find((v) => v.isDefault) || colorVariants[0] || orderedVariants[0];
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(defaultVariant ? defaultVariant.id : null);

  const activeVariant = (product.variants || []).find((v) => v.id === selectedVariantId) || defaultVariant;

  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (product.variants && product.variants.length > 0) {
      const types = Array.from(new Set(product.variants.map((v) => v.name || 'Color')));
      types.forEach((type) => {
        const first =
          product.variants?.find((v) => (v.name || 'Color') === type && v.isDefault) ||
          product.variants?.find((v) => (v.name || 'Color') === type);
        if (first) {
          initial[type] = isColorVariant(first) ? getReadableColorName(first) : (first.value || first.colorName || '');
        }
      });
    }
    return initial;
  });

  const isWishlisted = wishlist.includes(product.id);

  // Dynamic Image from selected color variant
  const currentCardImage =
    activeVariant?.image ||
    product.mainImage ||
    (product.images && product.images[0]) ||
    '/assets/images/hero_fan_bldc_1790620359971.jpg';

  React.useEffect(() => {
    if (cardImgRef.current?.complete && cardImgRef.current?.naturalWidth > 0) {
      setIsImgLoaded(true);
    }
  }, [currentCardImage]);

  // Dynamic Price via unified Single-Source-of-Truth calculator
  const currentPrice = calculateProductUnitPrice(product, activeVariant || selectedVariants);

  const handleCardClick = () => {
    setSelectedProductId(product.id);
    navigate(`/product/${product.slug || product.id}`);
    if (onOpenDetail) {
      onOpenDetail(product);
    }
  };

  const handleColorSelect = (e: React.MouseEvent, vr: ProductVariant) => {
    e.stopPropagation();
    setSelectedVariantId(vr.id);
    setSelectedVariants((prev) => ({
      ...prev,
      [vr.name || 'Color']: getReadableColorName(vr),
    }));
  };

  const isPurchasable = isProductActiveForCustomer(product) && (activeVariant?.stock !== undefined ? activeVariant.stock > 0 : product.stock > 0);

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isPurchasable) return;
    const payload = { ...selectedVariants };
    if (activeVariant) {
      payload[activeVariant.name || 'Color'] = isColorVariant(activeVariant)
        ? getReadableColorName(activeVariant)
        : (activeVariant.value || 'Standard');
    }
    const added = addToCart(product, payload, 1, false);
    if (added) {
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 1400);
    }
  };

  const navigate = useNavigate();

  const handleBuyNow = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isPurchasable) return;
    const payload = { ...selectedVariants };
    if (activeVariant) {
      payload[activeVariant.name || 'Color'] = isColorVariant(activeVariant)
        ? getReadableColorName(activeVariant)
        : (activeVariant.value || 'Standard');
    }
    const added = addToCart(product, payload, 1, true);
    if (added) {
      navigate('/checkout');
      setCustomerView('checkout');
    }
  };

  return (
    <div
      onClick={handleCardClick}
      className="group relative bg-white rounded-2xl border border-[#EAEAEA] hover:border-[#FFB000] p-3 sm:p-4 flex flex-col justify-between transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 cursor-pointer"
    >
      <div>
        {/* 1. Brand & Wishlist */}
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#666666] bg-[#F8F8F7] px-2 py-0.5 rounded border border-[#EAEAEA]">
            {product.brand}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(product.id);
            }}
            className="p-1 rounded-full text-[#929292] hover:text-[#FF6A00] transition-colors"
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          >
            <Heart
              className={`w-4 h-4 transition-colors ${isWishlisted ? 'text-[#F4511E] fill-[#F4511E]' : ''
                }`}
            />
          </button>
        </div>

        {/* 2. Product Image — Dynamically switches on color click */}
        <div className="relative w-full aspect-square bg-[#F8F8F7] rounded-xl overflow-hidden flex items-center justify-center p-3 mb-3">
          {!isImgLoaded && (
            <div className="absolute inset-0 bg-linear-to-r from-gray-100 via-gray-200 to-gray-100 animate-pulse" />
          )}
          <img
            ref={cardImgRef}
            key={currentCardImage}
            src={currentCardImage}
            alt={product.name}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : 'auto'}
            onLoad={() => setIsImgLoaded(true)}
            className="relative z-10 w-full h-full object-contain mix-blend-multiply transform transition-all duration-300 group-hover:scale-108"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (target.dataset.triedFallback) return;
              target.dataset.triedFallback = 'true';
              setIsImgLoaded(true);
              if (product.categoryId === 'lights') {
                target.src = '/assets/images/hero_led_lighting_1790620372663.webp';
              } else if (product.categoryId === 'switches' || product.categoryId === 'wires' || product.categoryId === 'mcb') {
                target.src = '/assets/images/hero_switches_modular_1790620386276.webp';
              } else {
                target.src = '/assets/images/hero_fan_bldc_1790620359971.webp';
              }
            }}
          />

          {/* Discount Badge */}
          {product.discountPercentage > 0 && (
            <div
              className="absolute top-2 left-2 text-white font-extrabold text-[10px] px-2 py-0.5 rounded shadow-xs"
              style={{
                background: 'linear-gradient(135deg, #FFB000 0%, #FF8A00 38%, #FF6A00 68%, #F4511E 100%)',
              }}
            >
              {product.discountPercentage}% OFF
            </div>
          )}

          {/* Quick View on Hover */}
          <div className="hidden sm:flex absolute inset-0 bg-black/10 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center">
            <span className="bg-white/95 text-[#171717] text-xs font-semibold px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              View Details
            </span>
          </div>
        </div>

        {/* 3. Product Name */}
        <h3 className="font-semibold text-xs sm:text-sm text-[#171717] group-hover:text-[#FF6A00] transition-colors line-clamp-2 min-h-[2.5rem]">
          {product.name}
        </h3>

        {/* 4. Rating */}
        <div className="flex items-center gap-1.5 mt-1.5 text-xs">
          <div className="flex items-center gap-0.5 bg-[#168A45]/10 text-[#168A45] font-bold px-1.5 py-0.5 rounded text-[10px]">
            <span>{product.rating}</span>
            <Star className="w-3 h-3 fill-current" />
          </div>
          <span className="text-[11px] text-[#929292]">
            ({product.reviewCount})
          </span>
        </div>

        {/* 5. Color Swatch Selector (Complete Circles, No HEX text, No Clipping) */}
        {colorVariants.length > 0 ? (
          <div className="mt-2.5 space-y-1.5 overflow-visible">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="font-semibold text-[#666666] truncate">
                {getReadableColorName(activeVariant)}
              </span>
              {colorVariants.length > 5 && (
                <span className="text-[10px] text-gray-500 font-medium shrink-0">
                  +{colorVariants.length - 5} more
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 py-1 px-0.5 overflow-visible">
              {colorVariants.slice(0, 5).map((vr) => {
                const isSelected = activeVariant?.id === vr.id;
                const readableColor = getReadableColorName(vr);
                const swatchHex = getSafeHexColor(vr);
                return (
                  <button
                    key={vr.id}
                    type="button"
                    onClick={(e) => handleColorSelect(e, vr)}
                    title={readableColor}
                    aria-label={`Select color ${readableColor}`}
                    aria-pressed={isSelected}
                    className={`w-5 h-5 min-w-[20px] min-h-[20px] shrink-0 rounded-full aspect-square border transition-transform relative ${isSelected
                      ? 'ring-2 ring-[#FF6A00] ring-offset-2 border-white scale-105 shadow-xs'
                      : 'border-gray-300 hover:scale-105'
                      }`}
                    style={{ backgroundColor: swatchHex }}
                  />
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* 6. Pricing & Action Buttons */}
      <div className="mt-3 pt-2.5 border-t border-[#F8F8F7]">
        {/* Selling Price + MRP */}
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-base sm:text-lg font-bold text-[#171717] tabular-nums">
            ₹{currentPrice.toLocaleString('en-IN')}
          </span>
          {product.mrp > currentPrice && (
            <span className="text-xs text-[#929292] line-through tabular-nums">
              ₹{product.mrp.toLocaleString('en-IN')}
            </span>
          )}
          {Boolean(product.freeDelivery || product.isFreeDelivery) && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded ml-auto">
              <Truck className="w-2.5 h-2.5" />
              <span>Free Delivery</span>
            </span>
          )}
        </div>

        {/* Action Buttons: Add to Cart & Buy Now optimized for mobile and desktop */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mt-2.5">
          <button
            type="button"
            onClick={handleAddToCart}
            className={`w-full py-2 sm:py-2.5 px-1.5 sm:px-2 text-center text-[11px] sm:text-xs font-bold rounded-xl border transition-all duration-150 flex items-center justify-center gap-1 sm:gap-1.5 active:scale-95 touch-manipulation select-none ${isAdded
              ? 'bg-green-50 border-green-500 text-green-700'
              : 'bg-[#F8F8F7] hover:bg-[#FFF3E6] text-[#171717] hover:text-[#FF6A00] border-[#EAEAEA] hover:border-[#FF8A00]'
              }`}
            title="Add to Cart"
          >
            {isAdded ? (
              <>
                <Check className="w-3.5 h-3.5 text-green-600 shrink-0" />
                <span className="truncate">Added!</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                <span className="truncate">Add to Cart</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleBuyNow}
            className="w-full py-2 sm:py-2.5 px-1.5 sm:px-2 text-center text-[11px] sm:text-xs font-bold text-white rounded-xl shadow-xs hover:shadow-md transition-all duration-150 flex items-center justify-center gap-1 sm:gap-1.5 active:scale-95 touch-manipulation select-none"
            style={{
              background: 'linear-gradient(135deg, #FFB000 0%, #FF8A00 38%, #FF6A00 68%, #F4511E 100%)',
            }}
            title="Buy Now"
          >
            <Zap className="w-3.5 h-3.5 fill-white shrink-0" />
            <span className="truncate">Buy Now</span>
          </button>
        </div>
      </div>
    </div>
  );
};

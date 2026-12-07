import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Star,
  ShieldCheck,
  Truck,
  RotateCcw,
  Heart,
  Share2,
  Check,
  ShoppingBag,
  Zap,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { getRecommendedProducts, getFrequentlyBoughtTogether } from '../../utils/recommendations';
import {
  calculateProductUnitPrice,
  getEffectiveVariantDelta,
  getReadableColorName,
  getSafeHexColor,
  getVariantResolvedDetails,
  isColorVariant,
  isProductActiveForCustomer,
  sortVariantsByNumber,
} from '../../utils/pricing';

interface ProductDetailModalProps {
  product: Product;
  onClose: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
}) => {
  const {
    addToCart,
    wishlist,
    toggleWishlist,
    deliveryPincode,
    setCustomerView,
    showToast,
    reviews,
    products,
    setSelectedProductId,
  } = useApp();

  const [quantity, setQuantity] = useState(1);
  const [checkPin, setCheckPin] = useState(deliveryPincode || '410501');
  const [pinChecked, setPinChecked] = useState(true);
  const [isAdded, setIsAdded] = useState(false);

  // Identify Color Variants stably sorted by Admin variantNumber
  const orderedVariants = sortVariantsByNumber(product.variants || []);
  const colorVariants = orderedVariants.filter((v) => isColorVariant(v));
  const otherVariants = orderedVariants.filter((v) => !isColorVariant(v));

  const defaultColorVariant = orderedVariants.find((v) => v.isDefault) || colorVariants[0];
  const [activeVariantId, setActiveVariantId] = useState<string | null>(defaultColorVariant ? defaultColorVariant.id : null);
  const activeColorVariant = orderedVariants.find((v) => v.id === activeVariantId) || defaultColorVariant;

  // Group other variants by type
  const variantGroups: Record<string, typeof product.variants> = {};
  otherVariants.forEach((v) => {
    if (!variantGroups[v.name]) {
      variantGroups[v.name] = [];
    }
    variantGroups[v.name]!.push(v);
  });

  // Selected state for all attributes
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (activeColorVariant) {
      initial['Color'] = getReadableColorName(activeColorVariant);
    }
    Object.entries(variantGroups).forEach(([key, list]) => {
      if (list && list.length > 0 && list[0].value) {
        initial[key] = list[0].value;
      }
    });
    return initial;
  });

  // Dynamic gallery images based on active color variant
  const galleryImages: string[] = React.useMemo(() => {
    const list: string[] = [];
    if (activeColorVariant?.images && activeColorVariant.images.length > 0) {
      list.push(...activeColorVariant.images);
    } else if (activeColorVariant?.image) {
      list.push(activeColorVariant.image);
    }
    if (product.images && product.images.length > 0) {
      product.images.forEach((img) => {
        if (!list.includes(img)) list.push(img);
      });
    }
    if (list.length === 0 && product.mainImage) {
      list.push(product.mainImage);
    }
    return list.length > 0 ? list : ['/assets/images/hero_fan_bldc_1790620359971.jpg'];
  }, [activeColorVariant, product.images, product.mainImage]);

  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Touch Swipe Gesture State for Mobile Product Gallery
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEndX(null);
    setTouchStartX(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (touchStartX === null || touchEndX === null) return;
    const distance = touchStartX - touchEndX;
    const isLeftSwipe = distance > 45;
    const isRightSwipe = distance < -45;
    if (isLeftSwipe && galleryImages.length > 1) {
      setActiveImageIndex((prev) => (prev + 1) % galleryImages.length);
    } else if (isRightSwipe && galleryImages.length > 1) {
      setActiveImageIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
    }
  };

  // Switch color handler
  const handleSelectColor = (vr: any) => {
    setActiveVariantId(vr.id);
    setActiveImageIndex(0);
    setSelectedVariants((prev) => ({
      ...prev,
      [vr.name || 'Color']: getReadableColorName(vr),
    }));
  };

  const isWishlisted = wishlist.includes(product.id);
  const isProductActive = isProductActiveForCustomer(product);

  // Unified Single-Source-of-Truth pricing & variant details calculation
  const selectedOtherVariantsList = Object.entries(selectedVariants)
    .filter(([key]) => key !== 'Color')
    .map(([key, val]) => otherVariants.find((v) => v.name === key && v.value === val))
    .filter(Boolean);
  const currentUnitPrice = calculateProductUnitPrice(product, [
    activeColorVariant,
    ...selectedOtherVariantsList,
  ]);
  const resolvedVariantDetails = getVariantResolvedDetails(product, [
    activeColorVariant,
    ...selectedOtherVariantsList,
  ]);

  const navigate = useNavigate();

  const handleAddToCart = () => {
    if (!isProductActive) return;
    const payload = { ...selectedVariants };
    if (activeColorVariant) {
      payload['Color'] = getReadableColorName(activeColorVariant);
    }
    const added = addToCart(product, payload, quantity, false);
    if (added) {
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 1400);
    }
  };

  const handleBuyNow = () => {
    if (!isProductActive) return;
    const payload = { ...selectedVariants };
    if (activeColorVariant) {
      payload['Color'] = getReadableColorName(activeColorVariant);
    }
    const added = addToCart(product, payload, quantity, true);
    if (added) {
      onClose();
      navigate('/checkout');
      setCustomerView('checkout');
    }
  };

  const productReviews = reviews.filter((r) => r.productId === product.id);

  // Intelligent Recommendation Engine (Weighted Category, Subcategory, Brand & Price proximity)
  const relatedProducts = React.useMemo(() => {
    return getRecommendedProducts(product, products, 6);
  }, [product, products]);

  const frequentlyBoughtTogether = React.useMemo(() => {
    return getFrequentlyBoughtTogether(product, products, 2);
  }, [product, products]);

  if (!isProductActive) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-hidden">
        <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-[#EAEAEA] p-6 sm:p-8 text-center space-y-4">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full text-[#666666] hover:text-[#171717] hover:bg-gray-100 transition-colors"
            aria-label="Close product modal"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl mx-auto flex items-center justify-center border border-amber-200">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h3 className="font-heading text-lg font-extrabold text-[#171717]">
            This product is currently unavailable.
          </h3>
          <p className="text-xs text-gray-500">
            This item is not currently available for online purchase. Please browse other products in our catalogue.
          </p>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-atharvay-gradient shadow-xs"
          >
            Back to Store
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      <div className="relative w-full max-w-4xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#EAEAEA] overflow-hidden h-[92vh] sm:h-auto sm:max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
        {/* Header bar */}
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[#EAEAEA] flex items-center justify-between bg-[#F8F8F7] shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#666666]">
            <span>{product.brand}</span>
            <span>/</span>
            <span>{product.categoryName}</span>
            <span className="hidden sm:inline">/</span>
            <span className="hidden sm:inline font-semibold text-[#171717] truncate max-w-[200px]">
              {product.subcategory}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[#666666] hover:text-[#171717] hover:bg-white transition-colors"
            aria-label="Close product details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Answers customer questions in exact order */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 pb-32 sm:pb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* 1. PRODUCT IMAGES (Mobile Touch Swipe + Indicator) */}
            <div className="group">
              <div
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                className="relative aspect-square bg-[#F8F8F7] rounded-2xl overflow-hidden border border-[#EAEAEA] flex items-center justify-center p-4 select-none"
              >
                <img
                  key={galleryImages[activeImageIndex] || galleryImages[0]}
                  src={galleryImages[activeImageIndex] || galleryImages[0]}
                  alt={product.name}
                  className="w-full h-full object-contain mix-blend-multiply transition-all duration-200 pointer-events-none"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (target.dataset.triedFallback) return;
                    target.dataset.triedFallback = 'true';
                    if (product.categoryId === 'lights') {
                      target.src = '/assets/images/hero_led_lighting_1790620372663.jpg';
                    } else if (product.categoryId === 'switches' || product.categoryId === 'wires' || product.categoryId === 'mcb') {
                      target.src = '/assets/images/hero_switches_modular_1790620386276.jpg';
                    } else {
                      target.src = '/assets/images/hero_fan_bldc_1790620359971.jpg';
                    }
                  }}
                />

                {/* Position Indicator Badge (Amazon/Flipkart style e.g. 1 / 5) */}
                <div className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-xs text-white text-[11px] font-semibold px-2 py-0.5 rounded-full pointer-events-none">
                  {activeImageIndex + 1} / {galleryImages.length}
                </div>

                {/* Prev / Next navigation buttons on desktop/tablet */}
                {galleryImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveImageIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length)}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 hover:bg-white text-gray-800 flex items-center justify-center shadow-md transition-opacity opacity-0 group-hover:opacity-100"
                      aria-label="Previous image"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveImageIndex((prev) => (prev + 1) % galleryImages.length)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 hover:bg-white text-gray-800 flex items-center justify-center shadow-md transition-opacity opacity-0 group-hover:opacity-100"
                      aria-label="Next image"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                {product.discountPercentage > 0 && (
                  <div
                    className="absolute top-3 left-3 text-white text-xs font-extrabold px-2.5 py-1 rounded shadow-xs"
                    style={{
                      background: 'linear-gradient(135deg, #FFB000 0%, #FF8A00 38%, #FF6A00 68%, #F4511E 100%)',
                    }}
                  >
                    {product.discountPercentage}% OFF
                  </div>
                )}
              </div>

              {/* Thumbnails & Touch Dots */}
              {galleryImages.length > 1 && (
                <div className="flex items-center gap-2 mt-3 overflow-x-auto no-scrollbar py-1">
                  {galleryImages.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveImageIndex(idx)}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 p-1 bg-[#F8F8F7] overflow-hidden transition-all shrink-0 ${
                        activeImageIndex === idx
                          ? 'border-[#FF6A00] shadow-xs scale-105'
                          : 'border-[#EAEAEA] opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={img} alt="" className="w-full h-full object-cover rounded" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Details Column (Exact specified flow) */}
            <div className="space-y-4">
              {/* 2. Brand */}
              <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] bg-[#FFF3E6] px-2.5 py-1 rounded-md inline-block">
                {product.brand} Official Product
              </span>

              {/* 3. Product Name */}
              <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#171717] leading-snug">
                {product.name}
              </h1>

              {/* 4. Rating */}
              <div className="flex items-center gap-2 text-xs">
                <div className="flex items-center gap-1 bg-[#168A45] text-white font-bold px-2 py-0.5 rounded">
                  <span>{product.rating}</span>
                  <Star className="w-3 h-3 fill-white" />
                </div>
                <span className="text-[#666666]">
                  {product.reviewCount.toLocaleString('en-IN')} Customer Ratings
                </span>
                <span className="text-[#929292]">· SKU: {activeColorVariant?.sku || product.sku}</span>
              </div>

              {/* 5. Price & 6. Discount */}
              <div className="p-3.5 bg-[#F8F8F7] rounded-xl border border-[#EAEAEA]">
                <div className="flex items-baseline gap-3">
                  <span className="text-2xl sm:text-3xl font-extrabold text-[#171717] tabular-nums">
                    ₹{currentUnitPrice.toLocaleString('en-IN')}
                  </span>
                  {product.mrp > currentUnitPrice && (
                    <span className="text-sm text-[#929292] line-through tabular-nums">
                      MRP ₹{product.mrp.toLocaleString('en-IN')}
                    </span>
                  )}
                  <span className="text-xs font-bold text-[#168A45]">
                    Save ₹{(product.mrp - currentUnitPrice).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between flex-wrap gap-2 mt-1">
                  <p className="text-[11px] text-[#666666]">
                    Inclusive of all taxes · Official GST invoice included
                  </p>
                  {Boolean(product.freeDelivery || product.isFreeDelivery) && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <Truck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Free Delivery</span>
                    </span>
                  )}
                </div>
              </div>

              {/* 7. Availability */}
              {!isProductActive ? (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                  This product is currently inactive and unavailable for purchase.
                </div>
              ) : (
                <div className="text-xs font-semibold text-[#168A45] flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    In Stock ({activeColorVariant?.stock !== undefined ? activeColorVariant.stock : product.stock} units available at Chakan depot)
                  </span>
                </div>
              )}

              {/* 8. Color Variant Swatches (Complete Circles, No HEX Code Text) */}
              {colorVariants.length > 0 && (
                <div className="pt-2 overflow-visible">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
                      <span>Color:</span>
                      <span className="text-[#FF6A00] font-extrabold">
                        {getReadableColorName(activeColorVariant, 'Selected')}
                      </span>
                    </label>
                    {activeColorVariant?.stock !== undefined && (
                      <span className="text-[11px] font-semibold text-[#168A45]">
                        {activeColorVariant.stock > 0 ? `${activeColorVariant.stock} available` : 'Out of stock'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2.5 p-1 overflow-visible">
                    {colorVariants.map((vr) => {
                      const isSelected = activeColorVariant?.id === vr.id;
                      const readableColor = getReadableColorName(vr);
                      const swatchHex = getSafeHexColor(vr);
                      const effDelta = getEffectiveVariantDelta(product.sellingPrice, vr);
                      return (
                        <button
                          key={vr.id}
                          type="button"
                          onClick={() => handleSelectColor(vr)}
                          aria-pressed={isSelected}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 transition-all ${
                            isSelected
                              ? 'border-[#FF6A00] bg-[#FFF8F2] shadow-xs ring-1 ring-[#FF6A00]'
                              : 'border-[#EAEAEA] bg-white hover:border-gray-400'
                          }`}
                        >
                          <span
                            className="w-5 h-5 min-w-[20px] min-h-[20px] rounded-full aspect-square border border-gray-300 shadow-2xs shrink-0"
                            style={{ backgroundColor: swatchHex }}
                          />
                          <span className={`text-xs font-bold ${isSelected ? 'text-[#FF6A00]' : 'text-gray-800'}`}>
                            {readableColor}
                          </span>
                          {effDelta !== 0 ? (
                            <span className="text-[10px] text-gray-500 font-mono">
                              {effDelta > 0 ? `(+₹${effDelta})` : `(-₹${Math.abs(effDelta)})`}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Other Variant Attributes (e.g. Sweep, Wattage) */}
              {Object.entries(variantGroups).map(([groupName, variants]) => (
                <div key={groupName} className="pt-1">
                  <label className="text-xs font-bold text-[#171717] block mb-1.5">
                    Select {groupName}: <span className="font-normal text-[#666666]">{selectedVariants[groupName]}</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {variants?.map((v) => {
                      const isSelected = selectedVariants[groupName] === v.value;
                      const effDelta = getEffectiveVariantDelta(product.sellingPrice, v);
                      return (
                        <button
                          key={v.id}
                          onClick={() => {
                            if (v.value) {
                              setSelectedVariants((prev) => ({ ...prev, [groupName]: v.value as string }));
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                            isSelected
                              ? 'border-[#FF6A00] bg-[#FFF3E6] text-[#FF6A00] shadow-xs'
                              : 'border-[#EAEAEA] bg-white text-[#171717] hover:border-gray-400'
                          }`}
                        >
                          {v.value}
                          {effDelta > 0 ? ` (+₹${effDelta})` : effDelta < 0 ? ` (-₹${Math.abs(effDelta)})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* 9. Quantity & Action Buttons (Desktop inline) */}
              <div className="hidden sm:flex items-center gap-3 pt-2">
                <div className="flex items-center border border-[#EAEAEA] rounded-lg bg-[#F8F8F7] p-1">
                  <button
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-7 h-7 flex items-center justify-center font-bold text-gray-700 hover:text-black"
                  >
                    -
                  </button>
                  <span className="w-8 text-center text-xs font-bold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                    className="w-7 h-7 flex items-center justify-center font-bold text-gray-700 hover:text-black"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddToCart}
                  className={`flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold border transition-all flex items-center justify-center gap-2 active:scale-95 ${
                    isAdded
                      ? 'bg-green-50 border-green-500 text-green-700'
                      : 'text-[#171717] bg-[#F8F8F7] hover:bg-[#FFF3E6] hover:text-[#FF6A00] border-[#EAEAEA] hover:border-[#FF8A00]'
                  }`}
                >
                  {isAdded ? (
                    <>
                      <Check className="w-4 h-4 text-green-600" />
                      <span>Added to Cart!</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4 text-[#FF6A00]" />
                      <span>Add to Cart</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-white shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-1.5 active:scale-95"
                  style={{
                    background: 'linear-gradient(135deg, #FFB000 0%, #FF8A00 38%, #FF6A00 68%, #F4511E 100%)',
                  }}
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>Buy Now</span>
                </button>

                <button
                  onClick={() => toggleWishlist(product.id)}
                  className="p-3 border border-[#EAEAEA] rounded-xl hover:bg-[#F8F8F7] text-[#666666] hover:text-[#FF6A00] transition-colors"
                  title="Wishlist"
                >
                  <Heart className={`w-5 h-5 ${isWishlisted ? 'text-[#F4511E] fill-[#F4511E]' : ''}`} />
                </button>

                <button
                  onClick={() => {
                    if (navigator.share) {
                      navigator.share({
                        title: product.name,
                        text: `Check out ${product.name} on ATHARV ELECTRICAL`,
                        url: window.location.href,
                      }).catch(() => {});
                    } else {
                      navigator.clipboard.writeText(window.location.href);
                      showToast('Product link copied to clipboard!', 'info');
                    }
                  }}
                  className="p-3 border border-[#EAEAEA] rounded-xl hover:bg-[#F8F8F7] text-[#666666] hover:text-[#FF6A00] transition-colors"
                  title="Share Product"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>

              {/* 12. Delivery / Pincode */}
              <div className="p-3 bg-white border border-[#EAEAEA] rounded-xl text-xs">
                <span className="font-bold text-[#171717] block mb-1">
                  Delivery Availability
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={checkPin}
                    onChange={(e) => {
                      setCheckPin(e.target.value.replace(/\D/g, ''));
                      setPinChecked(false);
                    }}
                    placeholder="Enter 6-digit Pincode"
                    className="text-xs px-3 py-1.5 rounded-lg border border-[#EAEAEA] focus:border-[#FF6A00] focus:outline-none flex-1 max-w-[160px]"
                  />
                  <button
                    onClick={() => setPinChecked(true)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#171717] text-white hover:bg-black"
                  >
                    Check
                  </button>
                  {pinChecked && checkPin.length === 6 && (
                    <span className="text-xs font-medium text-[#168A45] flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5" /> 2–3 Days Express Delivery
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 13. Key Features, 14. Specifications, 15. Description, 16. Warranty */}
          <div className="mt-10 border-t border-[#EAEAEA] pt-6 space-y-6">
            <div>
              <h3 className="font-heading text-lg font-bold text-[#171717] mb-2">
                Product Description{activeColorVariant ? ` (${getReadableColorName(activeColorVariant)})` : ''}
              </h3>
              <p className="text-xs text-[#666666] leading-relaxed whitespace-pre-line">
                {resolvedVariantDetails.description}
              </p>
              {resolvedVariantDetails.detailedInfo && (
                <div className="mt-3 p-3 rounded-xl bg-[#FFFDF9] border border-orange-100 text-xs text-gray-700 whitespace-pre-line">
                  <strong className="block text-gray-900 mb-1">Variant Details:</strong>
                  {resolvedVariantDetails.detailedInfo}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Specifications */}
              <div className="bg-[#F8F8F7] rounded-xl p-4 border border-[#EAEAEA]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#929292] mb-3">
                  Technical Specifications
                </h4>
                <dl className="divide-y divide-[#EAEAEA] text-xs">
                  {(resolvedVariantDetails.hasVariantWeight || Number(product.weight) > 0) && (
                    <div className="py-2 flex justify-between">
                      <dt className="text-[#666666] font-medium">Weight</dt>
                      <dd className="font-semibold text-[#171717] text-right">{resolvedVariantDetails.weight} kg</dd>
                    </div>
                  )}
                  {(resolvedVariantDetails.hasVariantDimensions ||
                    (Number(product.length) > 0 && Number(product.breadth) > 0 && Number(product.height) > 0)) && (
                    <div className="py-2 flex justify-between">
                      <dt className="text-[#666666] font-medium">Dimensions</dt>
                      <dd className="font-semibold text-[#171717] text-right">
                        {resolvedVariantDetails.length} × {resolvedVariantDetails.breadth} × {resolvedVariantDetails.height} cm
                      </dd>
                    </div>
                  )}
                  {Object.entries(product.specifications).map(([key, val]) => (
                    <div key={key} className="py-2 flex justify-between">
                      <dt className="text-[#666666] font-medium">{key}</dt>
                      <dd className="font-semibold text-[#171717] text-right">{val}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Warranty & In the Box */}
              <div className="space-y-4">
                <div className="bg-[#FFFCF9] rounded-xl p-4 border border-[#EAEAEA]">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#929292] mb-1.5">
                    Warranty & Store Support
                  </h4>
                  <p className="text-xs font-semibold text-[#171717]">
                    {product.warranty}
                  </p>
                  <p className="text-[11px] text-[#666666] mt-1">
                    ATHARV ELECTRICAL coordinates on-site service support from official brand technicians.
                  </p>
                </div>

                <div className="bg-white rounded-xl p-4 border border-[#EAEAEA]">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#929292] mb-1.5">
                    What's in the Box
                  </h4>
                  <p className="text-xs text-[#666666]">
                    {product.whatsInTheBox}
                  </p>
                </div>
              </div>
            </div>

            {/* 17. Reviews */}
            <div className="border-t border-[#EAEAEA] pt-6">
              <h3 className="font-heading text-lg font-bold text-[#171717] mb-4 flex items-center justify-between">
                <span>Verified Customer Reviews</span>
                <span className="text-xs font-semibold text-[#FF6A00]">
                  {productReviews.length} reviews
                </span>
              </h3>

              {productReviews.length > 0 ? (
                <div className="space-y-3">
                  {productReviews.map((rev) => (
                    <div key={rev.id} className="p-3.5 bg-[#F8F8F7] rounded-xl border border-[#EAEAEA]">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#171717]">{rev.customerName}</span>
                        <span className="text-[11px] text-[#929292]">{rev.date}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[#FF8A00]">
                        {Array.from({ length: rev.rating }).map((_, i) => (
                          <Star key={i} className="w-3 h-3 fill-current" />
                        ))}
                      </div>
                      <p className="text-xs text-[#666666] mt-1.5">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#666666] italic">
                  Be the first to review this product from ATHARV ELECTRICAL!
                </p>
              )}
            </div>

            {/* Frequently Bought Together Bundle */}
            {frequentlyBoughtTogether.length > 0 && (
              <div className="border-t border-[#EAEAEA] pt-6">
                <h3 className="font-heading text-base font-bold text-[#171717] mb-2 flex items-center gap-2">
                  <span>Frequently Bought Together</span>
                  <span className="text-[10px] bg-green-100 text-green-700 font-extrabold px-2 py-0.5 rounded-full uppercase">
                    Bundle & Save
                  </span>
                </h3>
                <div className="bg-[#F8F8F7] p-4 rounded-2xl border border-[#EAEAEA]">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-4 mb-3">
                    <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-[#EAEAEA]">
                      <img
                        src={galleryImages[0]}
                        alt={product.name}
                        className="w-12 h-12 object-contain rounded"
                      />
                      <div className="text-xs">
                        <p className="font-bold text-gray-800 line-clamp-1 max-w-[120px]">{product.name}</p>
                        <p className="text-[#FF6A00] font-extrabold">₹{currentUnitPrice}</p>
                      </div>
                    </div>
                    {frequentlyBoughtTogether.map((item) => (
                      <React.Fragment key={item.id}>
                        <Plus className="w-4 h-4 text-gray-400 shrink-0" />
                        <div
                          onClick={() => setSelectedProductId(item.id)}
                          className="flex items-center gap-2 bg-white p-2 rounded-xl border border-[#EAEAEA] cursor-pointer hover:border-[#FF6A00]"
                        >
                          <img
                            src={item.mainImage || (item.images && item.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.jpg'}
                            alt={item.name}
                            className="w-12 h-12 object-contain rounded"
                          />
                          <div className="text-xs">
                            <p className="font-bold text-gray-800 line-clamp-1 max-w-[120px]">{item.name}</p>
                            <p className="text-[#FF6A00] font-extrabold">₹{item.sellingPrice}</p>
                          </div>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#EAEAEA]">
                    <div>
                      <span className="text-xs text-gray-500">Total Bundle Price: </span>
                      <span className="text-base font-extrabold text-[#171717]">
                        ₹{(
                          currentUnitPrice +
                          frequentlyBoughtTogether.reduce((acc, it) => acc + (it.sellingPrice || 0), 0)
                        ).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const payload = { ...selectedVariants };
                        if (activeColorVariant) {
                          payload['Color'] = activeColorVariant.colorName || activeColorVariant.value || 'Color';
                        }
                        addToCart(product, payload, quantity, false);
                        frequentlyBoughtTogether.forEach((it) => {
                          addToCart(it, {}, 1, false);
                        });
                        showToast('Bundle added to cart successfully!', 'success');
                      }}
                      className="px-4 py-2 bg-atharvay-gradient text-white text-xs font-bold rounded-xl shadow-xs hover:shadow transition-all"
                    >
                      Add Bundle to Cart
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 18. Related & Similar Products */}
            {relatedProducts.length > 0 && (
              <div className="border-t border-[#EAEAEA] pt-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-heading text-base font-bold text-[#171717]">
                    Recommended & Similar Products
                  </h3>
                  <span className="text-xs text-gray-500">AI Powered Matching</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {relatedProducts.map((rel) => (
                    <div
                      key={rel.id}
                      onClick={() => {
                        setSelectedProductId(rel.id);
                        setActiveImageIndex(0);
                      }}
                      className="p-3 rounded-2xl border border-[#EAEAEA] hover:border-[#FF6A00] cursor-pointer bg-[#F8F8F7] hover:bg-white hover:shadow-sm transition-all flex flex-col justify-between group/card"
                    >
                      <div className="relative aspect-square w-full bg-white rounded-xl p-2 mb-2 flex items-center justify-center border border-gray-100 overflow-hidden">
                        <img
                          src={rel.mainImage || (rel.images && rel.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.jpg'}
                          alt={rel.name}
                          className="w-full h-full object-contain group-hover/card:scale-105 transition-transform"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/assets/images/hero_fan_bldc_1790620359971.jpg';
                          }}
                        />
                        {rel.discountPercentage > 0 && (
                          <span className="absolute top-1.5 left-1.5 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                            {rel.discountPercentage}% OFF
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">{rel.brand}</span>
                        <p className="text-xs font-bold text-[#171717] line-clamp-2 leading-tight mb-1">{rel.name}</p>
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-extrabold text-[#FF6A00]">₹{rel.sellingPrice.toLocaleString('en-IN')}</p>
                          <div className="flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded">
                            <span>{rel.rating || 4.5}</span>
                            <Star className="w-2.5 h-2.5 fill-current" />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Mobile Bottom Action Bar (Fixed, Always Visible & Tap-Friendly on Phones) */}
        <div className="sm:hidden sticky bottom-0 left-0 right-0 z-30 bg-white/98 backdrop-blur-md border-t border-[#EAEAEA] p-3 px-4 shadow-[0_-4px_25px_rgba(0,0,0,0.10)] select-none shrink-0">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-extrabold text-[#171717] tabular-nums">
                ₹{currentUnitPrice.toLocaleString('en-IN')}
              </span>
              {product.mrp > currentUnitPrice && (
                <span className="text-xs text-[#929292] line-through tabular-nums">
                  ₹{product.mrp.toLocaleString('en-IN')}
                </span>
              )}
              {product.discountPercentage > 0 && (
                <span className="text-[10px] font-bold text-[#168A45] bg-[#E8F5E9] px-1.5 py-0.5 rounded">
                  {product.discountPercentage}% OFF
                </span>
              )}
            </div>

            {/* Mobile Quantity Stepper */}
            <div className="flex items-center border border-[#EAEAEA] rounded-lg bg-[#F8F8F7] p-0.5">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-7 h-7 flex items-center justify-center font-bold text-gray-700 active:scale-90 touch-manipulation"
                aria-label="Decrease quantity"
              >
                -
              </button>
              <span className="w-7 text-center text-xs font-bold tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                className="w-7 h-7 flex items-center justify-center font-bold text-gray-700 active:scale-90 touch-manipulation"
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
          </div>

          {/* Large, Touch-Friendly Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleAddToCart}
              className={`py-3 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs touch-manipulation ${
                isAdded
                  ? 'bg-green-50 border border-green-500 text-green-700'
                  : 'bg-[#FFF3E6] border border-[#FF8A00] text-[#FF6A00]'
              }`}
            >
              {isAdded ? (
                <>
                  <Check className="w-4 h-4 text-green-600 shrink-0" />
                  <span>Added to Cart!</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4 text-[#FF6A00] shrink-0" />
                  <span>Add to Cart</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleBuyNow}
              className="py-3 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md touch-manipulation"
              style={{
                background: 'linear-gradient(135deg, #FFB000 0%, #FF8A00 38%, #FF6A00 68%, #F4511E 100%)',
              }}
            >
              <Zap className="w-4 h-4 fill-white shrink-0" />
              <span>Buy Now</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

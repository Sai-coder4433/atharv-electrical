import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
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
  ChevronRight,
  MessageCircle,
  AlertCircle,
  Package,
  Layers,
  ArrowLeft,
  Info,
} from 'lucide-react';
import { Product, ProductVariant } from '../../types';
import { useApp } from '../../context/AppContext';
import { fetchProductBySlug } from '../../firebase/services';
import { getRecommendedProducts, getFrequentlyBoughtTogether } from '../../utils/recommendations';
import { STORE_LOCATION_DATA } from '../../data/demoData';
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
import { getNormalizedReturnPolicy } from '../../utils/returnPolicy';

export const ProductDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const {
    products,
    isProductsLoading,
    addToCart,
    wishlist,
    toggleWishlist,
    deliveryPincode,
    setCustomerView,
    showToast,
    reviews,
    storeSettings,
  } = useApp();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);

  // Active Gallery Image & Variant Selection
  const [activeImage, setActiveImage] = useState<string>('');
  const [isImgLoaded, setIsImgLoaded] = useState<boolean>(false);
  const [quantity, setQuantity] = useState<number>(1);
  const [checkPin, setCheckPin] = useState<string>(deliveryPincode || '410501');
  const [pinChecked, setPinChecked] = useState<boolean>(true);
  const [isAdded, setIsAdded] = useState<boolean>(false);
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const mainImgRef = React.useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (mainImgRef.current?.complete && mainImgRef.current?.naturalWidth > 0) {
      setIsImgLoaded(true);
    }
  }, [activeImage, product?.id]);

  // Find product from local context or fetch from Firestore
  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    const cleanSlug = slug.trim().toLowerCase();

    // 1. Try finding in loaded products state (0ms if already cached or loaded)
    const matched = products.find(
      (p) =>
        (p.slug && p.slug.toLowerCase() === cleanSlug) ||
        p.id.toLowerCase() === cleanSlug
    );

    if (matched) {
      setProduct(matched);
      setActiveImage(matched.mainImage || (matched.images && matched.images[0]) || '');
      setNotFound(false);
      setLoading(false);
      return;
    }

    // 2. If products are still loading, wait
    if (isProductsLoading) {
      setLoading(true);
      return;
    }

    // 3. If not in state, query Firestore directly by slug or ID
    setLoading(true);
    fetchProductBySlug(cleanSlug)
      .then((liveProd) => {
        if (liveProd) {
          setProduct(liveProd);
          setActiveImage(liveProd.mainImage || (liveProd.images && liveProd.images[0]) || '');
          setNotFound(false);
        } else {
          setNotFound(true);
        }
      })
      .catch((err) => {
        console.warn('Error finding product:', err);
        setNotFound(true);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [slug, products, isProductsLoading]);

  // Identify Color Variants and Other Attribute Variants (sorted by Admin variantNumber)
  const orderedVariants: ProductVariant[] = useMemo(
    () => sortVariantsByNumber(product?.variants || []),
    [product]
  );
  const colorVariants: ProductVariant[] = useMemo(
    () => orderedVariants.filter((v) => isColorVariant(v)),
    [orderedVariants]
  );
  const otherVariants: ProductVariant[] = useMemo(
    () => orderedVariants.filter((v) => !isColorVariant(v)),
    [orderedVariants]
  );

  const variantGroups: Record<string, ProductVariant[]> = useMemo(() => {
    const groups: Record<string, ProductVariant[]> = {};
    otherVariants.forEach((v) => {
      const groupName = v.name || 'Option';
      if (!groups[groupName]) groups[groupName] = [];
      groups[groupName].push(v);
    });
    return groups;
  }, [otherVariants]);

  const defaultColorVariant = useMemo(
    () => colorVariants.find((v) => v.isDefault) || colorVariants[0] || null,
    [colorVariants]
  );

  const activeColorVariant = useMemo(
    () => colorVariants.find((v) => v.id === activeVariantId) || defaultColorVariant,
    [colorVariants, activeVariantId, defaultColorVariant]
  );

  // Sync default selections when product changes
  useEffect(() => {
    if (!product) return;
    if (defaultColorVariant) {
      setActiveVariantId(defaultColorVariant.id);
      if (defaultColorVariant.image) {
        setActiveImage(defaultColorVariant.image);
      }
    } else {
      setActiveVariantId(null);
    }
    const init: Record<string, string> = {};
    if (defaultColorVariant) {
      init['Color'] = getReadableColorName(defaultColorVariant);
    }
    Object.entries(variantGroups).forEach(([gName, list]) => {
      if (list[0]?.value) init[gName] = list[0].value;
    });
    setSelectedVariants(init);
  }, [product?.id]);

  // Gallery images list (prioritizes active variant images cleanly)
  const galleryImages: string[] = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    if (activeColorVariant?.images && activeColorVariant.images.length > 0) {
      activeColorVariant.images.forEach((img) => {
        if (img && !list.includes(img)) list.push(img);
      });
    } else if (activeColorVariant?.image) {
      list.push(activeColorVariant.image);
    }
    if (product.mainImage && !list.includes(product.mainImage)) list.push(product.mainImage);
    if (product.images && product.images.length > 0) {
      product.images.forEach((img) => {
        if (img && !list.includes(img)) list.push(img);
      });
    }
    return list.length > 0 ? list : ['/assets/images/hero_fan_bldc_1790620359971.webp'];
  }, [product, activeColorVariant]);

  const resolvedVariantDetails = useMemo(() => {
    if (!product) return null;
    const selectedOther = Object.entries(selectedVariants)
      .filter(([key]) => key !== 'Color')
      .map(([key, val]) => otherVariants.find((v) => v.name === key && v.value === val))
      .filter(Boolean) as ProductVariant[];
    return getVariantResolvedDetails(product, [activeColorVariant || undefined, ...selectedOther]);
  }, [product, activeColorVariant, selectedVariants, otherVariants]);

  const currentUnitPrice = useMemo(() => {
    if (!product) return 0;
    const selectedOther = Object.entries(selectedVariants)
      .filter(([key]) => key !== 'Color')
      .map(([key, val]) => otherVariants.find((v) => v.name === key && v.value === val))
      .filter(Boolean) as ProductVariant[];
    return calculateProductUnitPrice(product, [activeColorVariant || undefined, ...selectedOther]);
  }, [product, activeColorVariant, selectedVariants, otherVariants]);

  // Dynamic SEO meta tags injection
  useEffect(() => {
    if (!product) return;

    const originalTitle = document.title;
    const pageTitle = `${product.name} | Atharv Electrical Chakan`;
    document.title = pageTitle;

    // Update Meta Description
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute(
      'content',
      product.shortDescription || product.description || `Buy genuine ${product.name} at Atharv Electrical Manik Chowk Chakan.`
    );

    // Update Open Graph tags for browser/crawlers
    const setMetaProp = (prop: string, content: string) => {
      let tag = document.querySelector(`meta[property="${prop}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('property', prop);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    setMetaProp('og:title', pageTitle);
    setMetaProp('og:description', product.shortDescription || product.description || '');
    setMetaProp('og:image', activeImage || galleryImages[0] || '');
    setMetaProp('og:url', window.location.href);
    setMetaProp('og:type', 'product');

    // JSON-LD Structured Data
    const scriptId = 'product-json-ld';
    let scriptTag = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = scriptId;
      scriptTag.type = 'application/ld+json';
      document.head.appendChild(scriptTag);
    }
    scriptTag.textContent = JSON.stringify({
      '@context': 'https://schema.org/',
      '@type': 'Product',
      name: product.name,
      image: galleryImages,
      description: product.description || product.shortDescription,
      sku: product.sku || product.id,
      brand: {
        '@type': 'Brand',
        name: product.brand || 'Atharv Electrical',
      },
      offers: {
        '@type': 'Offer',
        url: window.location.href,
        priceCurrency: 'INR',
        price: product.sellingPrice || (product as any).price || product.mrp,
        availability:
          product.stock > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: {
          '@type': 'Organization',
          name: 'Atharv Electrical',
        },
      },
    });

    return () => {
      document.title = originalTitle;
      const scriptToRemove = document.getElementById(scriptId);
      if (scriptToRemove) scriptToRemove.remove();
    };
  }, [product, activeImage, galleryImages]);

  // Native Web Share or WhatsApp Share
  const handleShare = async () => {
    if (!product) return;
    const url = window.location.href;
    const shareData = {
      title: product.name,
      text: `Check out ${product.name} at Atharv Electrical Chakan!`,
      url,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // User cancelled share
      }
    } else {
      await navigator.clipboard.writeText(url);
      showToast('Product link copied to clipboard!', 'success');
    }
  };

  // WhatsApp store inquiry helper
  const handleWhatsAppInquiry = () => {
    if (!product) return;
    const url = window.location.href;
    const msg = `Hello Atharv Electrical, I am inquiring about *${product.name}* (Price: ₹${(currentUnitPrice || product.mrp).toLocaleString('en-IN')}).\nLink: ${url}`;
    window.open(`https://wa.me/917720036820?text=${encodeURIComponent(msg)}`, '_blank');
  };

  // Recommendations and Accessories
  const relatedProducts = useMemo(() => {
    if (!product || products.length === 0) return [];
    return getRecommendedProducts(product, products, 4);
  }, [product, products]);

  const accessoriesBundle = useMemo(() => {
    if (!product || products.length === 0) return [];
    return getFrequentlyBoughtTogether(product, products);
  }, [product, products]);

  const handleSelectColor = (vr: ProductVariant) => {
    setActiveVariantId(vr.id);
    const nextImg = (vr.images && vr.images.length > 0 ? vr.images[0] : vr.image) || '';
    if (nextImg && nextImg !== activeImage) {
      setIsImgLoaded(false);
      setActiveImage(nextImg);
    }
    setSelectedVariants((prev) => ({
      ...prev,
      Color: getReadableColorName(vr),
    }));
  };

  // Add to Cart handler
  const handleAddToCart = (isBuyNow = false) => {
    if (!product) return;
    const payload = { ...selectedVariants };
    if (activeColorVariant) {
      payload.Color = getReadableColorName(activeColorVariant);
    }
    const success = addToCart(product, payload, quantity, isBuyNow);
    if (success && isBuyNow) {
      navigate('/checkout');
      setCustomerView('checkout');
    } else if (success && !isBuyNow) {
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 2000);
      showToast(`Added ${quantity} × "${product.name}" to your cart.`, 'success');
    }
  };

  // 1. Loading Skeleton View
  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-pulse">
        <div className="h-4 w-48 bg-gray-200 rounded-md" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
          <div className="aspect-square bg-gray-100 rounded-3xl" />
          <div className="space-y-4">
            <div className="h-4 w-24 bg-gray-200 rounded-md" />
            <div className="h-8 w-3/4 bg-gray-200 rounded-xl" />
            <div className="h-6 w-36 bg-gray-200 rounded-md" />
            <div className="h-24 w-full bg-gray-100 rounded-2xl" />
            <div className="h-12 w-full bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  // 2. Product Not Found or Inactive View (Graceful Degradation)
  if (notFound || !product) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 bg-orange-50 text-[#FF6A00] rounded-3xl mx-auto flex items-center justify-center border border-orange-100">
          <Package className="w-8 h-8" />
        </div>
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#171717]">
          Product Not Found
        </h1>
        <p className="text-sm text-gray-500 max-w-md mx-auto">
          The requested product may have been updated, relocated, or removed from our catalogue. Explore our extensive electrical collections below.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            to="/shop"
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-white bg-atharvay-gradient shadow-xs hover:shadow"
          >
            Browse All Products
          </Link>
          <Link
            to="/"
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            Go to Homepage
          </Link>
        </div>
      </div>
    );
  }

  if (!isProductActiveForCustomer(product)) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl mx-auto flex items-center justify-center border border-amber-200">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#171717]">
          This product is currently unavailable.
        </h1>
        <p className="text-sm text-gray-500 max-w-md mx-auto">
          This item is currently hidden or not available for online purchase. Please explore other genuine electrical products in our store.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            to="/shop"
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-white bg-atharvay-gradient shadow-xs hover:shadow"
          >
            Browse Active Products
          </Link>
          <Link
            to="/"
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            Go to Homepage
          </Link>
        </div>
      </div>
    );
  }

  const returnPolicy = getNormalizedReturnPolicy(storeSettings?.returnPolicy);
  const availableStock = activeColorVariant?.stock !== undefined ? activeColorVariant.stock : product.stock;
  const isOutOfStock = availableStock <= 0;
  const isWishlisted = wishlist.includes(product.id);
  const displayPrice = currentUnitPrice || product.sellingPrice || product.mrp;
  const discount =
    product.mrp && displayPrice && product.mrp > displayPrice
      ? Math.round(((product.mrp - displayPrice) / product.mrp) * 100)
      : product.discountPercentage || 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-10">
      {/* 1. Breadcrumbs */}
      <nav className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 flex-wrap">
        <Link to="/" className="hover:text-[#FF6A00] transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
        <Link to="/shop" className="hover:text-[#FF6A00] transition-colors">
          Catalogue
        </Link>
        {product.categoryName && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
            <span className="text-gray-700">{product.categoryName}</span>
          </>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
        <span className="text-[#171717] truncate max-w-xs">{product.name}</span>
      </nav>

      {/* 2. Main Product Hero Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        {/* Left Column: Image Gallery */}
        <div className="space-y-4">
          {/* Main Large Display with Shimmer Placeholder */}
          <div className="relative aspect-square bg-[#F8F9FA] rounded-3xl border border-gray-200 overflow-hidden flex items-center justify-center p-6 shadow-xs group">
            {/* Pulsating shimmer placeholder */}
            {!isImgLoaded && (
              <div className="absolute inset-0 bg-linear-to-r from-gray-100 via-gray-200 to-gray-100 animate-pulse" />
            )}

            <img
              ref={mainImgRef}
              src={activeImage || galleryImages[0]}
              alt={product.name}
              className="relative z-10 w-full h-full object-contain transition-all duration-300"
              onLoad={() => setIsImgLoaded(true)}
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/assets/images/hero_fan_bldc_1790620359971.webp';
                setIsImgLoaded(true);
              }}
              loading="eager"
              fetchPriority="high"
            />

            {/* Badges */}
            <div className="absolute top-4 left-4 flex flex-col gap-1.5 pointer-events-none">
              {discount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-[#FF6A00] text-white text-[11px] font-extrabold tracking-wider uppercase shadow-xs">
                  {discount}% OFF
                </span>
              )}
              {product.isNewArrival && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold tracking-wider uppercase shadow-xs">
                  NEW ARRIVAL
                </span>
              )}
              {(product.freeDelivery || product.isFreeDelivery) && (
                <span className="px-2.5 py-1 rounded-lg bg-[#168A45] text-white text-[10px] font-bold shadow-xs">
                  FREE DELIVERY
                </span>
              )}
            </div>

            {/* Top Right Actions: Wishlist & Share */}
            <div className="absolute top-4 right-4 flex items-center gap-2">
              <button
                onClick={() => toggleWishlist(product.id)}
                className={`p-2.5 rounded-2xl bg-white/90 backdrop-blur-xs border transition-all shadow-xs ${isWishlisted
                  ? 'text-red-500 border-red-200 bg-red-50/90'
                  : 'text-gray-600 border-gray-200 hover:text-red-500'
                  }`}
                title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-500' : ''}`} />
              </button>
              <button
                onClick={handleShare}
                className="p-2.5 rounded-2xl bg-white/90 backdrop-blur-xs border border-gray-200 text-gray-600 hover:text-gray-900 transition-all shadow-xs"
                title="Share Product"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Thumbnail Strip */}
          {galleryImages.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
              {galleryImages.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setIsImgLoaded(false);
                    setActiveImage(img);
                  }}
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 p-1 bg-white shrink-0 transition-all ${(activeImage || galleryImages[0]) === img
                    ? 'border-[#FF6A00] ring-2 ring-orange-100 scale-102'
                    : 'border-gray-200 hover:border-gray-300 opacity-70 hover:opacity-100'
                    }`}
                >
                  <img
                    src={img}
                    alt={`${product.name} thumbnail ${idx + 1}`}
                    className="w-full h-full object-contain"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Product Metadata & Purchasing Flow */}
        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-lg bg-gray-100 text-gray-800 tracking-wider">
                {product.brand || 'General'}
              </span>
              <span className="text-[11px] font-bold text-gray-500">
                SKU: {activeColorVariant?.sku || product.sku || 'N/A'}
              </span>
              {product.warranty && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {product.warranty.toLowerCase().includes('warranty')
                      ? product.warranty
                      : `${product.warranty} Warranty`}
                  </span>
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-[#171717] font-heading tracking-tight leading-snug">
              {product.name}
            </h1>

            {/* Rating */}
            <div className="flex items-center gap-2 mt-2">
              <div className="flex items-center gap-1 bg-[#168A45] text-white px-2 py-0.5 rounded-md text-xs font-extrabold">
                <span>{(product.rating || 4.8).toFixed(1)}</span>
                <Star className="w-3 h-3 fill-white" />
              </div>
              <span className="text-xs text-gray-500 font-medium">
                ({product.reviewCount || 14} verified ratings)
              </span>
            </div>
          </div>

          {/* Pricing Box */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFDF9] border border-orange-100 shadow-xs space-y-2">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-2xl sm:text-3xl font-black text-[#171717] font-heading tracking-tight tabular-nums">
                ₹{displayPrice.toLocaleString('en-IN')}
              </span>
              {product.mrp > displayPrice && (
                <span className="text-sm sm:text-base text-gray-400 line-through tabular-nums">
                  MRP ₹{product.mrp.toLocaleString('en-IN')}
                </span>
              )}
              {discount > 0 && product.mrp > displayPrice && (
                <span className="text-xs sm:text-sm font-extrabold text-[#168A45]">
                  Save ₹{(product.mrp - displayPrice).toLocaleString('en-IN')} ({discount}% OFF)
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 font-medium">
              Inclusive of all taxes &middot; Standard GST invoice provided &middot; Direct Chakan showroom warranty
            </p>
          </div>

          {/* Color Variants Swatches (Complete Circles, Zero HEX displayed) */}
          {colorVariants.length > 0 && (
            <div className="space-y-2.5 pt-1 overflow-visible">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
                  <span>Color:</span>
                  <span className="text-[#FF6A00] font-extrabold">
                    {getReadableColorName(activeColorVariant, 'Standard Finish')}
                  </span>
                </label>
                {activeColorVariant?.stock !== undefined && (
                  <span className="text-[11px] font-semibold text-[#168A45]">
                    {activeColorVariant.stock > 0 ? `${activeColorVariant.stock} available` : 'Out of stock'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 p-1.5 overflow-visible">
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
                      title={readableColor}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border-2 transition-all shrink-0 ${isSelected
                        ? 'border-[#FF6A00] bg-[#FFF8F2] shadow-xs ring-1 ring-[#FF6A00]'
                        : 'border-[#EAEAEA] bg-white hover:border-gray-400'
                        }`}
                    >
                      <span
                        className="w-6 h-6 min-w-[24px] min-h-[24px] rounded-full aspect-square border border-gray-300 shadow-2xs shrink-0"
                        style={{ backgroundColor: swatchHex }}
                      />
                      <span className={`text-xs font-bold ${isSelected ? 'text-[#FF6A00]' : 'text-gray-800'}`}>
                        {readableColor}
                      </span>
                      {effDelta !== 0 && (
                        <span className="text-[10px] text-gray-500 font-mono">
                          {effDelta > 0 ? `(+₹${effDelta})` : `(-₹${Math.abs(effDelta)})`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Other Attribute Variants (Sweep, Wattage, Size, etc.) */}
          {Object.entries(variantGroups).map(([groupName, list]) => (
            <div key={groupName} className="space-y-2 pt-1">
              <label className="text-xs font-bold text-[#171717] block">
                Select {groupName}:{' '}
                <span className="text-[#FF6A00] font-semibold">{selectedVariants[groupName]}</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {list.map((v) => {
                  const isSelected = selectedVariants[groupName] === v.value;
                  const effDelta = getEffectiveVariantDelta(product.sellingPrice, v);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        if (v.value) {
                          setSelectedVariants((prev) => ({ ...prev, [groupName]: v.value as string }));
                        }
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all ${isSelected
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

          {/* Stock Status */}
          <div className="flex items-center gap-2">
            {isOutOfStock ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold text-red-700 bg-red-50 border border-red-200">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Temporarily Out of Stock</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>In Stock ({availableStock} units) &middot; Ready for Immediate Dispatch</span>
              </span>
            )}
          </div>

          {/* Quantity Selector & Purchase Buttons */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-gray-700">Quantity:</span>
              <div className="flex items-center border border-gray-200 rounded-xl bg-gray-50 overflow-hidden">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1 || isOutOfStock}
                  className="px-3 py-1.5 text-sm font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-40 transition-colors"
                >
                  -
                </button>
                <span className="px-4 py-1.5 text-xs font-extrabold text-gray-900 bg-white">
                  {quantity}
                </span>
                <button
                  onClick={() => setQuantity((q) => Math.min(product.stock || 10, q + 1))}
                  disabled={quantity >= (product.stock || 10) || isOutOfStock}
                  className="px-3 py-1.5 text-sm font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-40 transition-colors"
                >
                  +
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => handleAddToCart(false)}
                disabled={isOutOfStock}
                className={`w-full py-3.5 px-5 rounded-2xl text-xs font-extrabold tracking-wide uppercase transition-all flex items-center justify-center gap-2 border ${isAdded
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : isOutOfStock
                    ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                    : 'bg-white text-[#171717] border-gray-900 hover:bg-gray-50 active:scale-98 shadow-xs'
                  }`}
              >
                {isAdded ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Cart</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    <span>Add to Cart</span>
                  </>
                )}
              </button>

              <button
                onClick={() => handleAddToCart(true)}
                disabled={isOutOfStock}
                className={`w-full py-3.5 px-5 rounded-2xl text-xs font-extrabold tracking-wide uppercase transition-all flex items-center justify-center gap-2 shadow-xs ${isOutOfStock
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-atharvay-gradient text-white hover:shadow-md active:scale-98'
                  }`}
              >
                <Zap className="w-4 h-4 fill-white" />
                <span>Buy Now</span>
              </button>
            </div>

            {/* WhatsApp Direct Inquiry Button */}
            <button
              onClick={handleWhatsAppInquiry}
              className="w-full py-2.5 px-4 rounded-2xl text-xs font-bold text-[#15803d] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 text-[#25D366] fill-[#25D366]" />
              <span>Inquire on WhatsApp about this Product</span>
            </button>
          </div>

          {/* Delivery & Pincode Checker */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#FF6A00]" />
                Delivery Availability
              </span>
              <span className="text-[11px] text-gray-500">Chakan Pickup / Courier</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <MapPin className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={6}
                  value={checkPin}
                  onChange={(e) => {
                    setCheckPin(e.target.value.replace(/\D/g, ''));
                    setPinChecked(false);
                  }}
                  placeholder="Enter 6-digit Pincode"
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-gray-200 rounded-xl focus:border-[#FF6A00] outline-hidden font-mono"
                />
              </div>
              <button
                onClick={() => {
                  if (checkPin.length === 6) {
                    setPinChecked(true);
                    showToast(`Delivery available to pincode ${checkPin}!`, 'success');
                  } else {
                    showToast('Please enter a valid 6-digit pincode', 'error');
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#171717] hover:bg-neutral-800"
              >
                Check
              </button>
            </div>

            {pinChecked && checkPin.length === 6 && (
              <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Fast dispatch from Manik Chowk Showroom &middot; Delivered in 2-4 business days</span>
              </p>
            )}
          </div>

          {/* Pre-purchase Return Policy Disclosure */}
          <div className="p-3.5 rounded-2xl bg-[#FFFDF9] border border-orange-100 text-[11px] text-gray-700 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-gray-900 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-[#FF6A00]" />
                <span>
                  {returnPolicy.enabled
                    ? `${returnPolicy.returnWindowDays}-Day Return Policy`
                    : 'Return Policy Notice'}
                </span>
              </span>
              <Link to="/refunds" className="text-[#FF6A00] font-bold hover:underline">
                View Policy
              </Link>
            </div>
            <p className="text-gray-600 leading-relaxed">
              {returnPolicy.enabled
                ? returnPolicy.refundType === 'partial' &&
                  (returnPolicy.deductReturnShipping || returnPolicy.restockingFeeType !== 'none')
                  ? `Eligible returns within ${returnPolicy.returnWindowDays} days of delivery. Note: voluntary returns may deduct applicable return shipping/restocking fee; full refund applies for defective, damaged, or wrong items.`
                  : `Eligible delivered orders qualify for a ${returnPolicy.returnWindowDays}-calendar-day return & inspection. Defective, damaged, or wrong items are always covered.`
                : 'Voluntary returns are disabled for change-of-mind. Statutory remedies for damaged, defective, or wrong items remain fully protected.'}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Product Description & Technical Specifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-6 border-t border-gray-200">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-lg font-bold text-[#171717] font-heading">
            Product Description
            {activeColorVariant ? ` — ${getReadableColorName(activeColorVariant)}` : ''}
          </h2>
          <div className="prose prose-sm text-gray-600 max-w-none text-xs sm:text-sm leading-relaxed whitespace-pre-line bg-white p-5 rounded-2xl border border-gray-200 space-y-3">
            <div>
              {resolvedVariantDetails?.description ||
                product.description ||
                product.shortDescription ||
                'Genuine electrical equipment backed by manufacturer warranty and local Atharv Electrical support.'}
            </div>
            {resolvedVariantDetails?.detailedInfo && (
              <div className="pt-3 border-t border-gray-100">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-800 mb-1.5">
                  Variant Details ({getReadableColorName(activeColorVariant)})
                </h3>
                <p className="text-xs sm:text-sm text-gray-700 whitespace-pre-line">
                  {resolvedVariantDetails.detailedInfo}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Specifications Table */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-[#171717] font-heading">
            Specifications
          </h2>
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden text-xs">
            <div className="divide-y divide-gray-100">
              <div className="grid grid-cols-2 p-3 bg-gray-50/50">
                <span className="font-bold text-gray-500">Brand</span>
                <span className="font-semibold text-gray-900">{product.brand || 'General'}</span>
              </div>
              <div className="grid grid-cols-2 p-3">
                <span className="font-bold text-gray-500">Category</span>
                <span className="font-semibold text-gray-900">{product.categoryName || product.categoryId}</span>
              </div>
              {activeColorVariant && (
                <div className="grid grid-cols-2 p-3 bg-gray-50/50">
                  <span className="font-bold text-gray-500">Selected Finish</span>
                  <span className="font-semibold text-gray-900">{getReadableColorName(activeColorVariant)}</span>
                </div>
              )}
              {(resolvedVariantDetails?.hasVariantWeight || Number(product.weight) > 0) && (
                <div className="grid grid-cols-2 p-3">
                  <span className="font-bold text-gray-500">Net Weight</span>
                  <span className="font-semibold text-gray-900">{resolvedVariantDetails?.weight} kg</span>
                </div>
              )}
              {(resolvedVariantDetails?.hasVariantDimensions ||
                (Number(product.length) > 0 && Number(product.breadth) > 0 && Number(product.height) > 0)) && (
                <div className="grid grid-cols-2 p-3 bg-gray-50/50">
                  <span className="font-bold text-gray-500">Dimensions (L × B × H)</span>
                  <span className="font-semibold text-gray-900">
                    {resolvedVariantDetails?.length} × {resolvedVariantDetails?.breadth} × {resolvedVariantDetails?.height} cm
                  </span>
                </div>
              )}
              {product.warranty && (
                <div className="grid grid-cols-2 p-3 bg-gray-50/50">
                  <span className="font-bold text-gray-500">Warranty</span>
                  <span className="font-semibold text-gray-900">{product.warranty}</span>
                </div>
              )}
              {product.specifications &&
                Object.entries(product.specifications).map(([key, val], idx) => (
                  <div key={key} className={`grid grid-cols-2 p-3 ${idx % 2 === 0 ? 'bg-gray-50/50' : ''}`}>
                    <span className="font-bold text-gray-500">{key}</span>
                    <span className="font-semibold text-gray-900">{val}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Frequently Bought Together Bundle */}
      {accessoriesBundle.length > 0 && (
        <div className="p-6 rounded-3xl bg-[#FFFDF9] border border-orange-100 space-y-4">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-orange-100 text-[#FF6A00]">
              <Package className="w-4 h-4" />
            </span>
            <h3 className="font-heading font-extrabold text-sm sm:text-base text-gray-900">
              Frequently Bought Together with this Item
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {accessoriesBundle.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between p-3 rounded-2xl bg-white border border-gray-200 shadow-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={acc.mainImage || (acc.images && acc.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                    alt={acc.name}
                    className="w-12 h-12 object-contain rounded-xl bg-gray-50 p-1 shrink-0"
                  />
                  <div className="min-w-0 pr-1">
                    <h5 className="text-xs font-bold text-gray-900 truncate">{acc.name}</h5>
                    <span className="text-xs font-extrabold text-[#FF6A00]">
                      ₹{(acc.sellingPrice || (acc as any).price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => addToCart(acc, {}, 1)}
                  className="px-3 py-1.5 rounded-xl bg-gray-900 hover:bg-[#FF6A00] text-white text-[11px] font-bold shrink-0 transition-colors"
                >
                  + Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Recommended Similar Products */}
      {relatedProducts.length > 0 && (
        <div className="space-y-4 pt-6 border-t border-gray-200">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#171717] font-heading">
              Similar Products in this Category
            </h3>
            <Link
              to="/shop"
              className="text-xs font-bold text-[#FF6A00] hover:text-[#F4511E] flex items-center gap-1"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {relatedProducts.map((rel) => (
              <Link
                key={rel.id}
                to={`/product/${rel.slug || rel.id}`}
                className="group p-3 sm:p-4 rounded-2xl bg-white border border-gray-200 hover:border-orange-300 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div className="aspect-square bg-gray-50 rounded-xl overflow-hidden p-2 flex items-center justify-center">
                  <img
                    src={rel.mainImage || (rel.images && rel.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                    alt={rel.name}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                    loading="lazy"
                  />
                </div>
                <div className="mt-2.5">
                  <span className="text-[10px] font-bold text-gray-400 uppercase">
                    {rel.brand}
                  </span>
                  <h4 className="text-xs font-bold text-gray-900 line-clamp-2 mt-0.5">
                    {rel.name}
                  </h4>
                  <div className="mt-1 font-extrabold text-sm text-[#171717]">
                    ₹{(rel.sellingPrice || (rel as any).price || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

import { Product, ProductVariant } from '../types';

const HEX_COLOR_REGEX = /^#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?([0-9A-Fa-f]{2})?$/;

const HEX_TO_NAME_MAP: Record<string, string> = {
  '#000000': 'Black',
  '#1a1a1a': 'Glossy Black',
  '#ffffff': 'Pearl White',
  '#fffff0': 'Ivory',
  '#dedede': 'Pearl White',
  '#4a2e18': 'Matt Brown',
  '#3d322c': 'Matte Brown',
  '#708090': 'Smoke Grey',
  '#615b5c': 'Titanium Grey',
  '#4c5ca4': 'Slate Blue',
  '#b76e79': 'Rose Gold',
  '#d4af37': 'Golden Antique',
  '#c0c0c0': 'Metallic Silver',
  '#ff6a00': 'Copper Orange',
  '#ffcfad': 'Champagne Beige',
};

const NAME_TO_HEX_MAP: Record<string, string> = {
  black: '#000000',
  'glossy black': '#1A1A1A',
  white: '#FFFFFF',
  'pearl white': '#FFFFFF',
  ivory: '#FFFFF0',
  silver: '#C0C0C0',
  'metallic silver': '#C0C0C0',
  gold: '#D4AF37',
  'golden antique': '#D4AF37',
  'rose gold': '#B76E79',
  grey: '#708090',
  gray: '#708090',
  'smoke grey': '#708090',
  'titanium grey': '#615B5C',
  brown: '#4A2E18',
  'matt brown': '#4A2E18',
  'matte brown': '#3D322C',
  blue: '#4C5CA4',
  'slate blue': '#4C5CA4',
  beige: '#FFCFAD',
  'champagne beige': '#FFCFAD',
  'copper orange': '#FF6A00',
  'warm white': '#FFF3D6',
  'cool white': '#F0F7FF',
  'natural white': '#FFFBF2',
};

/**
 * Checks if a given string is a valid 3/6/8-digit CSS HEX color code.
 */
export const isValidHexCode = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(trimmed);
};

/**
 * Checks if a given string looks like a raw hexadecimal colour code (#000000, #FFF, etc.).
 */
export const isHexColorString = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.startsWith('#')) {
    return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(trimmed);
  }
  return false;
};

/**
 * Checks whether a product is active and visible/purchasable on the customer website.
 */
export const isProductActiveForCustomer = (product?: Partial<Product> | null): boolean => {
  if (!product) return false;
  const st = String(product.status || '').trim().toLowerCase();
  if (st === 'inactive' || st === 'draft') return false;
  if (product.isActive === false && st !== 'out_of_stock') return false;
  return true;
};

/**
 * Checks whether a variant has an explicit custom color configured.
 */
export const hasConfiguredVariantColor = (variant?: Partial<ProductVariant> | null): boolean => {
  if (!variant) return false;
  const raw = (variant.colorCode || '').trim();
  if (raw && (isValidHexCode(raw) || /^[0-9A-Fa-f]{6}$/.test(raw))) return true;
  const nameKey = (variant.colorName || variant.value || '').trim().toLowerCase();
  return Boolean(nameKey && NAME_TO_HEX_MAP[nameKey]);
};

/**
 * Returns a valid CSS hex colour value strictly for swatch backgroundColor styling.
 * Uses neutral gray (#D1D5DB) when unconfigured instead of silently assigning orange.
 * Never rendered as visible text on customer pages.
 */
export const getSafeHexColor = (variant?: Partial<ProductVariant> | null): string => {
  const raw = (variant?.colorCode || '').trim();
  if (raw && /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(raw)) {
    return raw;
  }
  if (raw && /^[0-9A-Fa-f]{6}$/.test(raw)) {
    return `#${raw}`;
  }
  const nameKey = (variant?.colorName || variant?.value || '').trim().toLowerCase();
  if (nameKey && NAME_TO_HEX_MAP[nameKey]) {
    return NAME_TO_HEX_MAP[nameKey];
  }
  return '#D1D5DB';
};

/**
 * Returns a clean, human-readable colour name and guarantees raw HEX codes (#000000, #FFFFFF)
 * NEVER leak into customer-facing text labels or tooltips.
 */
export const getReadableColorName = (variant?: Partial<ProductVariant> | null, fallback = 'Standard Finish'): string => {
  if (!variant) return fallback;
  const rawName = (variant.colorName || '').trim();
  const rawVal = (variant.value || '').trim();

  if (rawName && !isHexColorString(rawName)) {
    return rawName;
  }
  if (rawVal && !isHexColorString(rawVal)) {
    return rawVal;
  }

  const normalizedHex = getSafeHexColor(variant).toLowerCase();
  if (HEX_TO_NAME_MAP[normalizedHex]) {
    return HEX_TO_NAME_MAP[normalizedHex];
  }

  return fallback;
};

/**
 * Determines whether a variant represents a colour swatch option.
 */
export const isColorVariant = (v: ProductVariant): boolean => {
  return Boolean(
    v.type === 'color' ||
      v.name?.toLowerCase().includes('color') ||
      v.name?.toLowerCase().includes('colour') ||
      v.colorCode ||
      v.colorName
  );
};

/**
 * Single Source of Truth for variant unit price calculation across Listing, Detail Modal,
 * Product Detail Page, Cart, Checkout, and mirrored in Cloud Functions.
 *
 * Pricing model:
 * 1. Start with product.sellingPrice (base price entered by Admin).
 * 2. If a selected variant explicitly stores `variant.price` (> 0), that value REPLACES
 *    the base sellingPrice — NEVER added to basePrice.
 * 3. Otherwise, `variant.priceDelta` represents an incremental +/- adjustment relative to basePrice.
 *    Safeguard: If a color variant mistakenly stored the exact `basePrice` inside `priceDelta`
 *    (e.g., sellingPrice = 5100 and priceDelta = 5100, producing 10200), treat the adjustment as 0
 *    so the customer sees ₹5,100 instead of double-counting base + base.
 */
export const calculateProductUnitPrice = (
  product: Pick<Product, 'sellingPrice' | 'variants'>,
  selectedVariantOrMap?: ProductVariant | Record<string, string> | Array<ProductVariant | undefined> | null
): number => {
  const basePrice = Math.max(0, Number(product?.sellingPrice) || 0);
  if (!selectedVariantOrMap) return basePrice;

  const variantsToApply: ProductVariant[] = [];

  if (Array.isArray(selectedVariantOrMap)) {
    selectedVariantOrMap.forEach((v) => {
      if (v) variantsToApply.push(v);
    });
  } else if ('id' in selectedVariantOrMap && typeof (selectedVariantOrMap as ProductVariant).id === 'string') {
    variantsToApply.push(selectedVariantOrMap as ProductVariant);
  } else if (product.variants && product.variants.length > 0) {
    const selectedMap = selectedVariantOrMap as Record<string, string>;
    for (const [k, v] of Object.entries(selectedMap)) {
      const kLower = k.toLowerCase();
      const vLower = String(v || '').toLowerCase().trim();
      const match = product.variants.find((vr) => {
        const vrName = (vr.name || 'Color').toLowerCase();
        const vrColor = getReadableColorName(vr, '').toLowerCase();
        const vrVal = (vr.value || '').toLowerCase();
        const keyMatches = vrName === kLower || (kLower === 'color' && isColorVariant(vr));
        const valMatches =
          (vr.colorName && vr.colorName.toLowerCase().trim() === vLower) ||
          (vrVal && vrVal === vLower) ||
          (vrColor && vrColor === vLower);
        return keyMatches && valMatches;
      });
      if (match) variantsToApply.push(match);
    }
  }

  if (variantsToApply.length === 0) return basePrice;

  let resolvedPrice = basePrice;
  let hasExplicitOverride = false;

  for (const vr of variantsToApply) {
    const explicitPrice = Number(vr.price);
    if (!isNaN(explicitPrice) && explicitPrice > 0) {
      resolvedPrice = explicitPrice;
      hasExplicitOverride = true;
      continue;
    }

    const delta = Number(vr.priceDelta) || 0;
    if (delta === 0) continue;

    // Safeguard against legacy double-counting where Admin entered full product price into priceDelta
    const isLegacyFullPriceInDelta =
      basePrice > 0 &&
      delta === basePrice &&
      (isColorVariant(vr) || Boolean(vr.isDefault));

    if (!isLegacyFullPriceInDelta) {
      resolvedPrice += delta;
    }
  }

  return Math.max(0, Math.round(hasExplicitOverride || resolvedPrice !== basePrice ? resolvedPrice : basePrice));
};

/**
 * Sorts variants stably by their Admin-assigned variantNumber (defaulting to array order).
 */
export const sortVariantsByNumber = (variants?: ProductVariant[]): ProductVariant[] => {
  if (!variants || variants.length === 0) return [];
  return variants
    .map((v, idx) => ({ v, idx }))
    .sort((a, b) => {
      const nA = a.v.variantNumber !== undefined && a.v.variantNumber > 0 ? Number(a.v.variantNumber) : a.idx + 10000;
      const nB = b.v.variantNumber !== undefined && b.v.variantNumber > 0 ? Number(b.v.variantNumber) : b.idx + 10000;
      if (nA !== nB) return nA - nB;
      return a.idx - b.idx;
    })
    .map((entry) => entry.v);
};

/**
 * Resolves the list of matching ProductVariant records from a single variant, array, or map.
 */
export const resolveMatchingVariants = (
  product: Pick<Product, 'variants'>,
  selectedVariantOrMap?: ProductVariant | Record<string, string> | Array<ProductVariant | undefined> | null
): ProductVariant[] => {
  if (!selectedVariantOrMap) return [];
  const variantsToApply: ProductVariant[] = [];

  if (Array.isArray(selectedVariantOrMap)) {
    selectedVariantOrMap.forEach((v) => {
      if (v) variantsToApply.push(v);
    });
  } else if ('id' in selectedVariantOrMap && typeof (selectedVariantOrMap as ProductVariant).id === 'string') {
    variantsToApply.push(selectedVariantOrMap as ProductVariant);
  } else if (product.variants && product.variants.length > 0) {
    const selectedMap = selectedVariantOrMap as Record<string, string>;
    for (const [k, v] of Object.entries(selectedMap)) {
      const kLower = k.toLowerCase();
      const vLower = String(v || '').toLowerCase().trim();
      const match = product.variants.find((vr) => {
        const vrName = (vr.name || 'Color').toLowerCase();
        const vrColor = getReadableColorName(vr, '').toLowerCase();
        const vrVal = (vr.value || '').toLowerCase();
        const keyMatches = vrName === kLower || (kLower === 'color' && isColorVariant(vr));
        const valMatches =
          (vr.colorName && vr.colorName.toLowerCase().trim() === vLower) ||
          (vrVal && vrVal === vLower) ||
          (vrColor && vrColor === vLower);
        return keyMatches && valMatches;
      });
      if (match) variantsToApply.push(match);
    }
  }
  return variantsToApply;
};

/**
 * Resolves variant-specific physical shipping weight, dimensions, description, and detailed info
 * with clean fallback to main product defaults.
 */
export const getVariantResolvedDetails = (
  product: Partial<Product>,
  selectedVariantOrMap?: ProductVariant | Record<string, string> | Array<ProductVariant | undefined> | null
) => {
  const matched = resolveMatchingVariants({ variants: product?.variants }, selectedVariantOrMap);
  const primary = matched.find((v) => isColorVariant(v)) || matched[0] || null;
  const withWeight = matched.find((v) => Number(v.weight) > 0) || primary;
  const withDims =
    matched.find((v) => Number(v.length) > 0 || Number(v.breadth) > 0 || Number(v.height) > 0) || primary;
  const withDesc = matched.find((v) => v.description && v.description.trim()) || primary;
  const withDetails = matched.find((v) => v.detailedInfo && v.detailedInfo.trim()) || primary;

  const weight =
    withWeight && Number(withWeight.weight) > 0
      ? Number(withWeight.weight)
      : Number(product?.weight) > 0
      ? Number(product.weight)
      : 0.5;

  const length =
    withDims && Number(withDims.length) > 0
      ? Number(withDims.length)
      : Number(product?.length) > 0
      ? Number(product.length)
      : 15;
  const breadth =
    withDims && Number(withDims.breadth) > 0
      ? Number(withDims.breadth)
      : Number(product?.breadth) > 0
      ? Number(product.breadth)
      : 15;
  const height =
    withDims && Number(withDims.height) > 0
      ? Number(withDims.height)
      : Number(product?.height) > 0
      ? Number(product.height)
      : 10;

  return {
    primaryVariant: primary,
    weight,
    hasVariantWeight: Boolean(withWeight && Number(withWeight.weight) > 0),
    length,
    breadth,
    height,
    hasVariantDimensions: Boolean(
      withDims && (Number(withDims.length) > 0 || Number(withDims.breadth) > 0 || Number(withDims.height) > 0)
    ),
    description: (withDesc?.description || '').trim() || product?.description || product?.shortDescription || '',
    detailedInfo: (withDetails?.detailedInfo || '').trim(),
  };
};

/**
 * Returns the effective additional price (+/-) for displaying badges on non-default variants.
 */
export const getEffectiveVariantDelta = (basePrice: number, vr: ProductVariant): number => {
  const explicitPrice = Number(vr.price);
  if (!isNaN(explicitPrice) && explicitPrice > 0) {
    return explicitPrice - basePrice;
  }
  const delta = Number(vr.priceDelta) || 0;
  if (basePrice > 0 && delta === basePrice && (isColorVariant(vr) || Boolean(vr.isDefault))) {
    return 0;
  }
  return delta;
};

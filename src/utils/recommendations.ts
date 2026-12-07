import { Product, Order } from '../types';
import { isProductActiveForCustomer } from './pricing';

export interface RecommendationScore {
  product: Product;
  score: number;
  matchReasons: string[];
}

/**
 * Calculates recommendation score between a target product and candidate products:
 * - Category match: +40 pts
 * - Subcategory match: +30 pts
 * - Brand match: +20 pts
 * - Price proximity (within +/- 30%): +10 pts
 * - Past order co-occurrence: +15 pts per shared order
 */
export function getRecommendedProducts(
  currentProduct: Product,
  allProducts: Product[],
  limit: number = 8,
  orders: Order[] = []
): Product[] {
  if (!currentProduct || !allProducts || allProducts.length <= 1) {
    return [];
  }

  // Build co-occurrence frequency map from past orders
  const coOccurrenceCounts: Record<string, number> = {};
  if (orders && orders.length > 0) {
    for (const order of orders) {
      if (!order.items) continue;
      const orderProdIds = order.items.map((it) => it.product?.id).filter(Boolean);
      if (orderProdIds.includes(currentProduct.id)) {
        for (const otherId of orderProdIds) {
          if (otherId && otherId !== currentProduct.id) {
            coOccurrenceCounts[otherId] = (coOccurrenceCounts[otherId] || 0) + 1;
          }
        }
      }
    }
  }

  const scoredList: RecommendationScore[] = [];

  for (const candidate of allProducts) {
    if (candidate.id === currentProduct.id) continue;
    if (!isProductActiveForCustomer(candidate)) continue;
    if (candidate.status === 'out_of_stock' || (candidate.stock !== undefined && candidate.stock <= 0)) {
      continue;
    }

    let score = 0;
    const matchReasons: string[] = [];

    // 1. Category match (40%)
    if (candidate.categoryId && currentProduct.categoryId && candidate.categoryId === currentProduct.categoryId) {
      score += 40;
      matchReasons.push('Same Category');
    }

    // 2. Subcategory match (30%)
    if (
      (candidate.subcategoryId && currentProduct.subcategoryId && candidate.subcategoryId === currentProduct.subcategoryId) ||
      (candidate.subcategory && currentProduct.subcategory && candidate.subcategory.toLowerCase() === currentProduct.subcategory.toLowerCase())
    ) {
      score += 30;
      matchReasons.push('Same Subcategory');
    }

    // 3. Brand match (20%)
    if (candidate.brand && currentProduct.brand && candidate.brand.toLowerCase() === currentProduct.brand.toLowerCase()) {
      score += 20;
      matchReasons.push('Same Brand');
    }

    // 4. Price proximity (+/- 35%) (10%)
    if (currentProduct.sellingPrice > 0 && candidate.sellingPrice > 0) {
      const priceRatio = Math.abs(candidate.sellingPrice - currentProduct.sellingPrice) / currentProduct.sellingPrice;
      if (priceRatio <= 0.35) {
        const proximityPoints = Math.round(10 * (1 - priceRatio / 0.35));
        score += proximityPoints;
        matchReasons.push('Similar Price Range');
      }
    }

    // 5. Co-occurrence boost from orders
    if (coOccurrenceCounts[candidate.id]) {
      const coOccurScore = Math.min(30, coOccurrenceCounts[candidate.id] * 15);
      score += coOccurScore;
      matchReasons.push('Frequently Bought Together');
    }

    // Popularity / Rating micro-boost
    if (candidate.rating >= 4.5) {
      score += 5;
    }

    if (score > 0) {
      scoredList.push({ product: candidate, score, matchReasons });
    }
  }

  // Sort descending by score
  scoredList.sort((a, b) => b.score - a.score);

  return scoredList.slice(0, limit).map((item) => item.product);
}

/**
 * Returns complementary "Frequently Bought Together" bundle items
 * (e.g. electrical accessories, switches for wiring, fan regulators for fans)
 */
export function getFrequentlyBoughtTogether(
  currentProduct: Product,
  allProducts: Product[],
  limit: number = 3,
  orders: Order[] = []
): Product[] {
  if (!currentProduct || !allProducts) return [];

  // Co-occurrence first
  const coOccurrenceCounts: Record<string, number> = {};
  if (orders && orders.length > 0) {
    for (const order of orders) {
      if (!order.items) continue;
      const orderProdIds = order.items.map((it) => it.product?.id).filter(Boolean);
      if (orderProdIds.includes(currentProduct.id)) {
        for (const otherId of orderProdIds) {
          if (otherId && otherId !== currentProduct.id) {
            coOccurrenceCounts[otherId] = (coOccurrenceCounts[otherId] || 0) + 1;
          }
        }
      }
    }
  }

  const candidates = allProducts.filter(
    (p) =>
      p.id !== currentProduct.id &&
      isProductActiveForCustomer(p) &&
      (p.stock === undefined || p.stock > 0)
  );

  const scored = candidates.map((p) => {
    let score = 0;
    // High weight for historical co-occurrence
    if (coOccurrenceCounts[p.id]) {
      score += coOccurrenceCounts[p.id] * 50;
    }

    // Complementary category heuristics for electrical store
    const currCat = (currentProduct.categoryName || '').toLowerCase();
    const candCat = (p.categoryName || '').toLowerCase();

    if (currCat.includes('fan') && (candCat.includes('switch') || candCat.includes('accessory'))) {
      score += 35;
    } else if (currCat.includes('wire') && (candCat.includes('pipe') || candCat.includes('tape') || candCat.includes('switch'))) {
      score += 35;
    } else if (candCat === currCat && p.subcategory !== currentProduct.subcategory) {
      score += 20;
    }

    // Prefer same brand ecosystem
    if (p.brand && currentProduct.brand && p.brand.toLowerCase() === currentProduct.brand.toLowerCase()) {
      score += 15;
    }

    return { product: p, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored.filter((s) => s.score > 0).slice(0, limit).map((s) => s.product);
}

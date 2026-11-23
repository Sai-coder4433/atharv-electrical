import { CartItem, Product, CourierSelectionPolicy, ShiprocketCourierRate, ShippingQuote } from '../types';

export interface PackageDetails {
  deadWeight: number; // in kg
  length: number; // in cm
  breadth: number; // in cm
  height: number; // in cm
  volumetricWeight: number; // in kg ((L*B*H)/5000)
  billableWeight: number; // in kg max(deadWeight, volumetricWeight), minimum 0.5kg
  totalItemsCount: number;
}

/**
 * Calculates aggregated package dimensions and billable weight for cart items
 * using standard Indian e-commerce packing rules.
 */
export function calculatePackageDetails(
  items: Array<{ product?: Partial<Product>; quantity?: number }> | CartItem[]
): PackageDetails {
  if (!items || items.length === 0) {
    return {
      deadWeight: 0.5,
      length: 15,
      breadth: 15,
      height: 10,
      volumetricWeight: (15 * 15 * 10) / 5000,
      billableWeight: 0.5,
      totalItemsCount: 0,
    };
  }

  let totalDeadWeight = 0;
  let maxLength = 10;
  let maxBreadth = 10;
  let totalRawHeight = 0;
  let totalItemsCount = 0;

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity || 1));
    totalItemsCount += qty;

    const prod = item.product || {};
    // Weight per unit in kg (default 0.5 kg if not specified)
    const unitWeight = Number(prod.weight) > 0 ? Number(prod.weight) : 0.5;
    // Packaging tare weight per unit (default 0.05 kg)
    const packagingWeight = Number(prod.packagingWeight) >= 0 ? Number(prod.packagingWeight) : 0.05;

    totalDeadWeight += (unitWeight + packagingWeight) * qty;

    const l = Number(prod.length) > 0 ? Number(prod.length) : 15;
    const b = Number(prod.breadth) > 0 ? Number(prod.breadth) : 15;
    const h = Number(prod.height) > 0 ? Number(prod.height) : 10;

    if (l > maxLength) maxLength = l;
    if (b > maxBreadth) maxBreadth = b;
    totalRawHeight += h * qty;
  }

  // Efficient stacking calculation: packages don't stack purely vertically, nested/stacked factor ~0.75
  const finalHeight = Math.max(10, Math.ceil(totalRawHeight * 0.75));
  const finalLength = Math.max(15, Math.ceil(maxLength));
  const finalBreadth = Math.max(15, Math.ceil(maxBreadth));

  // Volumetric weight = (L * B * H) / 5000 (Shiprocket standard)
  const volumetricWeight = Number(((finalLength * finalBreadth * finalHeight) / 5000).toFixed(2));
  const roundedDeadWeight = Number(totalDeadWeight.toFixed(2));
  // Shiprocket minimum billable weight is 0.5 kg
  const billableWeight = Number(Math.max(0.5, roundedDeadWeight, volumetricWeight).toFixed(2));

  return {
    deadWeight: roundedDeadWeight,
    length: finalLength,
    breadth: finalBreadth,
    height: finalHeight,
    volumetricWeight,
    billableWeight,
    totalItemsCount,
  };
}

/**
 * Parses ETD string like "1-2 Days", "Next Day Delivery", "3-5 Days" into numeric days
 */
export function parseEtdDays(etdStr?: string): number {
  if (!etdStr) return 4;
  const s = etdStr.toLowerCase();
  if (s.includes('next day') || s.includes('1 day')) return 1;
  const match = s.match(/(\d+)\s*-\s*(\d+)/);
  if (match) {
    return (Number(match[1]) + Number(match[2])) / 2;
  }
  const singleMatch = s.match(/(\d+)/);
  if (singleMatch) {
    return Number(singleMatch[1]);
  }
  return 4;
}

/**
 * Selects the optimal courier based on configured policy:
 * - 'lowest_cost': Minimum rate
 * - 'best_etd': Earliest estimated delivery
 * - 'balanced': 40% cost + 40% speed + 20% rating (default)
 * - 'manual': Specified courier ID or first available
 */
export function selectCourier(
  availableCouriers: ShiprocketCourierRate[],
  policy: CourierSelectionPolicy = 'balanced',
  freeShippingThreshold: number = 999,
  subtotal: number = 0,
  pickupPincode: string = '410501',
  deliveryPincode: string = '',
  manualCourierId?: number,
  packageDetails?: PackageDetails
): ShippingQuote | null {
  if (!availableCouriers || availableCouriers.length === 0) {
    return null;
  }

  const pkg = packageDetails || {
    deadWeight: 0.5,
    length: 15,
    breadth: 15,
    height: 10,
    volumetricWeight: 0.45,
    billableWeight: 0.5,
    totalItemsCount: 1,
  };

  const isFree = subtotal >= freeShippingThreshold;

  let selected: ShiprocketCourierRate | undefined;

  if (policy === 'manual' && manualCourierId) {
    selected = availableCouriers.find((c) => c.courier_company_id === manualCourierId);
  }

  if (!selected) {
    if (policy === 'lowest_cost') {
      selected = [...availableCouriers].sort((a, b) => a.rate - b.rate)[0];
    } else if (policy === 'best_etd') {
      selected = [...availableCouriers].sort((a, b) => {
        const etdA = parseEtdDays(a.etd);
        const etdB = parseEtdDays(b.etd);
        if (etdA !== etdB) return etdA - etdB;
        return a.rate - b.rate;
      })[0];
    } else {
      // Balanced policy (default): Normalize rate, ETD, and rating
      const minRate = Math.min(...availableCouriers.map((c) => c.rate));
      const maxRate = Math.max(...availableCouriers.map((c) => c.rate)) || minRate + 1;
      const minEtd = Math.min(...availableCouriers.map((c) => parseEtdDays(c.etd)));
      const maxEtd = Math.max(...availableCouriers.map((c) => parseEtdDays(c.etd))) || minEtd + 1;

      // Lower score is better
      const scored = availableCouriers.map((c) => {
        const rateNorm = (c.rate - minRate) / (maxRate - minRate || 1);
        const etdNorm = (parseEtdDays(c.etd) - minEtd) / (maxEtd - minEtd || 1);
        const ratingNorm = (5 - (c.rating || 4.5)) / 5;

        // Weightings: 40% cost, 40% ETD, 20% rating
        const compositeScore = 0.4 * rateNorm + 0.4 * etdNorm + 0.2 * ratingNorm;
        return { courier: c, score: compositeScore };
      });

      scored.sort((a, b) => a.score - b.score);
      selected = scored[0].courier;
    }
  }

  if (!selected) {
    selected = availableCouriers[0];
  }

  const customerCharge = isFree ? 0 : Math.round(selected.rate);

  return {
    courierCompanyId: selected.courier_company_id,
    courierName: selected.courier_name,
    rate: Math.round(selected.rate),
    customerCharge,
    etd: selected.etd,
    estimatedDeliveryDays: parseEtdDays(selected.etd),
    rating: selected.rating,
    selectionPolicy: policy,
    isFreeShipping: isFree,
    packageWeight: pkg.billableWeight,
    packageDimensions: {
      length: pkg.length,
      breadth: pkg.breadth,
      height: pkg.height,
    },
    pickupPincode,
    deliveryPincode,
    quotedAt: new Date().toISOString(),
  };
}

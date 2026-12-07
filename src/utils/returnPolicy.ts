import { Order, ReturnPolicySettings } from '../types';

export const RETURN_REASONS = [
  'Received damaged product',
  'Defective / Not working',
  'Wrong product received',
  'Wrong colour / Variant received',
  'Missing accessories / Parts',
  'Product different from description',
  'No longer required',
  'Other',
] as const;

export const STATUTORY_REMEDY_REASONS: string[] = [
  'Received damaged product',
  'Defective / Not working',
  'Wrong product received',
  'Wrong colour / Variant received',
  'Missing accessories / Parts',
  'Product different from description',
];

export const DEFAULT_RETURN_POLICY: ReturnPolicySettings = {
  enabled: true,
  returnWindowDays: 7,
  requireReason: true,
  requirePhotoForReasons: [
    'Received damaged product',
    'Defective / Not working',
    'Wrong product received',
    'Wrong colour / Variant received',
    'Missing accessories / Parts',
  ],
  refundType: 'full',
  deductReturnShipping: false,
  returnShippingDeductionAmount: 0,
  restockingFeeType: 'none',
  restockingFeeValue: 0,
  eligibilityConditions:
    'Product must be unused and returned with original brand packaging, accessories, manuals, and GST invoice (except where a manufacturing defect is only detectable upon inspection/testing).',
  excludedCategories: [],
  excludedProductIds: [],
  policyDescription:
    'Customers can request a return within the configured calendar-day window from delivery, subject to product inspection and eligibility conditions. Statutory consumer remedies for damaged, defective, incorrect, or misrepresented goods are always preserved.',
};

export function getNormalizedReturnPolicy(
  policy?: Partial<ReturnPolicySettings> | null
): ReturnPolicySettings {
  if (!policy) return DEFAULT_RETURN_POLICY;
  const days = Number(policy.returnWindowDays);
  return {
    enabled: policy.enabled !== false,
    returnWindowDays: !isNaN(days) && days >= 1 ? Math.round(days) : 7,
    requireReason: policy.requireReason !== false,
    requirePhotoForReasons: Array.isArray(policy.requirePhotoForReasons)
      ? policy.requirePhotoForReasons
      : DEFAULT_RETURN_POLICY.requirePhotoForReasons,
    refundType: policy.refundType === 'partial' ? 'partial' : 'full',
    deductReturnShipping: Boolean(policy.deductReturnShipping),
    returnShippingDeductionAmount: Math.max(0, Number(policy.returnShippingDeductionAmount) || 0),
    restockingFeeType:
      policy.restockingFeeType === 'percentage' || policy.restockingFeeType === 'flat'
        ? policy.restockingFeeType
        : 'none',
    restockingFeeValue: Math.max(0, Number(policy.restockingFeeValue) || 0),
    eligibilityConditions: policy.eligibilityConditions || DEFAULT_RETURN_POLICY.eligibilityConditions,
    excludedCategories: Array.isArray(policy.excludedCategories) ? policy.excludedCategories : [],
    excludedProductIds: Array.isArray(policy.excludedProductIds) ? policy.excludedProductIds : [],
    policyDescription: policy.policyDescription || DEFAULT_RETURN_POLICY.policyDescription,
  };
}

export function getOrderReturnEligibility(
  order: Order,
  policyInput?: Partial<ReturnPolicySettings> | null
): {
  eligible: boolean;
  statutoryOnly?: boolean;
  daysSinceDelivery?: number;
  daysRemaining?: number;
  deadlineDate?: string;
  reason?: string;
} {
  if (!order) return { eligible: false, reason: 'Invalid order' };

  const policy = getNormalizedReturnPolicy(policyInput);
  const isDelivered =
    ['Delivered', 'Completed'].includes(order.status) || order.shippingStatus === 'Delivered';

  if (!isDelivered) {
    return { eligible: false, reason: 'Returns are available only after delivery.' };
  }

  if (order.returnStatus && !['None', 'Return Rejected'].includes(order.returnStatus)) {
    return { eligible: false, reason: `Current return status: ${order.returnStatus}` };
  }

  const deliveryIso = order.deliveredAt || order.updatedAt || order.createdAt;
  const deliveredMs = new Date(deliveryIso).getTime();
  const daysSince = isNaN(deliveredMs) ? 0 : (Date.now() - deliveredMs) / (1000 * 60 * 60 * 24);
  const windowDays = policy.returnWindowDays;
  const deadlineMs = !isNaN(deliveredMs) ? deliveredMs + windowDays * 24 * 60 * 60 * 1000 : Date.now();
  const deadlineDate = new Date(deadlineMs).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (daysSince > windowDays) {
    return {
      eligible: false,
      daysSinceDelivery: Math.floor(daysSince),
      daysRemaining: 0,
      deadlineDate,
      reason: `The ${windowDays}-calendar-day return window from delivery (${Math.floor(daysSince)} days ago, ended ${deadlineDate}) has passed.`,
    };
  }

  // Check if all items are in excluded categories or product IDs
  const orderItems = order.items || [];
  const hasOnlyExcludedItems =
    orderItems.length > 0 &&
    orderItems.every((item) => {
      const pid = item.product?.id || item.product?.productId || '';
      const catId = (item.product?.categoryId || '').toLowerCase();
      const catName = (item.product?.categoryName || '').toLowerCase();
      const catExcluded = policy.excludedCategories.some(
        (ec) => ec.toLowerCase() === catId || ec.toLowerCase() === catName
      );
      const prodExcluded = pid && policy.excludedProductIds.includes(pid);
      return catExcluded || prodExcluded;
    });

  // Statutory consumer rights: even if optional returns are disabled or item is excluded for change-of-mind,
  // defective / damaged / wrong / misrepresented items remain eligible for return reporting.
  if (!policy.enabled || hasOnlyExcludedItems) {
    return {
      eligible: true,
      statutoryOnly: true,
      daysSinceDelivery: Math.floor(daysSince),
      daysRemaining: Math.max(0, Math.ceil(windowDays - daysSince)),
      deadlineDate,
      reason: !policy.enabled
        ? 'Voluntary returns are disabled by store policy; statutory return requests for damaged, defective, incorrect, or misrepresented goods remain supported.'
        : 'This product/category is excluded from optional change-of-mind returns; statutory return requests for damaged, defective, or incorrect items remain supported.',
    };
  }

  return {
    eligible: true,
    statutoryOnly: false,
    daysSinceDelivery: Math.floor(daysSince),
    daysRemaining: Math.max(0, Math.ceil(windowDays - daysSince)),
    deadlineDate,
  };
}

export function calculateConfiguredRefundAmount(
  orderTotalAmount: number,
  reason: string,
  policyInput?: Partial<ReturnPolicySettings> | null
): {
  refundType: 'full' | 'partial';
  baseAmount: number;
  shippingDeduction: number;
  restockingDeduction: number;
  totalDeduction: number;
  finalRefundAmount: number;
  deductionNote: string;
} {
  const baseAmount = Math.max(0, Number(orderTotalAmount) || 0);
  const policy = getNormalizedReturnPolicy(policyInput);
  const isStatutoryFault = STATUTORY_REMEDY_REASONS.includes(reason);

  // Consumer protection safeguard: damaged/defective/wrong/misrepresented goods do not incur discretionary fees
  if (policy.refundType === 'full' || isStatutoryFault) {
    return {
      refundType: 'full',
      baseAmount,
      shippingDeduction: 0,
      restockingDeduction: 0,
      totalDeduction: 0,
      finalRefundAmount: baseAmount,
      deductionNote: isStatutoryFault && policy.refundType === 'partial'
        ? 'Full refund applies (damaged/defective/incorrect goods exempt from return deductions).'
        : 'Full refund (100% of paid amount).',
    };
  }

  const shippingDeduction = policy.deductReturnShipping ? policy.returnShippingDeductionAmount : 0;
  let restockingDeduction = 0;
  if (policy.restockingFeeType === 'percentage' && policy.restockingFeeValue > 0) {
    restockingDeduction = Math.round((baseAmount * Math.min(100, policy.restockingFeeValue)) / 100);
  } else if (policy.restockingFeeType === 'flat' && policy.restockingFeeValue > 0) {
    restockingDeduction = Math.round(policy.restockingFeeValue);
  }

  const totalDeduction = Math.min(baseAmount, Math.max(0, shippingDeduction + restockingDeduction));
  const finalRefundAmount = Math.max(0, Math.round(baseAmount - totalDeduction));

  const parts: string[] = [];
  if (shippingDeduction > 0) parts.push(`Return shipping ₹${shippingDeduction}`);
  if (restockingDeduction > 0) parts.push(`Restocking fee ₹${restockingDeduction}`);

  return {
    refundType: totalDeduction > 0 ? 'partial' : 'full',
    baseAmount,
    shippingDeduction,
    restockingDeduction,
    totalDeduction,
    finalRefundAmount,
    deductionNote: parts.length > 0 ? `Deductions applied: ${parts.join(' + ')}` : 'Full refund.',
  };
}

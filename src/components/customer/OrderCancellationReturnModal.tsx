import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Ban,
  Upload,
  Loader2,
  ShieldCheck,
  Clock,
  Info,
  Trash2,
} from 'lucide-react';
import { Order, ReturnPolicySettings } from '../../types';
import { useApp } from '../../context/AppContext';
import { uploadReturnEvidenceImage } from '../../firebase/services';
import {
  RETURN_REASONS,
  STATUTORY_REMEDY_REASONS,
  getNormalizedReturnPolicy,
  getOrderReturnEligibility,
  calculateConfiguredRefundAmount,
} from '../../utils/returnPolicy';

export { RETURN_REASONS };

export const CANCELLATION_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Delivery is taking too long',
  'Product no longer required',
  'Ordered the wrong product or variant',
  'Want to change product/colour/quantity',
  'Payment-related issue',
  'Other reason',
] as const;

export const isOrderCancellationEligible = (order: Order): { eligible: boolean; reason?: string } => {
  if (!order) return { eligible: false, reason: 'Invalid order' };
  if (order.status === 'Cancelled') {
    return { eligible: false, reason: 'Order is already cancelled.' };
  }
  if (
    order.cancellationStatus &&
    ['Cancellation Requested', 'Cancellation Approved', 'Cancelled', 'Refund Pending', 'Refund Processing', 'Refund Completed'].includes(
      order.cancellationStatus
    )
  ) {
    return { eligible: false, reason: `Status: ${order.cancellationStatus}` };
  }

  const shippedOrderStatuses = ['Shipped', 'Out for Delivery', 'Delivered', 'Completed'];
  const shippedShipmentStatuses = ['Picked Up', 'In Transit', 'Out for Delivery', 'Delivered'];
  if (
    shippedOrderStatuses.includes(order.status) ||
    (order.shippingStatus && shippedShipmentStatuses.includes(order.shippingStatus))
  ) {
    return {
      eligible: false,
      reason: 'Order has already been shipped/delivered. Please use the 7-Day Return Policy after delivery.',
    };
  }

  return { eligible: true };
};

export const isOrderReturnEligible = (
  order: Order,
  policyInput?: Partial<ReturnPolicySettings> | null
) => {
  return getOrderReturnEligibility(order, policyInput);
};

interface CancelOrderModalProps {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const CancelOrderModal: React.FC<CancelOrderModalProps> = ({
  order,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { requestCancellation, showToast } = useApp();
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [comments, setComments] = useState<string>('');
  const [step, setStep] = useState<'reason' | 'confirm' | 'success'>('reason');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resultMessage, setResultMessage] = useState('');

  if (!isOpen) return null;

  const isPaid = order.paymentStatus === 'Paid';

  const handleProceedConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReason) {
      showToast('Please select a cancellation reason.', 'error');
      return;
    }
    setStep('confirm');
  };

  const handleFinalSubmit = async () => {
    setIsSubmitting(true);
    try {
      const res = await requestCancellation(order.id, selectedReason, comments.trim());
      setResultMessage(res.message);
      setStep('success');
      if (onSuccess) onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Could not cancel order', 'error');
      setStep('reason');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-7 shadow-2xl border border-[#EAEAEA] max-h-[92vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-[#171717]">
                Cancel Order
              </h3>
              <p className="text-[11px] font-mono text-gray-500">Order #{order.orderNumber}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500"
            aria-label="Close cancel modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 'reason' && (
          <form onSubmit={handleProceedConfirm} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs flex items-center justify-between">
              <div>
                <p className="font-bold text-gray-900">Order Amount: ₹{order.totalAmount.toLocaleString('en-IN')}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Payment: {order.paymentStatus} ({order.paymentMethod}) · Status: {order.status}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  isPaid ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                }`}
              >
                {isPaid ? 'Refund Review Required' : 'No Refund Needed'}
              </span>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#171717] block">
                Select a reason for cancellation *
              </label>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {CANCELLATION_REASONS.map((reason) => {
                  const checked = selectedReason === reason;
                  return (
                    <label
                      key={reason}
                      className={`flex items-center gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                        checked
                          ? 'border-[#FF6A00] bg-[#FFF8F2] font-bold text-[#171717]'
                          : 'border-gray-200 bg-white hover:border-gray-300 text-gray-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="cancellationReason"
                        value={reason}
                        checked={checked}
                        onChange={() => setSelectedReason(reason)}
                        className="accent-[#FF6A00]"
                      />
                      <span>{reason}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {selectedReason === 'Other reason' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171717] block">
                  Additional Details (Optional)
                </label>
                <textarea
                  rows={3}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Tell us more about why you'd like to cancel this order..."
                  className="w-full text-xs p-3 rounded-xl border border-gray-300 focus:outline-none focus:border-[#FF6A00]"
                />
              </div>
            )}

            {selectedReason && selectedReason !== 'Other reason' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-600 block">
                  Optional Comments for our team
                </label>
                <input
                  type="text"
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Any helpful details (optional)..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:border-[#FF6A00]"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Keep Order
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-700 shadow-xs transition-colors"
              >
                Continue to Confirm
              </button>
            </div>
          </form>
        )}

        {step === 'confirm' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-900">Please confirm your order cancellation</p>
                <p className="text-amber-800 leading-relaxed">
                  {isPaid
                    ? 'Because your payment was completed online, submitting this request sends it to our team for verification before initiating a full Cashfree refund to your original payment method (credited within 7 working days after initiation).'
                    : 'Your unpaid order will be cancelled immediately without initiating any payment refund.'}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-1">
              <p>
                <span className="text-gray-500">Selected Reason:</span>{' '}
                <strong className="text-gray-900">{selectedReason}</strong>
              </p>
              {comments && (
                <p>
                  <span className="text-gray-500">Comments:</span>{' '}
                  <span className="text-gray-800">{comments}</span>
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setStep('reason')}
                className="px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleFinalSubmit}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-700 shadow-xs flex items-center gap-2 disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <span>Confirm Cancellation</span>
                )}
              </button>
            </div>
          </div>
        )}

        {step === 'success' && (
          <div className="text-center space-y-4 py-4">
            <div className="w-14 h-14 rounded-full bg-green-50 text-[#168A45] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h4 className="font-heading font-bold text-lg text-[#171717]">
              {isPaid ? 'Cancellation Request Submitted' : 'Order Cancelled'}
            </h4>
            <p className="text-xs text-gray-600 leading-relaxed max-w-sm mx-auto">
              {resultMessage}
            </p>
            {isPaid && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-800 text-left">
                Approved refunds are initiated to the original payment method and expected to be credited within <strong>7 working days</strong> after initiation.
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-atharvay-gradient shadow-xs"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface ReturnRequestModalProps {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ReturnRequestModal: React.FC<ReturnRequestModalProps> = ({
  order,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { authUser, requestReturn, storeSettings, showToast } = useApp();
  const policy = getNormalizedReturnPolicy(storeSettings?.returnPolicy);
  const eligibility = getOrderReturnEligibility(order, policy);

  const [reason, setReason] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [images, setImages] = useState<string[]>([]);
  const [selectedItemIndices, setSelectedItemIndices] = useState<number[]>(() =>
    (order.items || []).map((_, idx) => idx)
  );
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const isPhotoMandatory = Boolean(reason && policy.requirePhotoForReasons.includes(reason));
  const selectedReturnItems = (order.items || [])
    .filter((_, idx) => selectedItemIndices.includes(idx))
    .map((it) => ({
      itemId: it.id,
      productId: it.product?.id || it.id,
      productName: it.product?.name || 'Item',
      variantLabel: it.selectedColor || Object.values(it.selectedVariants || {}).join(', ') || undefined,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    }));

  const selectedItemsTotal = selectedReturnItems.reduce(
    (sum, it) => sum + it.unitPrice * it.quantity,
    0
  );
  const estRefundBase =
    selectedItemIndices.length === (order.items || []).length
      ? order.totalAmount
      : Math.min(order.totalAmount, selectedItemsTotal);
  const refundEstimate = reason
    ? calculateConfiguredRefundAmount(estRefundBase, reason, policy)
    : null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !authUser?.uid) return;
    setIsUploading(true);
    try {
      const url = await uploadReturnEvidenceImage(file, authUser.uid);
      setImages((prev) => [...prev, url]);
      showToast('Supporting photo attached!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not upload photo', 'error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (policy.requireReason && !reason) {
      showToast('Please select a return reason.', 'error');
      return;
    }
    if (eligibility.statutoryOnly && reason && !STATUTORY_REMEDY_REASONS.includes(reason)) {
      showToast('For this policy setting or product category, only damaged, defective, or wrong item claims are eligible for return.', 'error');
      return;
    }
    if ((order.items || []).length > 0 && selectedItemIndices.length === 0) {
      showToast('Please select at least one order item to return.', 'error');
      return;
    }
    if (isPhotoMandatory && images.length === 0) {
      showToast(`Photo evidence is required for "${reason}". Please upload at least 1 photo.`, 'error');
      return;
    }
    if (reason === 'Other' && !description.trim()) {
      showToast('Please describe the issue under Additional Comments.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await requestReturn(
        order.id,
        reason || 'Return Requested',
        description.trim(),
        images,
        selectedReturnItems
      );
      setSubmitted(true);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Return request submission failed', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-7 shadow-2xl border border-[#EAEAEA] max-h-[92vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#FF6A00] flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-[#171717]">
                Request Product Return
              </h3>
              <p className="text-[11px] font-mono text-gray-500">Order #{order.orderNumber}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="text-center space-y-4 py-4">
            <div className="w-14 h-14 rounded-full bg-green-50 text-[#168A45] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h4 className="font-heading font-bold text-lg text-[#171717]">Return Request Submitted</h4>
            <p className="text-xs text-gray-600 leading-relaxed max-w-sm mx-auto">
              Your return request has been logged for inspection &amp; Admin review. Refunds are processed only after Admin approval and item verification, and typically credit within 7 working days after initiation.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-atharvay-gradient shadow-xs"
            >
              Close
            </button>
          </div>
        ) : !eligibility.eligible ? (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
            <p className="font-bold">Return Not Eligible Online</p>
            <p>{eligibility.reason}</p>
            <p className="text-[11px] text-red-700">
              For manufacturing defects covered by brand warranty or statutory remedies, please contact +91 77200 36820 or email atharvelectricals@gmail.com.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-emerald-800">
              <span className="font-semibold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                {policy.returnWindowDays}-Day Return Window ({eligibility.daysRemaining} day{eligibility.daysRemaining === 1 ? '' : 's'} remaining)
              </span>
              {eligibility.deadlineDate && (
                <span className="text-[10px] font-mono">
                  Eligible till {eligibility.deadlineDate}
                </span>
              )}
            </div>

            {eligibility.statutoryOnly && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <strong>Policy Notice:</strong> {eligibility.reason}
              </div>
            )}

            {/* Item selection inside Order */}
            {(order.items || []).length > 0 && (
              <div className="space-y-1.5">
                <label className="font-bold text-[#171717] block">Select Order Item(s) to Return *</label>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {(order.items || []).map((it, idx) => {
                    const checked = selectedItemIndices.includes(idx);
                    return (
                      <label
                        key={`${it.id}-${idx}`}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer ${
                          checked ? 'border-[#FF6A00] bg-[#FFF8F2]' : 'border-gray-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedItemIndices((prev) =>
                                prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                              )
                            }
                            className="accent-[#FF6A00]"
                          />
                          <span className="font-semibold text-gray-900 truncate">
                            {it.product?.name} (x{it.quantity})
                          </span>
                        </div>
                        <span className="font-bold text-gray-700 shrink-0">
                          ₹{(it.unitPrice * it.quantity).toLocaleString('en-IN')}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-bold text-[#171717] block">
                Return Reason {policy.requireReason ? '*' : '(Optional)'}
              </label>
              <select
                required={policy.requireReason}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white focus:outline-none focus:border-[#FF6A00]"
              >
                <option value="">-- Select a return reason --</option>
                {RETURN_REASONS.filter(
                  (r) => !eligibility.statutoryOnly || STATUTORY_REMEDY_REASONS.includes(r)
                ).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#171717] block">
                {reason === 'Other' ? 'Additional Comments *' : 'Issue Description (Optional)'}
              </label>
              <textarea
                rows={3}
                required={reason === 'Other'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide details about the issue, defect, wrong colour/variant, or missing item..."
                className="w-full p-3 rounded-xl border border-gray-300 focus:outline-none focus:border-[#FF6A00]"
              />
            </div>

            <div className="space-y-2">
              <label className="font-bold text-[#171717] block">
                Supporting Product Photos{' '}
                {isPhotoMandatory ? (
                  <span className="text-red-600">* (Required for this reason)</span>
                ) : (
                  <span className="text-gray-500 font-normal">(Optional)</span>
                )}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {images.map((img, i) => (
                  <div key={i} className="relative w-16 h-16 rounded-xl border border-gray-200 overflow-hidden bg-gray-50">
                    <img src={img} alt="Return evidence" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-0.5 right-0.5 p-0.5 bg-red-600 text-white rounded-full"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {images.length < 5 && (
                  <label className="w-16 h-16 rounded-xl border-2 border-dashed border-gray-300 hover:border-[#FF6A00] flex flex-col items-center justify-center cursor-pointer text-gray-500 hover:text-[#FF6A00] transition-colors">
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span className="text-[10px] font-bold mt-0.5">Add</span>
                      </>
                    )}
                    <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                  </label>
                )}
              </div>
            </div>

            {/* Policy & Refund Estimate Disclosure */}
            {refundEstimate && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 space-y-1">
                <p className="font-bold">
                  Estimated Refund Upon Approval: ₹{refundEstimate.finalRefundAmount.toLocaleString('en-IN')} ({refundEstimate.refundType === 'partial' ? 'Partial Refund' : 'Full Refund'})
                </p>
                <p>{refundEstimate.deductionNote}</p>
              </div>
            )}

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{policy.eligibilityConditions}</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-gray-300 font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isUploading}
                className="px-5 py-2.5 rounded-xl text-white font-bold bg-atharvay-gradient shadow-xs flex items-center gap-2 disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <span>Submit Return Request</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Ban,
  RotateCcw,
  CheckCircle2,
  X,
  Clock,
  RefreshCw,
  Search,
  Eye,
  PhoneCall,
  CreditCard,
  Truck,
  AlertTriangle,
  FileText,
  ShieldCheck,
  MessageSquarePlus,
  Loader2,
  Check,
  Package,
  Sliders,
  Save,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, ReturnPolicySettings } from '../../types';
import { isHexColorString } from '../../utils/pricing';
import {
  RETURN_REASONS,
  calculateConfiguredRefundAmount,
  getNormalizedReturnPolicy,
} from '../../utils/returnPolicy';

interface UnifiedRequestRow {
  requestId: string;
  requestType: 'cancellation' | 'return' | 'refund';
  order: Order;
  reason: string;
  comments: string;
  images: string[];
  requestedAt: string;
  currentStatus: string;
}

export const AdminCancellations: React.FC = () => {
  const {
    orders,
    categories,
    products,
    storeSettings,
    updateStoreSettings,
    cancellationReturnRequests,
    reviewCancellationReturn,
    processOrderRefund,
    verifyRefundStatus,
    showToast,
  } = useApp();

  const [sectionTab, setSectionTab] = useState<'requests' | 'policy'>('requests');
  const [filterTab, setFilterTab] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRow, setSelectedRow] = useState<UnifiedRequestRow | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [rejectionInput, setRejectionInput] = useState('');
  const [inspectionNoteInput, setInspectionNoteInput] = useState('');
  const [inspectionCondition, setInspectionCondition] = useState<'Pending' | 'Passed' | 'Failed'>('Passed');
  const [customRefundInput, setCustomRefundInput] = useState<string>('');
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [policyForm, setPolicyForm] = useState<ReturnPolicySettings>(() =>
    getNormalizedReturnPolicy(storeSettings?.returnPolicy)
  );
  const [productExclusionSearch, setProductExclusionSearch] = useState('');
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);

  React.useEffect(() => {
    setPolicyForm(getNormalizedReturnPolicy(storeSettings?.returnPolicy));
  }, [storeSettings?.returnPolicy]);

  // Merge orders with cancellation/return requests into unified rows
  const allRows: UnifiedRequestRow[] = useMemo(() => {
    const map = new Map<string, UnifiedRequestRow>();

    orders.forEach((ord) => {
      const hasCanc =
        ord.cancellationRequest ||
        (ord.cancellationStatus && ord.cancellationStatus !== 'None') ||
        ord.status === 'Cancelled';
      const hasRet =
        ord.returnRequest || (ord.returnStatus && ord.returnStatus !== 'None');
      const hasRef = Boolean(ord.refundDetails || ord.refundStatus);

      if (hasCanc) {
        const key = `canc_${ord.id}`;
        map.set(key, {
          requestId: ord.cancellationRequest?.id || key,
          requestType: 'cancellation',
          order: ord,
          reason: ord.cancellationRequest?.reason || ord.refundReason || 'Order Cancelled',
          comments: ord.cancellationRequest?.customerComments || '',
          images: [],
          requestedAt: ord.cancellationRequest?.requestedAt || ord.cancelledAt || ord.createdAt,
          currentStatus:
            ord.cancellationStatus && ord.cancellationStatus !== 'None'
              ? ord.cancellationStatus
              : ord.refundStatus || 'Cancelled',
        });
      }

      if (hasRet) {
        const key = `ret_${ord.id}`;
        map.set(key, {
          requestId: ord.returnRequest?.id || key,
          requestType: 'return',
          order: ord,
          reason: ord.returnRequest?.reason || 'Return Requested',
          comments: ord.returnRequest?.description || '',
          images: ord.returnRequest?.images || [],
          requestedAt: ord.returnRequest?.requestedAt || ord.updatedAt || ord.createdAt,
          currentStatus: ord.returnStatus || 'Return Requested',
        });
      }

      if (!hasCanc && !hasRet && hasRef) {
        const key = `ref_${ord.id}`;
        map.set(key, {
          requestId: key,
          requestType: 'refund',
          order: ord,
          reason: ord.refundReason || ord.refundDetails?.reason || 'Refund Record',
          comments: '',
          images: [],
          requestedAt: ord.refundDetails?.initiatedAt || ord.updatedAt || ord.createdAt,
          currentStatus: ord.refundStatus || ord.refundDetails?.status || 'Refund Pending',
        });
      }
    });

    // Also include any standalone cancellationReturnRequests if order isn't already synced locally
    cancellationReturnRequests.forEach((reqDoc) => {
      const prefix = reqDoc.requestType === 'return' ? 'ret_' : 'canc_';
      const key = `${prefix}${reqDoc.orderId}`;
      if (!map.has(key)) {
        const ord = orders.find((o) => o.id === reqDoc.orderId);
        if (ord) {
          map.set(key, {
            requestId: reqDoc.id,
            requestType: reqDoc.requestType,
            order: ord,
            reason: reqDoc.reason,
            comments: reqDoc.comments || '',
            images: reqDoc.images || [],
            requestedAt: reqDoc.requestedAt,
            currentStatus: reqDoc.status,
          });
        }
      }
    });

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
    );
  }, [orders, cancellationReturnRequests]);

  // Dashboard Summary Card Counters
  const metrics = useMemo(() => {
    const cancellationRequests = allRows.filter((r) => r.requestType === 'cancellation').length;
    const pendingApproval = allRows.filter((r) =>
      ['Cancellation Requested', 'Return Requested'].includes(r.currentStatus)
    ).length;
    const approvedCancellations = allRows.filter(
      (r) =>
        r.requestType === 'cancellation' &&
        ['Cancellation Approved', 'Cancelled', 'Refund Pending', 'Refund Processing', 'Refund Completed'].includes(
          r.currentStatus
        )
    ).length;
    const refundPending = allRows.filter((r) =>
      ['Refund Pending', 'Refund Approved', 'Pending'].includes(r.currentStatus) ||
      r.order.refundDetails?.status === 'Pending'
    ).length;
    const refundProcessing = allRows.filter((r) =>
      ['Refund Initiated', 'Refund Processing', 'Processing'].includes(r.currentStatus) ||
      r.order.refundDetails?.status === 'Processing'
    ).length;
    const refundCompleted = allRows.filter((r) =>
      r.currentStatus === 'Refund Completed' ||
      r.order.paymentStatus === 'Refunded' ||
      r.order.refundDetails?.status === 'Completed'
    ).length;
    const returnRequests = allRows.filter((r) => r.requestType === 'return').length;

    return {
      cancellationRequests,
      pendingApproval,
      approvedCancellations,
      refundPending,
      refundProcessing,
      refundCompleted,
      returnRequests,
    };
  }, [allRows]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (filterTab === 'CANCELLATIONS' && r.requestType !== 'cancellation') return false;
      if (filterTab === 'RETURNS' && r.requestType !== 'return') return false;
      if (filterTab === 'PENDING' && !['Cancellation Requested', 'Return Requested'].includes(r.currentStatus)) return false;
      if (filterTab === 'APPROVED' && !['Cancellation Approved', 'Return Approved'].includes(r.currentStatus)) return false;
      if (filterTab === 'REJECTED' && !['Cancellation Rejected', 'Return Rejected'].includes(r.currentStatus)) return false;
      if (filterTab === 'IN_TRANSIT' && r.currentStatus !== 'Return In Transit') return false;
      if (filterTab === 'RECEIVED' && !['Return Received', 'Inspection Pending', 'Product Received / Inspection Pending'].includes(r.currentStatus)) return false;
      if (filterTab === 'REFUND_PENDING' && !['Refund Pending', 'Refund Approved', 'Refund Initiated', 'Refund Processing', 'Refund Failed'].includes(r.currentStatus)) return false;
      if (filterTab === 'REFUND_COMPLETED' && !['Refund Completed', 'Cancelled'].includes(r.currentStatus)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchOrder = r.order.orderNumber?.toLowerCase().includes(q) || r.order.id.toLowerCase().includes(q);
        const matchName = r.order.customerName?.toLowerCase().includes(q);
        const matchPhone = r.order.customerPhone?.includes(q);
        const matchReason = r.reason.toLowerCase().includes(q);
        if (!matchOrder && !matchName && !matchPhone && !matchReason) return false;
      }
      return true;
    });
  }, [allRows, filterTab, searchQuery]);

  // Keep selectedRow synchronized with latest order data
  const activeRow = useMemo(() => {
    if (!selectedRow) return null;
    return allRows.find((r) => r.order.id === selectedRow.order.id && r.requestType === selectedRow.requestType) || selectedRow;
  }, [selectedRow, allRows]);

  const policyCalculation = useMemo(() => {
    if (!activeRow) return null;
    return calculateConfiguredRefundAmount(
      activeRow.order.totalAmount,
      activeRow.reason,
      storeSettings?.returnPolicy
    );
  }, [activeRow, storeSettings?.returnPolicy]);

  const handleSaveReturnPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPolicy(true);
    try {
      await updateStoreSettings({
        returnPolicy: getNormalizedReturnPolicy(policyForm),
      });
    } catch (err: any) {
      showToast(err?.message || 'Failed to save Return Policy Settings', 'error');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  const handleAdminAction = async (
    action:
      | 'approve_cancellation'
      | 'reject_cancellation'
      | 'approve_return'
      | 'reject_return'
      | 'mark_in_transit'
      | 'mark_received'
      | 'mark_inspection_pending'
      | 'approve_refund'
      | 'add_note'
  ) => {
    if (!activeRow) return;
    if ((action === 'reject_cancellation' || action === 'reject_return') && !rejectionInput.trim()) {
      showToast('Please enter a rejection reason before rejecting.', 'error');
      return;
    }
    if (action === 'add_note' && !noteInput.trim()) {
      showToast('Please enter an internal note.', 'error');
      return;
    }

    const chosenRefundAmt =
      customRefundInput.trim() !== '' && !isNaN(Number(customRefundInput))
        ? Number(customRefundInput)
        : policyCalculation?.finalRefundAmount ?? activeRow.order.totalAmount;

    if (
      action === 'approve_refund' &&
      (chosenRefundAmt <= 0 || chosenRefundAmt > activeRow.order.totalAmount)
    ) {
      showToast(
        `Refund amount must be between ₹1 and ₹${activeRow.order.totalAmount}.`,
        'error'
      );
      return;
    }

    setIsActionLoading(true);
    try {
      await reviewCancellationReturn({
        orderId: activeRow.order.id,
        requestId: activeRow.requestId,
        action,
        adminNote: noteInput.trim() || undefined,
        rejectionReason: rejectionInput.trim() || undefined,
        inspectionNotes: inspectionNoteInput.trim() || undefined,
        inspectionStatus: inspectionCondition,
        ...(action === 'approve_refund'
          ? {
              refundAmount: chosenRefundAmt,
              deductionAmount: Math.max(0, activeRow.order.totalAmount - chosenRefundAmt),
              deductionReason: policyCalculation?.deductionNote,
            }
          : {}),
      });
      if (action === 'add_note') setNoteInput('');
      if (action === 'reject_cancellation' || action === 'reject_return') setRejectionInput('');
    } catch (err: any) {
      showToast(err.message || 'Action failed', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleTriggerRefund = async () => {
    if (!activeRow) return;
    const payoutAmount =
      Number(activeRow.order.refundDetails?.amount) ||
      Number(activeRow.order.refundAmount) ||
      Number(activeRow.order.returnRequest?.calculatedRefundAmount) ||
      activeRow.order.totalAmount;
    setIsActionLoading(true);
    try {
      const paymentId = activeRow.order.cashfreePaymentId || activeRow.order.id;
      await processOrderRefund(
        activeRow.order.id,
        paymentId,
        payoutAmount,
        noteInput.trim() || activeRow.reason || 'Approved Cancellation/Return Refund'
      );
    } catch (err: any) {
      showToast(err.message || 'Refund initiation failed', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleVerifyRefund = async () => {
    if (!activeRow) return;
    setIsActionLoading(true);
    try {
      await verifyRefundStatus(activeRow.order.id, activeRow.order.refundId || activeRow.order.refundDetails?.refundId);
    } catch (err: any) {
      showToast(err.message || 'Verification failed', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const getStatusBadgeStyle = (status: string) => {
    if (status === 'Refund Completed' || status === 'Return Approved' || status === 'Cancellation Approved') {
      return 'bg-green-100 text-[#168A45] border-green-200';
    }
    if (status === 'Refund Failed' || status === 'Cancellation Rejected' || status === 'Return Rejected') {
      return 'bg-red-100 text-red-700 border-red-200';
    }
    if (status === 'Return In Transit' || status === 'Refund Processing' || status === 'Refund Initiated') {
      return 'bg-blue-100 text-blue-700 border-blue-200';
    }
    if (status === 'Return Received' || status === 'Inspection Pending' || status === 'Product Received / Inspection Pending') {
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    }
    if (status === 'Refund Pending' || status === 'Refund Approved') {
      return 'bg-purple-100 text-purple-800 border-purple-200';
    }
    if (status === 'Cancelled') {
      return 'bg-gray-100 text-gray-800 border-gray-300';
    }
    return 'bg-amber-100 text-amber-800 border-amber-200';
  };

  return (
    <div className="space-y-6">
      {/* Header + Top Section Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Cancellations, Returns &amp; Refunds
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Review cancellation &amp; return requests, configure return policy rules, prevent duplicate payouts, and verify Cashfree refunds.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white p-1 rounded-xl border border-gray-200 shadow-2xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSectionTab('requests')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              sectionTab === 'requests' ? 'bg-atharvay-gradient text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Requests &amp; Refunds</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('policy')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              sectionTab === 'policy' ? 'bg-atharvay-gradient text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Return Policy Settings</span>
          </button>
        </div>
      </div>

      {sectionTab === 'policy' ? (
        <form onSubmit={handleSaveReturnPolicy} className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xs space-y-6 text-xs max-w-4xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
            <div>
              <h2 className="font-bold text-base text-gray-900">Configurable Customer Return Policy</h2>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Applied immediately across My Orders return eligibility, backend verification, and customer policy disclosure pages. Statutory remedies for defective, damaged, or wrong items remain protected.
              </p>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer bg-gray-50 px-3.5 py-2 rounded-xl border border-gray-200 shrink-0">
              <input
                type="checkbox"
                checked={policyForm.enabled}
                onChange={(e) => setPolicyForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[#FF6A00]"
              />
              <span className="font-bold text-gray-900">Enable Customer Returns</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Return Period (Days from Delivery) *</label>
              <input
                type="number"
                min={1}
                max={90}
                required
                value={policyForm.returnWindowDays}
                onChange={(e) =>
                  setPolicyForm((prev) => ({
                    ...prev,
                    returnWindowDays: Math.max(1, Number(e.target.value) || 7),
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-gray-700 mb-1">Refund Type</label>
              <select
                value={policyForm.refundType}
                onChange={(e) =>
                  setPolicyForm((prev) => ({
                    ...prev,
                    refundType: e.target.value === 'partial' ? 'partial' : 'full',
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-semibold"
              >
                <option value="full">Full Refund (100%)</option>
                <option value="partial">Partial Refund / Deductions Applicable</option>
              </select>
            </div>

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 cursor-pointer font-bold text-gray-800">
                <input
                  type="checkbox"
                  checked={policyForm.requireReason}
                  onChange={(e) =>
                    setPolicyForm((prev) => ({ ...prev, requireReason: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#FF6A00]"
                />
                <span>Return Reason Mandatory</span>
              </label>
            </div>
          </div>

          {/* Deductions Configuration */}
          {policyForm.refundType === 'partial' && (
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-4">
              <p className="font-bold text-amber-900">
                Voluntary Return Deductions (Exempt for Defective / Damaged / Wrong Items)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="flex items-center gap-2 font-bold text-gray-800 mb-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policyForm.deductReturnShipping}
                      onChange={(e) =>
                        setPolicyForm((prev) => ({ ...prev, deductReturnShipping: e.target.checked }))
                      }
                      className="accent-[#FF6A00]"
                    />
                    <span>Deduct Return Shipping</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={!policyForm.deductReturnShipping}
                    value={policyForm.returnShippingDeductionAmount}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({
                        ...prev,
                        returnShippingDeductionAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    placeholder="Shipping fee (₹)"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white disabled:bg-gray-100"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1.5">Restocking / Permitted Fee Type</label>
                  <select
                    value={policyForm.restockingFeeType}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, restockingFeeType: e.target.value as any }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  >
                    <option value="none">No Restocking Fee</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1.5">
                    Restocking Fee Value {policyForm.restockingFeeType === 'percentage' ? '(%)' : '(₹)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={policyForm.restockingFeeType === 'none'}
                    value={policyForm.restockingFeeValue}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({
                        ...prev,
                        restockingFeeValue: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white disabled:bg-gray-100"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Photo Evidence Required for Reasons */}
          <div>
            <label className="block font-bold text-gray-800 mb-2">
              Require Photo Evidence for Selected Return Reasons
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RETURN_REASONS.map((r) => {
                const checked = policyForm.requirePhotoForReasons.includes(r);
                return (
                  <label
                    key={r}
                    className="flex items-center gap-2 p-2.5 rounded-xl border border-gray-200 bg-gray-50/70 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPolicyForm((prev) => ({
                          ...prev,
                          requirePhotoForReasons: checked
                            ? prev.requirePhotoForReasons.filter((x) => x !== r)
                            : [...prev.requirePhotoForReasons, r],
                        }))
                      }
                      className="accent-[#FF6A00]"
                    />
                    <span className="font-medium text-gray-800">{r}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Category & Product Exclusions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-gray-800 mb-2">Excluded Categories (Voluntary Returns)</label>
              <div className="max-h-40 overflow-y-auto space-y-1.5 border border-gray-200 rounded-xl p-3 bg-gray-50">
                {categories.map((cat) => {
                  const checked = policyForm.excludedCategories.includes(cat.id);
                  return (
                    <label key={cat.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setPolicyForm((prev) => ({
                            ...prev,
                            excludedCategories: checked
                              ? prev.excludedCategories.filter((x) => x !== cat.id)
                              : [...prev.excludedCategories, cat.id],
                          }))
                        }
                        className="accent-[#FF6A00]"
                      />
                      <span>{cat.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-bold text-gray-800 mb-2">Excluded Products (Optional)</label>
              <input
                type="text"
                value={productExclusionSearch}
                onChange={(e) => setProductExclusionSearch(e.target.value)}
                placeholder="Search products to exclude..."
                className="w-full px-3 py-1.5 rounded-xl border border-gray-200 mb-2"
              />
              <div className="max-h-32 overflow-y-auto space-y-1.5 border border-gray-200 rounded-xl p-3 bg-gray-50">
                {products
                  .filter(
                    (p) =>
                      !productExclusionSearch.trim() ||
                      p.name.toLowerCase().includes(productExclusionSearch.toLowerCase())
                  )
                  .slice(0, 20)
                  .map((p) => {
                    const checked = policyForm.excludedProductIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setPolicyForm((prev) => ({
                              ...prev,
                              excludedProductIds: checked
                                ? prev.excludedProductIds.filter((x) => x !== p.id)
                                : [...prev.excludedProductIds, p.id],
                            }))
                          }
                          className="accent-[#FF6A00]"
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-gray-800 mb-1">Return Eligibility Conditions</label>
              <textarea
                rows={3}
                value={policyForm.eligibilityConditions}
                onChange={(e) =>
                  setPolicyForm((prev) => ({ ...prev, eligibilityConditions: e.target.value }))
                }
                className="w-full p-3 rounded-xl border border-gray-200"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-800 mb-1">Policy Description Displayed to Customers</label>
              <textarea
                rows={3}
                value={policyForm.policyDescription}
                onChange={(e) =>
                  setPolicyForm((prev) => ({ ...prev, policyDescription: e.target.value }))
                }
                className="w-full p-3 rounded-xl border border-gray-200"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSavingPolicy}
              className="px-6 py-2.5 rounded-xl bg-atharvay-gradient text-white font-bold flex items-center gap-2 shadow-xs disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingPolicy ? 'Saving Policy...' : 'Save Return Policy Settings'}</span>
            </button>
          </div>
        </form>
      ) : (
        <>

      {/* 7 Required Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Cancellation Requests', val: metrics.cancellationRequests, color: 'text-gray-900', bg: 'bg-white' },
          { label: 'Pending Approval', val: metrics.pendingApproval, color: 'text-amber-700', bg: 'bg-amber-50/60' },
          { label: 'Approved Cancellations', val: metrics.approvedCancellations, color: 'text-[#168A45]', bg: 'bg-green-50/50' },
          { label: 'Refund Pending', val: metrics.refundPending, color: 'text-purple-700', bg: 'bg-purple-50/50' },
          { label: 'Refund Processing', val: metrics.refundProcessing, color: 'text-blue-700', bg: 'bg-blue-50/50' },
          { label: 'Refund Completed', val: metrics.refundCompleted, color: 'text-emerald-700', bg: 'bg-emerald-50/50' },
          { label: 'Return Requests', val: metrics.returnRequests, color: 'text-[#FF6A00]', bg: 'bg-orange-50/60' },
        ].map((card) => (
          <div key={card.label} className={`${card.bg} rounded-2xl border border-gray-200 p-3.5 shadow-2xs`}>
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block leading-tight">
              {card.label}
            </span>
            <p className={`text-xl font-black mt-1.5 tabular-nums ${card.color}`}>{card.val}</p>
          </div>
        ))}
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-xs flex flex-col lg:flex-row items-center justify-between gap-3">
        <div className="relative w-full lg:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Order ID, Customer, Phone or Reason..."
            className="w-full text-xs pl-8 pr-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
          />
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full lg:w-auto pb-1 lg:pb-0">
          {[
            { id: 'ALL', label: `All (${allRows.length})` },
            { id: 'PENDING', label: `Pending (${metrics.pendingApproval})` },
            { id: 'APPROVED', label: 'Approved' },
            { id: 'REJECTED', label: 'Rejected' },
            { id: 'IN_TRANSIT', label: 'Return In Transit' },
            { id: 'RECEIVED', label: 'Received' },
            { id: 'REFUND_PENDING', label: 'Refund Pending' },
            { id: 'REFUND_COMPLETED', label: 'Refund Completed' },
            { id: 'RETURNS', label: `Returns (${metrics.returnRequests})` },
            { id: 'CANCELLATIONS', label: `Cancellations (${metrics.cancellationRequests})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                filterTab === tab.id ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
              <tr>
                <th className="py-3 px-4">Order ID &amp; Type</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Product Details</th>
                <th className="py-3 px-4">Amount &amp; Payment</th>
                <th className="py-3 px-4">Shipment</th>
                <th className="py-3 px-4">Reason &amp; Comments</th>
                <th className="py-3 px-4">Request Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-500">
                    <RotateCcw className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="font-bold text-gray-700">No cancellation or return requests match this filter.</p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={`${row.requestType}_${row.order.id}`} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-gray-900 block">{row.order.orderNumber}</span>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          row.requestType === 'return'
                            ? 'bg-orange-100 text-orange-800'
                            : row.requestType === 'refund'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {row.requestType}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-gray-900">{row.order.customerName}</p>
                      <p className="text-[11px] text-gray-500 font-mono">{row.order.customerPhone}</p>
                    </td>
                    <td className="py-3 px-4 max-w-[200px]">
                      <p className="text-gray-800 font-medium truncate">
                        {(row.order.items || []).map((i) => `${i.product?.name || 'Item'} (x${i.quantity})`).join(', ')}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-bold text-gray-900 block tabular-nums">
                        ₹{row.order.totalAmount.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[10px] text-gray-500">
                        {row.order.paymentMethod} · {row.order.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] font-semibold text-gray-700 block">
                        {row.order.shippingStatus || 'Not Shipped'}
                      </span>
                      {row.order.awbCode && (
                        <span className="text-[10px] font-mono text-gray-400">AWB: {row.order.awbCode}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-[220px]">
                      <p className="font-semibold text-gray-900 truncate">{row.reason}</p>
                      {row.comments && (
                        <p className="text-[11px] text-gray-500 truncate">{row.comments}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-gray-500 whitespace-nowrap">
                      {new Date(row.requestedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${getStatusBadgeStyle(row.currentStatus)}`}>
                        {row.currentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRow(row);
                          setNoteInput('');
                          setRejectionInput('');
                          setInspectionNoteInput(row.order.returnRequest?.inspectionNotes || '');
                          setInspectionCondition('Passed');
                          const est = calculateConfiguredRefundAmount(
                            row.order.totalAmount,
                            row.reason,
                            storeSettings?.returnPolicy
                          );
                          setCustomRefundInput(
                            String(
                              row.order.returnRequest?.calculatedRefundAmount ||
                                row.order.refundAmount ||
                                est.finalRefundAmount
                            )
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white font-bold text-xs inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Review</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Refund Processing Modal */}
      {activeRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl border border-gray-200 max-h-[92vh] overflow-y-auto space-y-5">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF6A00]">
                  {activeRow.requestType} review dossier
                </span>
                <h3 className="text-lg font-bold text-gray-900 font-mono flex items-center gap-2">
                  <span>{activeRow.order.orderNumber}</span>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full border font-sans ${getStatusBadgeStyle(activeRow.currentStatus)}`}>
                    {activeRow.currentStatus}
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Customer, Payment & Shipment Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1">
                <span className="text-[10px] font-bold uppercase text-gray-400">Customer</span>
                <p className="font-bold text-gray-900">{activeRow.order.customerName}</p>
                <p className="font-mono text-gray-600">{activeRow.order.customerPhone}</p>
                <p className="text-[11px] text-gray-500 truncate">{activeRow.order.customerEmail}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1">
                <span className="text-[10px] font-bold uppercase text-gray-400">Payment &amp; Refund</span>
                <p className="font-bold text-gray-900">
                  ₹{activeRow.order.totalAmount.toLocaleString('en-IN')} ({activeRow.order.paymentStatus})
                </p>
                <p className="text-[11px] text-gray-600">Method: {activeRow.order.paymentMethod}</p>
                {(activeRow.order.refundId || activeRow.order.refundDetails?.refundId) && (
                  <p className="text-[10px] font-mono text-purple-700">
                    Refund Ref: {activeRow.order.refundId || activeRow.order.refundDetails?.refundId}
                  </p>
                )}
              </div>
              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1">
                <span className="text-[10px] font-bold uppercase text-gray-400">Shipment &amp; Dates</span>
                <p className="font-bold text-gray-900">
                  Order: {activeRow.order.status} · Ship: {activeRow.order.shippingStatus || 'Not Shipped'}
                </p>
                <p className="text-[11px] text-gray-600">
                  Requested: {new Date(activeRow.requestedAt).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {/* Reason, Comments & Evidence Photos */}
            <div className="p-4 rounded-2xl bg-orange-50/50 border border-orange-200 text-xs space-y-2">
              <p className="font-bold text-gray-900">
                Customer Reason: <span className="text-[#FF6A00]">{activeRow.reason}</span>
              </p>
              {activeRow.comments && (
                <p className="text-gray-700">Customer Comments: {activeRow.comments}</p>
              )}
              {activeRow.images.length > 0 && (
                <div className="pt-2">
                  <span className="text-[11px] font-bold text-gray-600 block mb-1.5">
                    Customer Uploaded Return Photos:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeRow.images.map((img, i) => (
                      <a key={i} href={img} target="_blank" rel="noreferrer" className="w-16 h-16 rounded-xl border border-gray-300 overflow-hidden block">
                        <img src={img} alt="Evidence" className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Product List */}
            <div className="border border-gray-200 rounded-2xl divide-y divide-gray-100">
              {(activeRow.order.items || []).map((item, idx) => {
                const colorLabel =
                  item.selectedColor && !isHexColorString(item.selectedColor)
                    ? item.selectedColor
                    : null;
                return (
                  <div key={idx} className="p-3 flex items-center justify-between text-xs gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.variantImage || item.product?.mainImage || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                        alt={item.product?.name}
                        className="w-10 h-10 object-contain rounded-lg border p-1 bg-white"
                      />
                      <div>
                        <p className="font-bold text-gray-900">{item.product?.name}</p>
                        <p className="text-[11px] text-gray-500">
                          {colorLabel ? `Color: ${colorLabel} · ` : ''}Qty: {item.quantity} · ₹{item.unitPrice}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-gray-900">
                      ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Admin Actions Area */}
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Internal Admin Note</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add verification or audit note..."
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-300 bg-white"
                    />
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() => handleAdminAction('add_note')}
                      className="px-3 py-2 rounded-xl bg-gray-900 text-white font-bold hover:bg-black disabled:opacity-50"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">
                    Rejection Reason (required if rejecting)
                  </label>
                  <input
                    type="text"
                    value={rejectionInput}
                    onChange={(e) => setRejectionInput(e.target.value)}
                    placeholder="e.g. Courier already picked up / Missing packaging"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white"
                  />
                </div>
              </div>

              {/* Action Buttons respecting duplicate & state rules */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-200">
                {activeRow.requestType === 'cancellation' &&
                  activeRow.currentStatus === 'Cancellation Requested' && (
                    <>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => handleAdminAction('approve_cancellation')}
                        className="px-4 py-2 rounded-xl bg-[#168A45] hover:bg-green-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        <span>Approve Cancellation</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => handleAdminAction('reject_cancellation')}
                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <X className="w-4 h-4" />
                        <span>Reject Cancellation</span>
                      </button>
                    </>
                  )}

                {activeRow.requestType === 'return' &&
                  activeRow.currentStatus === 'Return Requested' && (
                    <>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => handleAdminAction('approve_return')}
                        className="px-4 py-2 rounded-xl bg-[#168A45] hover:bg-green-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        <span>Approve Return</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => handleAdminAction('reject_return')}
                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <X className="w-4 h-4" />
                        <span>Reject Return</span>
                      </button>
                    </>
                  )}

                {activeRow.requestType === 'return' &&
                  ['Return Approved', 'Return In Transit'].includes(activeRow.currentStatus) && (
                    <>
                      {activeRow.currentStatus === 'Return Approved' && (
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => handleAdminAction('mark_in_transit')}
                          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Truck className="w-4 h-4" />
                          <span>Mark Return In Transit</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => handleAdminAction('mark_received')}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Package className="w-4 h-4" />
                        <span>Mark Return Received</span>
                      </button>
                    </>
                  )}

                {activeRow.requestType === 'return' &&
                  ['Return Received', 'Inspection Pending', 'Product Received / Inspection Pending'].includes(activeRow.currentStatus) && (
                    <div className="w-full space-y-3 pt-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-white border border-gray-200">
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">Inspection Status</label>
                          <select
                            value={inspectionCondition}
                            onChange={(e) => setInspectionCondition(e.target.value as any)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white font-semibold"
                          >
                            <option value="Passed">Inspection Passed</option>
                            <option value="Pending">Inspection Pending</option>
                            <option value="Failed">Inspection Failed</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">
                            Applicable Refund Amount (₹)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={activeRow.order.totalAmount}
                            value={customRefundInput}
                            onChange={(e) => setCustomRefundInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 font-bold"
                          />
                          {policyCalculation && (
                            <span className="text-[10px] text-gray-500 block mt-0.5">
                              {policyCalculation.deductionNote}
                            </span>
                          )}
                        </div>
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">Receipt &amp; Inspection Notes</label>
                          <input
                            type="text"
                            value={inspectionNoteInput}
                            onChange={(e) => setInspectionNoteInput(e.target.value)}
                            placeholder="Condition, accessories verified..."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {activeRow.currentStatus === 'Return Received' && (
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleAdminAction('mark_inspection_pending')}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Clock className="w-4 h-4" />
                            <span>Move to Inspection Pending</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => handleAdminAction('approve_refund')}
                          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Inspection Passed · Approve Refund (₹{(Number(customRefundInput) || activeRow.order.totalAmount).toLocaleString('en-IN')})</span>
                        </button>
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => handleAdminAction('reject_return')}
                          className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <X className="w-4 h-4" />
                          <span>Fail Inspection · Reject Return</span>
                        </button>
                      </div>
                    </div>
                  )}

                {/* Eligible Refund Initiation (Strict duplicate & paid guard) */}
                {activeRow.order.paymentStatus === 'Paid' &&
                  ['Refund Pending', 'Refund Approved', 'Refund Failed'].includes(activeRow.currentStatus) &&
                  activeRow.order.refundDetails?.status !== 'Processing' &&
                  activeRow.order.refundDetails?.status !== 'Completed' && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={handleTriggerRefund}
                      className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        Initiate Cashfree Refund (₹
                        {(
                          Number(activeRow.order.refundDetails?.amount) ||
                          Number(activeRow.order.refundAmount) ||
                          Number(activeRow.order.returnRequest?.calculatedRefundAmount) ||
                          activeRow.order.totalAmount
                        ).toLocaleString('en-IN')}
                        )
                      </span>
                    </button>
                  )}

                {/* Live Gateway Refund Verification */}
                {Boolean(activeRow.order.refundId || activeRow.order.refundDetails?.refundId) && (
                  <button
                    type="button"
                    disabled={isActionLoading}
                    onClick={handleVerifyRefund}
                    className="px-4 py-2 rounded-xl bg-white border border-purple-300 text-purple-800 hover:bg-purple-50 font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isActionLoading ? 'animate-spin' : ''}`} />
                    <span>Verify Cashfree Refund Status</span>
                  </button>
                )}
              </div>
            </div>

            {/* Refund Transaction Reference Card */}
            {activeRow.order.refundDetails && (
              <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <span className="text-[10px] font-bold text-purple-600 uppercase block">Refund ID</span>
                  <span className="font-mono font-bold text-gray-900">{activeRow.order.refundDetails.refundId || 'Pending'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-purple-600 uppercase block">CF Refund ID</span>
                  <span className="font-mono font-bold text-gray-900">{activeRow.order.refundDetails.cfRefundId || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-purple-600 uppercase block">Amount</span>
                  <span className="font-bold text-gray-900">₹{activeRow.order.refundDetails.amount?.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-purple-600 uppercase block">Gateway Status</span>
                  <span className="font-bold text-purple-900">{activeRow.order.refundDetails.status}</span>
                </div>
                {activeRow.order.refundDetails.errorMessage && (
                  <div className="col-span-2 sm:col-span-4 text-red-700 font-semibold">
                    Error: {activeRow.order.refundDetails.errorMessage}
                  </div>
                )}
              </div>
            )}

            {/* Audit History */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Audit &amp; Cancellation History
              </h4>
              <div className="border border-gray-200 rounded-2xl p-4 bg-gray-50/50 space-y-2.5 max-h-52 overflow-y-auto text-xs">
                {(activeRow.order.activities || []).length === 0 ? (
                  <p className="text-gray-400">No activity log entries recorded yet.</p>
                ) : (
                  (activeRow.order.activities || []).map((act, i) => (
                    <div key={act.id || i} className="pb-2 border-b border-gray-100 last:border-b-0 last:pb-0">
                      <p className="font-bold text-gray-900">
                        {act.action} · <span className="text-gray-500 font-normal">{act.actorEmail || act.actorName}</span>
                      </p>
                      <p className="text-gray-600 text-[11px]">{act.description}</p>
                      <span className="text-[10px] font-mono text-gray-400">
                        {new Date(act.timestamp).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};

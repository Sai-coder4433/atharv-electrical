import React from 'react';
import {
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  PhoneCall,
  Mail,
  Ban,
  ArrowRight,
  FileCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getNormalizedReturnPolicy, RETURN_REASONS } from '../../utils/returnPolicy';

export const RefundAndCancellationPage: React.FC = () => {
  const { storeSettings } = useApp();
  const policy = getNormalizedReturnPolicy(storeSettings?.returnPolicy);
  return (
    <div className="bg-[#FFFFFF] min-h-screen pb-20">
      {/* 1. Header Banner */}
      <div className="bg-[#FFFCF9] border-b border-[#F0EAE1] py-12 sm:py-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-[#FF6A00] block mb-2">
              7-Day Return &amp; Refund Policy
            </span>
            <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-[#171717] tracking-tight">
              Return, Cancellation &amp; Refund Policy
            </h1>
            <p className="text-xs sm:text-sm text-[#666666] mt-3 font-normal leading-relaxed">
              At ATHARV ELECTRICAL, customer trust comes first. Every return, cancellation, and refund request is reviewed fairly under our published terms and applicable Indian consumer protection law.
            </p>
          </div>
        </div>
      </div>

      {/* 2. Main Body Content */}
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-12">
        <div className="space-y-10 text-xs sm:text-sm text-[#444444] leading-relaxed">
          {/* Section 1: 7-Day Return Policy */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-heading font-bold text-[#171717] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-orange-100 text-[#FF6A00] text-xs font-black flex items-center justify-center">
                1
              </span>
              7-Day Return Policy
            </h2>
            <div className="bg-[#FFFDF8] border-l-4 border-[#FF8A00] p-4 rounded-r-xl space-y-1.5">
              <p className="font-bold text-[#171717]">
                {policy.enabled
                  ? `Customers can request a return within ${policy.returnWindowDays} calendar days of delivery, subject to product eligibility and the return conditions.`
                  : 'Voluntary change-of-mind returns are currently disabled by store policy; statutory consumer remedies remain active.'}
              </p>
              <p className="text-xs text-[#666666]">
                {policy.policyDescription}
              </p>
              {policy.refundType === 'partial' && (policy.deductReturnShipping || policy.restockingFeeType !== 'none') && (
                <p className="text-xs text-amber-800 font-semibold">
                  Disclosure: For voluntary returns, applicable deductions apply (
                  {policy.deductReturnShipping ? `return shipping ₹${policy.returnShippingDeductionAmount}` : ''}
                  {policy.deductReturnShipping && policy.restockingFeeType !== 'none' ? ', ' : ''}
                  {policy.restockingFeeType === 'percentage'
                    ? `restocking fee ${policy.restockingFeeValue}%`
                    : policy.restockingFeeType === 'flat'
                    ? `restocking fee ₹${policy.restockingFeeValue}`
                    : ''}
                  ). Damaged, defective, wrong, or misrepresented items always receive full statutory remedies.
                </p>
              )}
              <p className="text-xs text-[#666666]">
                Eligibility: {policy.eligibilityConditions}
              </p>
            </div>

            <div className="pt-2 space-y-2">
              <h3 className="text-xs sm:text-sm font-bold text-[#171717]">Eligible Return Reasons:</h3>
              <ul className="list-disc list-inside space-y-1.5 pl-2 text-xs">
                {RETURN_REASONS.map((r) => (
                  <li key={r}><strong>{r}</strong></li>
                ))}
              </ul>
            </div>
          </section>

          {/* Section 2: Return Conditions */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-heading font-bold text-[#171717] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-orange-100 text-[#FF6A00] text-xs font-black flex items-center justify-center">
                2
              </span>
              Return Eligibility Conditions
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                <span className="font-bold text-[#171717] block">✓ Unused &amp; Original Condition</span>
                <span className="text-gray-600">
                  Product must be unused and in its original condition (except where a manufacturing defect is only detectable upon inspection/testing).
                </span>
              </div>
              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                <span className="font-bold text-[#171717] block">✓ Original Packaging, Accessories &amp; Invoice</span>
                <span className="text-gray-600">
                  Original brand packaging, accessories, manuals, and the GST invoice should be retained and returned where applicable.
                </span>
              </div>
              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                <span className="font-bold text-[#171717] block">✓ Supporting Photo Evidence</span>
                <span className="text-gray-600">
                  Damaged, defective, incorrect, or missing-item cases must be reported with clear supporting photos uploaded inside My Orders → Request Return.
                </span>
              </div>
              <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                <span className="font-bold text-[#171717] block">✓ Fair Review &amp; Exclusions</span>
                <span className="text-gray-600">
                  Products used improperly, damaged by customer mishandling, or ineligible after inspection may be rejected with a recorded reason. Any product-specific exclusions are disclosed on the product page prior to purchase.
                </span>
              </div>
            </div>
          </section>

          {/* Section 3: Order Cancellation Policy */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-heading font-bold text-[#171717] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-orange-100 text-[#FF6A00] text-xs font-black flex items-center justify-center">
                3
              </span>
              Order Cancellation Policy
            </h2>
            <ul className="list-disc list-inside space-y-2 pl-2 text-xs">
              <li>
                <strong>Unpaid Orders (Before Shipment):</strong> Customers can cancel directly from <em>Customer Account → My Orders → Order Details → Cancel Order</em> without initiating a refund.
              </li>
              <li>
                <strong>Paid Orders (Before Shipment):</strong> Customers can submit a cancellation request with a reason. Our team verifies shipment status with Shiprocket before approving cancellation and initiating a Cashfree refund.
              </li>
              <li>
                <strong>After Shipment Dispatch:</strong> Once an order has been picked up or shipped by the courier partner, it cannot be cancelled mid-transit. Upon delivery, eligible cases follow our <strong>7-Day Return Policy</strong>.
              </li>
            </ul>
          </section>

          {/* Section 4: Refund Policy — 7 Working Days */}
          <section className="space-y-4">
            <h2 className="text-base sm:text-lg font-heading font-bold text-[#171717] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-orange-100 text-[#FF6A00] text-xs font-black flex items-center justify-center">
                4
              </span>
              Refund Policy — 7 Working Days
            </h2>

            <div className="bg-[#F0FDF4] border border-[#BBF7D0] p-4 sm:p-5 rounded-2xl space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#166534] font-bold text-sm">
                <Clock className="w-4 h-4 text-[#168A45]" />
                <span>Official Refund Credit Timeline</span>
              </div>
              <p className="text-[#14532D] font-semibold leading-relaxed">
                Approved refunds will be initiated to the original payment method. Once the refund is successfully initiated, the amount is expected to be credited within 7 working days, subject to the bank, card issuer, UPI provider, or payment service provider.
              </p>
              <p className="text-[#15803D] text-[11px]">
                <strong>Important Clarification:</strong> The <strong>7 working days</strong> expected credit timeline applies <em>after the refund has been approved and initiated</em> on the payment gateway, not from the initial date a return request is submitted.
              </p>
            </div>

            {/* Transparent Refund & Return Stage Breakdown */}
            <div className="space-y-2 pt-1">
              <h3 className="text-xs font-bold text-[#171717] uppercase tracking-wider">
                Return &amp; Refund Lifecycle Stages Tracked Live in Your Account
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
                {[
                  { label: 'Return Requested', desc: 'Submitted by customer for admin review' },
                  { label: 'Return Approved', desc: 'Eligible for reverse pickup / return' },
                  { label: 'Product Received / Inspection Pending', desc: 'Item received at Chakan depot for verification' },
                  { label: 'Refund Approved', desc: 'Inspection passed; cleared for payout' },
                  { label: 'Refund Initiated', desc: 'Refund submitted to Cashfree gateway' },
                  { label: 'Refund Processing', desc: 'In bank / UPI / card settlement pipeline' },
                  { label: 'Refund Completed', desc: 'Verified settled to original payment source' },
                  { label: 'Refund Failed', desc: 'Gateway error flagged for manual resolution' },
                ].map((stage, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 space-y-0.5">
                    <span className="font-bold text-[#171717] block">{stage.label}</span>
                    <span className="text-gray-500 text-[10px] leading-tight block">{stage.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Dedicated Support Box */}
          <div className="bg-[#FFFCF9] border border-orange-200 rounded-2xl p-6 space-y-3 mt-8">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#FF6A00]">
              Dedicated Cancellation &amp; Refund Support Desk
            </h3>
            <p className="text-xs text-[#171717]">
              Need assistance with a cancellation, return photo submission, or refund status inquiry? Contact our store team directly:
            </p>
            <div className="flex flex-col sm:flex-row gap-4 pt-1">
              <a
                href="tel:+917720036820"
                className="inline-flex items-center gap-2 text-xs font-bold text-[#171717] hover:text-[#FF6A00]"
              >
                <PhoneCall className="w-4 h-4 text-[#FF6A00]" />
                <span>+91 77200 36820</span>
              </a>
              <a
                href="mailto:atharvelectricals@gmail.com"
                className="inline-flex items-center gap-2 text-xs font-bold text-[#171717] hover:text-[#FF6A00]"
              >
                <Mail className="w-4 h-4 text-[#FF6A00]" />
                <span>atharvelectricals@gmail.com</span>
              </a>
            </div>
            <p className="text-[11px] text-[#666666] pt-1">
              Store Address: ATHARV ELECTRICAL · Manik Chowk, Chakan, Pune, Maharashtra — 410501, India
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

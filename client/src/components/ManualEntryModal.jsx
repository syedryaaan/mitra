import React, { useEffect, useMemo, useState } from 'react';
import { X, Calculator, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CROP_LABELS, t, getCropDisplay, getUnitDisplay } from '../i18n/translations';
import { computeTransactionTotals, formatINR, toLocalDateKey } from '../utils/calculations';

const CROPS = Object.keys(CROP_LABELS);
const UNITS = ['Quintal', 'Kg', 'Ton', 'Bag'];

function getDeductionAmount(initialData, type, legacyKey) {
  const found = initialData?.deductions?.find((d) => d.type === type)?.amount;
  if (found !== undefined && found !== null) return found || '';
  const legacy = initialData?.[legacyKey];
  return legacy ? legacy : '';
}

export function ManualEntryModal({
  open,
  initialData,
  title,
  submitLabel,
  onClose,
  onSave,
}) {
  const { language, profile } = useApp();

  const [cropName, setCropName] = useState('Wheat');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('Quintal');
  const [pricePerUnit, setPricePerUnit] = useState('');
  const [transportCharge, setTransportCharge] = useState('');
  const [mandiFee, setMandiFee] = useState('');
  const [hammaliCharge, setHammaliCharge] = useState('');
  const [otherDeduction, setOtherDeduction] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('Fully Paid');
  const [amountReceived, setAmountReceived] = useState('');
  const [mandiName, setMandiName] = useState('Local Mandi');
  const [transactionDate, setTransactionDate] = useState(toLocalDateKey(new Date()));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCropName(initialData?.cropName || profile?.preferredCrop || 'Wheat');
    setQuantity(initialData?.quantity !== undefined && initialData?.quantity !== '' ? initialData.quantity : '');
    setUnit(initialData?.unit || profile?.defaultUnit || 'Quintal');
    setPricePerUnit(
      initialData?.pricePerUnit !== undefined && initialData?.pricePerUnit !== ''
        ? initialData.pricePerUnit
        : ''
    );
    setTransportCharge(getDeductionAmount(initialData, 'transport', 'transportCharge'));
    setMandiFee(getDeductionAmount(initialData, 'mandiFee', 'mandiFee'));
    setHammaliCharge(getDeductionAmount(initialData, 'hammali', 'hammaliCharge'));
    setOtherDeduction(getDeductionAmount(initialData, 'other', 'otherDeduction'));
    setPaymentStatus(initialData?.paymentStatus || 'Fully Paid');
    setAmountReceived(
      initialData?.amountReceived !== undefined && initialData?.amountReceived !== null
        ? initialData.amountReceived
        : ''
    );
    setMandiName(initialData?.mandiName || profile?.defaultMandi || 'Local Mandi');
    setTransactionDate(
      initialData?.transactionDate
        ? toLocalDateKey(initialData.transactionDate)
        : toLocalDateKey(new Date())
    );
    setError('');
  }, [open, initialData, profile]);

  const preview = useMemo(() => {
    const deductions = [
      { type: 'transport', label: 'Transport Charges', amount: Number(transportCharge) || 0 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: Number(mandiFee) || 0 },
      { type: 'hammali', label: 'Hammali / Labour', amount: Number(hammaliCharge) || 0 },
      { type: 'other', label: 'Other Deductions', amount: Number(otherDeduction) || 0 },
    ].filter((d) => d.amount > 0);

    return computeTransactionTotals({
      quantity: Number(quantity) || 0,
      pricePerUnit: Number(pricePerUnit) || 0,
      deductions,
      paymentStatus,
      amountReceived:
        paymentStatus === 'Partially Paid' ? Number(amountReceived) || 0 : undefined,
    });
  }, [
    quantity,
    pricePerUnit,
    transportCharge,
    mandiFee,
    hammaliCharge,
    otherDeduction,
    paymentStatus,
    amountReceived,
  ]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const qty = Number(quantity);
    const price = Number(pricePerUnit);
    const tCharge = Number(transportCharge || 0);
    const mCharge = Number(mandiFee || 0);
    const hCharge = Number(hammaliCharge || 0);
    const oCharge = Number(otherDeduction || 0);

    if (!cropName.trim()) {
      setError(t(language, 'validationCropRequired'));
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(t(language, 'validationQtyPositive'));
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setError(t(language, 'validationPricePositive'));
      return;
    }
    if (
      !Number.isFinite(tCharge) ||
      tCharge < 0 ||
      !Number.isFinite(mCharge) ||
      mCharge < 0 ||
      !Number.isFinite(hCharge) ||
      hCharge < 0 ||
      !Number.isFinite(oCharge) ||
      oCharge < 0
    ) {
      setError(t(language, 'validationDeductionNeg'));
      return;
    }
    if (preview.totalDeductions > preview.grossAmount) {
      setError(t(language, 'validationDeductionExceeds'));
      return;
    }

    if (paymentStatus === 'Partially Paid') {
      const receivedVal = Number(amountReceived || 0);
      if (!Number.isFinite(receivedVal) || receivedVal < 0) {
        setError(t(language, 'validationReceivedNeg'));
        return;
      }
      if (receivedVal > preview.netAmount) {
        setError(t(language, 'validationReceivedExceeds'));
        return;
      }
    }

    const isoDate = transactionDate
      ? new Date(`${transactionDate}T12:00:00`).toISOString()
      : new Date().toISOString();

    try {
      setSubmitting(true);
      await onSave({
        cropName,
        quantity: qty,
        unit,
        pricePerUnit: price,
        deductions: preview.deductions,
        paymentStatus: preview.paymentStatus,
        amountReceived: preview.amountReceived,
        mandiName: mandiName.trim() || 'Local Mandi',
        transactionDate: isoDate,
      });
    } catch (err) {
      setError(err?.message || 'Failed to save transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4 no-print">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between z-10 rounded-t-3xl">
          <h2 className="text-lg font-bold text-[#14532D]">
            {title || t(language, 'manualEntry')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 text-gray-500"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium border border-red-200"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'crop')}
              </label>
              <select
                aria-label={t(language, 'crop')}
                value={cropName}
                onChange={(e) => setCropName(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              >
                {CROPS.map((c) => (
                  <option key={c} value={c}>
                    {getCropDisplay(c, language)}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'unit')}
              </label>
              <select
                aria-label={t(language, 'unit')}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {getUnitDisplay(u, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-quantity"
                className="block text-xs font-bold text-gray-600 mb-1"
              >
                {t(language, 'quantity')}
              </label>
              <input
                id="manual-quantity"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="20"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-base font-bold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>

            <div>
              <label
                htmlFor="manual-price"
                className="block text-xs font-bold text-gray-600 mb-1"
              >
                {t(language, 'pricePerUnit')} (₹)
              </label>
              <input
                id="manual-price"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={pricePerUnit}
                onChange={(e) => setPricePerUnit(e.target.value)}
                placeholder="2200"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-base font-bold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
          </div>

          <div className="bg-[#F8FAF5] rounded-2xl p-3.5 border border-gray-200/80 space-y-3">
            <p className="text-xs font-bold text-[#14532D] uppercase tracking-wider">
              {t(language, 'deductions')} (₹)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  {t(language, 'transportCharges')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={transportCharge}
                  onChange={(e) => setTransportCharge(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  {t(language, 'mandiCharges')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={mandiFee}
                  onChange={(e) => setMandiFee(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  {t(language, 'hammaliCharges')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={hammaliCharge}
                  onChange={(e) => setHammaliCharge(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  {t(language, 'otherCharges')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={otherDeduction}
                  onChange={(e) => setOtherDeduction(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-600">
              {t(language, 'paymentStatus')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {['Fully Paid', 'Partially Paid', 'Pending'].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setPaymentStatus(status)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition ${
                    paymentStatus === status
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {status === 'Fully Paid'
                    ? t(language, 'fullyPaidBtn')
                    : status === 'Partially Paid'
                    ? t(language, 'partialPaidBtn')
                    : t(language, 'pendingBtn')}
                </button>
              ))}
            </div>

            {paymentStatus === 'Partially Paid' && (
              <div className="pt-1">
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  {t(language, 'amountReceived')} (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  placeholder="15000"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'mandiName')}
              </label>
              <input
                type="text"
                value={mandiName}
                onChange={(e) => setMandiName(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'date')}
              </label>
              <input
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
          </div>

          {/* Live Calculation Summary */}
          <div className="rounded-2xl bg-[#F0FDF4] border border-[#22C55E]/40 p-4 space-y-1.5 text-sm">
            <div className="flex items-center gap-1.5 font-bold text-[#14532D] mb-1">
              <Calculator className="w-4 h-4" />
              <span>{t(language, 'transactionSummary')}</span>
            </div>
            <div className="flex justify-between text-gray-700">
              <span>{t(language, 'grossAmount')}</span>
              <span className="font-semibold">{formatINR(preview.grossAmount)}</span>
            </div>
            <div className="flex justify-between text-rose-700">
              <span>{t(language, 'totalDeductions')}</span>
              <span className="font-semibold">-{formatINR(preview.totalDeductions)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-[#14532D] pt-1.5 border-t border-green-200">
              <span>{t(language, 'netAmount')}</span>
              <span>{formatINR(preview.netAmount)}</span>
            </div>
            {preview.outstandingAmount > 0 && (
              <div className="flex justify-between text-xs font-bold text-amber-800">
                <span>{t(language, 'outstandingAmount')}</span>
                <span>{formatINR(preview.outstandingAmount)}</span>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 py-3 rounded-xl border border-gray-200 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {t(language, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              <span>{submitLabel || t(language, 'confirmAndSave')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

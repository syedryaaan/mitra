export function roundCurrency(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatINR(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatNumberIN(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function computeTransactionTotals(draft) {
  const rawQty = Number(draft.quantity);
  const rawPrice = Number(draft.pricePerUnit);
  const quantity = Number.isFinite(rawQty) && rawQty > 0 ? roundCurrency(rawQty) : 0;
  const pricePerUnit = Number.isFinite(rawPrice) && rawPrice > 0 ? roundCurrency(rawPrice) : 0;
  const grossAmount = roundCurrency(quantity * pricePerUnit);

  const deductions = Array.isArray(draft.deductions)
    ? draft.deductions
        .map((d) => ({
          type: d.type || 'other',
          label: d.label || 'Deduction',
          amount: Math.max(0, roundCurrency(Number(d.amount) || 0)),
        }))
        .filter((d) => d.amount > 0)
    : [];

  const totalDeductions = roundCurrency(
    deductions.reduce((sum, item) => sum + item.amount, 0)
  );
  const netAmount = roundCurrency(Math.max(0, grossAmount - totalDeductions));

  let amountReceived = Number(draft.amountReceived);
  if (!Number.isFinite(amountReceived) || amountReceived < 0) {
    amountReceived = 0;
  }
  if (draft.paymentStatus === 'Fully Paid' && !draft.manualAmountOverride) {
    amountReceived = netAmount;
  } else if (draft.paymentStatus === 'Pending' && !draft.manualAmountOverride) {
    amountReceived = 0;
  }
  if (amountReceived > netAmount) {
    amountReceived = netAmount;
  }
  amountReceived = roundCurrency(amountReceived);

  const outstandingAmount = roundCurrency(Math.max(0, netAmount - amountReceived));

  let paymentStatus = 'Pending';
  if (netAmount > 0 && outstandingAmount === 0) {
    paymentStatus = 'Fully Paid';
  } else if (amountReceived > 0 && outstandingAmount > 0) {
    paymentStatus = 'Partially Paid';
  }

  return {
    quantity,
    pricePerUnit,
    grossAmount,
    deductions,
    totalDeductions,
    netAmount,
    amountReceived,
    outstandingAmount,
    paymentStatus,
  };
}

export function toLocalDateKey(dateInput) {
  const dt = new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Server-side financial validation and calculation engine.
 * Enforces:
 * - Gross Amount = Quantity * Price Per Unit
 * - Total Deductions = Sum of all non-negative deductions
 * - Net Earnings = Gross Amount - Total Deductions
 * - Outstanding Payment = Net Earnings - Amount Received
 */

import { VALID_LANGUAGE_CODES } from './languages.js';

const VALID_UNITS = ['Quintal', 'Kg', 'Ton', 'Bag'];
const VALID_DEDUCTION_TYPES = ['transport', 'mandiFee', 'hammali', 'commission', 'other'];

export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function validateAndComputeTransaction(payload) {
  const errors = [];

  const cropName = String(payload.cropName || '').trim();
  if (!cropName) {
    errors.push('Crop name is required.');
  } else if (cropName.length > 60) {
    errors.push('Crop name cannot exceed 60 characters.');
  }

  const quantity = Number(payload.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    errors.push('Quantity must be a positive number.');
  }

  const pricePerUnit = Number(payload.pricePerUnit);
  if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0) {
    errors.push('Selling price per unit must be a positive number.');
  }

  const rawUnit = String(payload.unit || 'Quintal').trim();
  const unit = VALID_UNITS.includes(rawUnit) ? rawUnit : 'Quintal';

  // Normalize deductions array
  const rawDeductions = Array.isArray(payload.deductions) ? payload.deductions : [];
  const deductions = [];

  for (const item of rawDeductions) {
    if (!item) continue;
    const amt = Number(item.amount);
    if (!Number.isFinite(amt) || amt < 0) {
      errors.push('Deduction amounts cannot be negative or invalid.');
      continue;
    }
    if (amt === 0) continue;
    deductions.push({
      type: VALID_DEDUCTION_TYPES.includes(item.type) ? item.type : 'other',
      label: String(item.label || item.type || 'Other Deduction').trim(),
      amount: roundCurrency(amt),
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const grossAmount = roundCurrency(quantity * pricePerUnit);
  const totalDeductions = roundCurrency(
    deductions.reduce((sum, item) => sum + item.amount, 0)
  );

  if (totalDeductions > grossAmount) {
    return {
      valid: false,
      errors: ['Total deductions cannot exceed gross sale amount.'],
    };
  }

  const netAmount = roundCurrency(grossAmount - totalDeductions);

  let amountReceived = payload.amountReceived !== undefined ? Number(payload.amountReceived) : NaN;

  // Derive amountReceived if paymentStatus was explicitly passed without amountReceived
  if (!Number.isFinite(amountReceived)) {
    if (payload.paymentStatus === 'Fully Paid') {
      amountReceived = netAmount;
    } else if (payload.paymentStatus === 'Pending') {
      amountReceived = 0;
    } else {
      amountReceived = 0;
    }
  }

  if (amountReceived < 0) {
    return {
      valid: false,
      errors: ['Amount received cannot be negative.'],
    };
  }

  if (amountReceived > netAmount) {
    return {
      valid: false,
      errors: ['Amount received cannot exceed net payable amount.'],
    };
  }

  amountReceived = roundCurrency(amountReceived);
  const outstandingAmount = roundCurrency(Math.max(0, netAmount - amountReceived));

  let paymentStatus = 'Pending';
  if (outstandingAmount === 0 && netAmount > 0) {
    paymentStatus = 'Fully Paid';
  } else if (amountReceived > 0 && outstandingAmount > 0) {
    paymentStatus = 'Partially Paid';
  }

  const transactionDate = payload.transactionDate
    ? new Date(payload.transactionDate)
    : new Date();

  if (Number.isNaN(transactionDate.getTime())) {
    return {
      valid: false,
      errors: ['Invalid transaction date.'],
    };
  }

  const clientRequestId =
    payload.clientRequestId && typeof payload.clientRequestId === 'string'
      ? payload.clientRequestId.trim().slice(0, 80) || undefined
      : undefined;

  return {
    valid: true,
    data: {
      farmerId: String(payload.farmerId || 'default-farmer').trim().slice(0, 80) || 'default-farmer',
      cropName,
      quantity: roundCurrency(quantity),
      unit,
      pricePerUnit: roundCurrency(pricePerUnit),
      grossAmount,
      deductions,
      totalDeductions,
      netAmount,
      amountReceived,
      outstandingAmount,
      paymentStatus,
      mandiName: String(payload.mandiName || 'Local Mandi').trim().slice(0, 100) || 'Local Mandi',
      transactionDate: transactionDate.toISOString(),
      notes: String(payload.notes || '').trim().slice(0, 400),
      languageRecorded: VALID_LANGUAGE_CODES.has(payload.languageRecorded)
        ? payload.languageRecorded
        : 'en',
      isDemo: Boolean(payload.isDemo),
      ...(clientRequestId ? { clientRequestId } : {}),
    },
  };
}

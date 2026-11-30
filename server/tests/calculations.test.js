import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndComputeTransaction } from '../src/utils/calculations.js';

test('computes wheat sale financials accurately', () => {
  const res = validateAndComputeTransaction({
    cropName: 'Wheat',
    quantity: 20,
    unit: 'Quintal',
    pricePerUnit: 2200,
    deductions: [
      { type: 'transport', label: 'Transport Charges', amount: 500 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: 200 },
    ],
    paymentStatus: 'Fully Paid',
  });

  assert.equal(res.valid, true);
  assert.equal(res.data.grossAmount, 44000);
  assert.equal(res.data.totalDeductions, 700);
  assert.equal(res.data.netAmount, 43300);
  assert.equal(res.data.amountReceived, 43300);
  assert.equal(res.data.outstandingAmount, 0);
  assert.equal(res.data.paymentStatus, 'Fully Paid');
});

test('computes partial payment outstanding amount accurately', () => {
  const res = validateAndComputeTransaction({
    cropName: 'Rice',
    quantity: 10,
    unit: 'Quintal',
    pricePerUnit: 2500,
    deductions: [
      { type: 'transport', label: 'Transport Charges', amount: 400 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: 150 },
    ],
    amountReceived: 15000,
  });

  assert.equal(res.valid, true);
  assert.equal(res.data.grossAmount, 25000);
  assert.equal(res.data.totalDeductions, 550);
  assert.equal(res.data.netAmount, 24450);
  assert.equal(res.data.amountReceived, 15000);
  assert.equal(res.data.outstandingAmount, 9450);
  assert.equal(res.data.paymentStatus, 'Partially Paid');
});

test('rejects negative deductions and invalid quantities', () => {
  const negDeduction = validateAndComputeTransaction({
    cropName: 'Wheat',
    quantity: 10,
    unit: 'Quintal',
    pricePerUnit: 2000,
    deductions: [{ type: 'transport', label: 'Transport', amount: -100 }],
  });
  assert.equal(negDeduction.valid, false);

  const zeroQty = validateAndComputeTransaction({
    cropName: 'Wheat',
    quantity: 0,
    unit: 'Quintal',
    pricePerUnit: 2000,
  });
  assert.equal(zeroQty.valid, false);

  const overPaid = validateAndComputeTransaction({
    cropName: 'Wheat',
    quantity: 10,
    unit: 'Quintal',
    pricePerUnit: 2000,
    amountReceived: 25000,
  });
  assert.equal(overPaid.valid, false);
});

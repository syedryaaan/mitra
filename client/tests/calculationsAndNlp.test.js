import { describe, it, expect } from 'vitest';
import { computeTransactionTotals, formatINR } from '../src/utils/calculations';
import { parseVoiceInputRuleBased } from '../src/utils/voiceParser';
import { computeLocalAnalytics } from '../src/utils/storage';
import { getDemoTransactions } from '../src/utils/demoData';

describe('Financial calculations & Indian currency formatting', () => {
  it('computes gross, deductions, net, and outstanding amounts with decimals', () => {
    const result = computeTransactionTotals({
      quantity: 12.5,
      pricePerUnit: 2200,
      deductions: [
        { type: 'transport', label: 'Transport Charges', amount: 500 },
        { type: 'mandiFee', label: 'Mandi Fee', amount: 200.5 },
      ],
      paymentStatus: 'Partially Paid',
      amountReceived: 15000,
      manualAmountOverride: true,
    });

    expect(result.grossAmount).toBe(27500);
    expect(result.totalDeductions).toBe(700.5);
    expect(result.netAmount).toBe(26799.5);
    expect(result.amountReceived).toBe(15000);
    expect(result.outstandingAmount).toBe(11799.5);
    expect(result.paymentStatus).toBe('Partially Paid');
  });

  it('formats INR with ₹ and Indian grouping', () => {
    expect(formatINR(43300)).toBe('₹43,300.00');
    expect(formatINR(125000.5)).toBe('₹1,25,000.50');
  });
});

describe('Multilingual Voice NLP Extraction', () => {
  it('extracts Hindi, Telugu, and English crop sales', () => {
    expect(parseVoiceInputRuleBased('Maine 20 quintal gehun becha', 'crop')).toMatchObject({
      ok: true,
      cropName: 'Wheat',
      quantity: 20,
      unit: 'Quintal',
    });

    expect(parseVoiceInputRuleBased('Nenu 10 kilo tamata ammanu', 'crop')).toMatchObject({
      ok: true,
      cropName: 'Tomatoes',
      quantity: 10,
      unit: 'Kg',
    });

    expect(parseVoiceInputRuleBased('I sold 15.5 quintals of rice', 'crop')).toMatchObject({
      ok: true,
      cropName: 'Rice',
      quantity: 15.5,
      unit: 'Quintal',
    });

    // Real Devanagari & Telugu scripts with vowel matras (\p{M})
    expect(parseVoiceInputRuleBased('मैंने बीस क्विंटल गेहूं बेचा', 'crop')).toMatchObject({
      ok: true,
      cropName: 'Wheat',
      quantity: 20,
      unit: 'Quintal',
    });

    expect(parseVoiceInputRuleBased('నేను ఇరవై క్వింటాల్ గోధుమలు అమ్మాను', 'crop')).toMatchObject({
      ok: true,
      cropName: 'Wheat',
      quantity: 20,
      unit: 'Quintal',
    });
  });

  it('extracts selling price, deductions, and payment status in Roman and native scripts', () => {
    expect(parseVoiceInputRuleBased('Do hazaar rupaye prati quintal', 'price')).toMatchObject({
      ok: true,
      pricePerUnit: 2000,
    });

    expect(parseVoiceInputRuleBased('दो हजार दो सौ रुपये', 'price')).toMatchObject({
      ok: true,
      pricePerUnit: 2200,
    });

    expect(parseVoiceInputRuleBased('రెండు వేల రెండు వందలు', 'price')).toMatchObject({
      ok: true,
      pricePerUnit: 2200,
    });

    expect(
      parseVoiceInputRuleBased('500 रुपये ट्रांसपोर्ट और 200 रुपये मंडी चार्ज', 'deductions')
    ).toMatchObject({
      ok: true,
      transportCharge: 500,
      mandiFee: 200,
    });

    expect(parseVoiceInputRuleBased('हाँ पूरा पैसा मिल गया', 'payment')).toMatchObject({
      ok: true,
      paymentStatus: 'Fully Paid',
    });

    expect(parseVoiceInputRuleBased('అవును మొత్తం వచ్చింది', 'payment')).toMatchObject({
      ok: true,
      paymentStatus: 'Fully Paid',
    });

    expect(parseVoiceInputRuleBased('15000 rupaye mile hain (half)', 'payment')).toMatchObject({
      ok: true,
      paymentStatus: 'Partially Paid',
      amountReceived: 15000,
    });
  });
});

describe('Analytics calculations', () => {
  it('aggregates demo transactions accurately and supports date filters', () => {
    const demos = getDemoTransactions();
    const allAnalytics = computeLocalAnalytics(demos, 'all');

    expect(allAnalytics.summary.totalSales).toBe(71500);
    expect(allAnalytics.summary.totalDeductions).toBe(1450);
    expect(allAnalytics.summary.netEarnings).toBe(70050);
    expect(allAnalytics.summary.amountReceived).toBe(58300);
    expect(allAnalytics.summary.pendingPayments).toBe(11750);
    expect(allAnalytics.cropBreakdown).toHaveLength(3);

    const weekAnalytics = computeLocalAnalytics(demos, 'week');
    expect(weekAnalytics.summary.transactionCount).toBe(1);
    expect(weekAnalytics.summary.totalSales).toBe(44000);
  });
});

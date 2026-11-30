import express from 'express';
import { transactionRepo } from '../config/db.js';
import { roundCurrency } from '../utils/calculations.js';

const router = express.Router();

function getRangeStart(period) {
  const now = new Date();
  const start = new Date(now);
  switch (period) {
    case 'week':
      start.setDate(now.getDate() - 7);
      return start;
    case 'month':
      start.setMonth(now.getMonth() - 1);
      return start;
    case '3months':
      start.setMonth(now.getMonth() - 3);
      return start;
    case 'year':
      start.setFullYear(now.getFullYear() - 1);
      return start;
    default:
      return null;
  }
}

// GET /api/analytics
router.get('/', async (req, res, next) => {
  try {
    const { farmerId, period = 'all' } = req.query;
    const rangeStart = getRangeStart(period);

    let transactions = await transactionRepo.list({ farmerId });
    if (rangeStart) {
      transactions = transactions.filter(
        (tx) => new Date(tx.transactionDate).getTime() >= rangeStart.getTime()
      );
    }

    const totals = transactions.reduce(
      (acc, tx) => {
        acc.totalSales += Number(tx.grossAmount) || 0;
        acc.totalDeductions += Number(tx.totalDeductions) || 0;
        acc.netEarnings += Number(tx.netAmount) || 0;
        acc.amountReceived += Number(tx.amountReceived) || 0;
        acc.pendingPayments += Number(tx.outstandingAmount) || 0;
        acc.transactionCount += 1;
        return acc;
      },
      {
        totalSales: 0,
        totalDeductions: 0,
        netEarnings: 0,
        amountReceived: 0,
        pendingPayments: 0,
        transactionCount: 0,
      }
    );

    const monthlyMap = new Map();
    const cropMap = new Map();
    const deductionMap = new Map();
    const quantityByUnit = new Map();

    for (const tx of transactions) {
      const dt = new Date(tx.transactionDate);
      const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, {
          key: monthKey,
          month: monthLabel,
          grossAmount: 0,
          netEarnings: 0,
          deductions: 0,
        });
      }
      const mEntry = monthlyMap.get(monthKey);
      mEntry.grossAmount = roundCurrency(mEntry.grossAmount + (Number(tx.grossAmount) || 0));
      mEntry.netEarnings = roundCurrency(mEntry.netEarnings + (Number(tx.netAmount) || 0));
      mEntry.deductions = roundCurrency(mEntry.deductions + (Number(tx.totalDeductions) || 0));

      const cropKey = tx.cropName || 'Other';
      if (!cropMap.has(cropKey)) {
        cropMap.set(cropKey, {
          cropName: cropKey,
          grossAmount: 0,
          netAmount: 0,
          quantity: 0,
          unit: tx.unit || 'Quintal',
          count: 0,
        });
      }
      const cEntry = cropMap.get(cropKey);
      cEntry.grossAmount = roundCurrency(cEntry.grossAmount + (Number(tx.grossAmount) || 0));
      cEntry.netAmount = roundCurrency(cEntry.netAmount + (Number(tx.netAmount) || 0));
      cEntry.quantity = roundCurrency(cEntry.quantity + (Number(tx.quantity) || 0));
      cEntry.count += 1;

      const unitKey = tx.unit || 'Quintal';
      quantityByUnit.set(unitKey, roundCurrency((quantityByUnit.get(unitKey) || 0) + (Number(tx.quantity) || 0)));

      if (Array.isArray(tx.deductions)) {
        for (const d of tx.deductions) {
          const dKey = d.label || d.type || 'Other';
          deductionMap.set(dKey, roundCurrency((deductionMap.get(dKey) || 0) + (Number(d.amount) || 0)));
        }
      }
    }

    const monthlyEarnings = Array.from(monthlyMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    );
    const cropBreakdown = Array.from(cropMap.values()).sort(
      (a, b) => b.grossAmount - a.grossAmount
    );
    const deductionBreakdown = Array.from(deductionMap.entries()).map(([name, amount]) => ({
      name,
      amount,
    }));
    const quantitySold = Array.from(quantityByUnit.entries()).map(([unit, quantity]) => ({
      unit,
      quantity,
    }));

    return res.json({
      success: true,
      period,
      summary: {
        totalSales: roundCurrency(totals.totalSales),
        totalDeductions: roundCurrency(totals.totalDeductions),
        netEarnings: roundCurrency(totals.netEarnings),
        amountReceived: roundCurrency(totals.amountReceived),
        pendingPayments: roundCurrency(totals.pendingPayments),
        transactionCount: totals.transactionCount,
      },
      monthlyEarnings,
      cropBreakdown,
      deductionBreakdown,
      paymentSplit: [
        { name: 'Received', value: roundCurrency(totals.amountReceived) },
        { name: 'Pending', value: roundCurrency(totals.pendingPayments) },
      ],
      quantitySold,
      hasDemoData: transactions.some((tx) => Boolean(tx.isDemo)),
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

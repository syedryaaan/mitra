import express from 'express';
import { transactionRepo } from '../config/db.js';
import { validateAndComputeTransaction } from '../utils/calculations.js';

const router = express.Router();

function isValidDateParam(val) {
  if (!val) return true;
  const d = new Date(val);
  return !Number.isNaN(d.getTime());
}

// POST /api/transactions
router.post('/', async (req, res, next) => {
  try {
    const result = validateAndComputeTransaction(req.body || {});
    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: result.errors.join(' '),
        errors: result.errors,
      });
    }

    const created = await transactionRepo.create(result.data);
    return res.status(201).json({
      success: true,
      transaction: created,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/transactions
router.get('/', async (req, res, next) => {
  try {
    const { farmerId, cropName, paymentStatus, fromDate, toDate, sort, search, limit, page } = req.query;
    if (!isValidDateParam(fromDate) || !isValidDateParam(toDate)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid fromDate or toDate parameter.',
      });
    }

    const transactions = await transactionRepo.list({
      farmerId,
      cropName,
      paymentStatus,
      fromDate,
      toDate,
      sort,
      search,
      limit,
      page,
    });

    return res.json({
      success: true,
      count: transactions.length,
      transactions,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/transactions/:id
router.get('/:id', async (req, res, next) => {
  try {
    const farmerId = req.query.farmerId ? String(req.query.farmerId).trim() : undefined;
    const transaction = await transactionRepo.findById(req.params.id, farmerId);
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found.',
      });
    }
    return res.json({
      success: true,
      transaction,
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/transactions/:id
router.put('/:id', async (req, res, next) => {
  try {
    const body = req.body || {};
    const scopedFarmerId = body.farmerId ? String(body.farmerId).trim() : undefined;
    const existing = await transactionRepo.findById(req.params.id, scopedFarmerId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found.',
      });
    }

    const merged = { ...existing, ...body, farmerId: existing.farmerId };
    if (
      (body.paymentStatus === 'Fully Paid' || body.paymentStatus === 'Pending') &&
      body.amountReceived === undefined
    ) {
      delete merged.amountReceived;
    }
    const result = validateAndComputeTransaction(merged);
    if (!result.valid) {
      return res.status(400).json({
        success: false,
        message: result.errors.join(' '),
        errors: result.errors,
      });
    }

    const updated = await transactionRepo.update(req.params.id, result.data, existing.farmerId);
    return res.json({
      success: true,
      transaction: updated,
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/transactions/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const farmerId = req.query.farmerId ? String(req.query.farmerId).trim() : undefined;
    const removed = await transactionRepo.remove(req.params.id, farmerId);
    if (!removed) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found.',
      });
    }
    return res.json({
      success: true,
      message: 'Transaction deleted successfully.',
      transaction: removed,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

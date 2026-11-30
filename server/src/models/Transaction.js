import mongoose from 'mongoose';
import { VALID_LANGUAGE_CODES } from '../utils/languages.js';

const deductionItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['transport', 'mandiFee', 'hammali', 'commission', 'other'],
      default: 'other',
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const transactionSchema = new mongoose.Schema(
  {
    farmerId: {
      type: String,
      required: true,
      index: true,
      default: 'default-farmer',
    },
    cropName: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.01, 'Quantity must be greater than zero'],
    },
    unit: {
      type: String,
      enum: ['Quintal', 'Kg', 'Ton', 'Bag'],
      default: 'Quintal',
    },
    pricePerUnit: {
      type: Number,
      required: true,
      min: [0.01, 'Price per unit must be greater than zero'],
    },
    grossAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    deductions: {
      type: [deductionItemSchema],
      default: [],
    },
    totalDeductions: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    netAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountReceived: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    outstandingAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    paymentStatus: {
      type: String,
      enum: ['Fully Paid', 'Partially Paid', 'Pending'],
      default: 'Pending',
    },
    mandiName: {
      type: String,
      trim: true,
      default: 'Local Mandi',
    },
    transactionDate: {
      type: Date,
      default: Date.now,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    languageRecorded: {
      type: String,
      enum: Array.from(VALID_LANGUAGE_CODES),
      default: 'en',
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

transactionSchema.index({ farmerId: 1, transactionDate: -1 });
transactionSchema.index(
  { farmerId: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);

export const Transaction = mongoose.model('Transaction', transactionSchema);

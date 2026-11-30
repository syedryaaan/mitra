import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, MapPin, ChevronRight, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getCropDisplay, getStatusDisplay, getUnitDisplay, t } from '../i18n/translations';
import { formatINR, formatNumberIN } from '../utils/calculations';

const STATUS_BADGE = {
  'Fully Paid': 'bg-green-100 text-green-800 border-green-200',
  'Partially Paid': 'bg-amber-100 text-amber-800 border-amber-200',
  Pending: 'bg-red-100 text-red-800 border-red-200',
};

export function TransactionCard({ transaction, compact = false }) {
  const { language } = useApp();
  const navigate = useNavigate();

  const dateStr = new Date(transaction.transactionDate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div
      onClick={() => navigate(`/transactions/${transaction.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigate(`/transactions/${transaction.id}`);
        }
      }}
      className="bg-white rounded-2xl p-4 shadow-card border border-gray-100 hover:border-[#22C55E]/50 transition cursor-pointer group"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-bold text-[#14532D] truncate">
              {getCropDisplay(transaction.cropName, language)}
            </h3>
            {transaction.isDemo && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF9C3] text-amber-900 border border-[#FACC15]/60">
                <Sparkles className="w-3 h-3" />
                {t(language, 'demoTag')}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-600 mt-0.5 font-medium">
            {formatNumberIN(transaction.quantity)} {getUnitDisplay(transaction.unit, language)} ×{' '}
            {formatINR(transaction.pricePerUnit)}
          </p>
        </div>

        <div className="text-right shrink-0">
          <p className="text-lg font-extrabold text-[#14532D]">
            {formatINR(transaction.netAmount)}
          </p>
          <span
            className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border mt-1 ${
              STATUS_BADGE[transaction.paymentStatus] || STATUS_BADGE.Pending
            }`}
          >
            {getStatusDisplay(transaction.paymentStatus, language)}
          </span>
        </div>
      </div>

      {!compact && (
        <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-3 gap-2 text-xs">
          <div>
            <span className="text-gray-500 block">{t(language, 'grossAmount')}</span>
            <span className="font-bold text-gray-800">{formatINR(transaction.grossAmount)}</span>
          </div>
          <div>
            <span className="text-gray-500 block">{t(language, 'deductions')}</span>
            <span className="font-bold text-rose-700">
              -{formatINR(transaction.totalDeductions)}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">{t(language, 'outstandingAmount')}</span>
            <span className="font-bold text-amber-700">
              {formatINR(transaction.outstandingAmount)}
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-gray-400" />
            {dateStr}
          </span>
          {transaction.mandiName && (
            <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
              <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              {transaction.mandiName}
            </span>
          )}
        </div>
        <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#14532D] transition shrink-0" />
      </div>
    </div>
  );
}

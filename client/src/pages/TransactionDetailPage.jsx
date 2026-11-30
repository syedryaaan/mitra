import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  Edit3,
  Trash2,
  Calendar,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getCropDisplay,
  getStatusDisplay,
  getUnitDisplay,
  t,
} from '../i18n/translations';
import { formatINR, formatNumberIN } from '../utils/calculations';
import { Logo } from '../components/Logo';
import { ManualEntryModal } from '../components/ManualEntryModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function TransactionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    language,
    profile,
    transactions,
    loading,
    editTransaction,
    removeTransaction,
    showToast,
  } = useApp();

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const tx = transactions.find((item) => item.id === id || item._id === id);

  if (loading && !tx) {
    return (
      <div className="bg-white rounded-3xl p-8 text-center shadow-card border border-gray-100 max-w-lg mx-auto">
        <div className="w-8 h-8 border-4 border-[#22C55E] border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  if (!tx) {
    return (
      <div className="bg-white rounded-3xl p-8 text-center shadow-card border border-gray-100 max-w-lg mx-auto">
        <p className="text-base font-bold text-gray-700">
          {t(language, 'transactionNotFound')}
        </p>
        <button
          type="button"
          onClick={() => navigate('/history')}
          className="mt-4 px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold"
        >
          {t(language, 'backToHistory')}
        </button>
      </div>
    );
  }

  const dateStr = new Date(tx.transactionDate).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const handleSaveEdit = async (data) => {
    await editTransaction(tx.id, data);
    setEditing(false);
  };

  const handleDelete = async () => {
    try {
      await removeTransaction(tx.id);
      navigate('/history');
    } catch (err) {
      setConfirmDelete(false);
      showToast(err?.message || 'Failed to delete transaction.', 'error');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <button
          type="button"
          onClick={() => navigate('/history')}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[#14532D] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t(language, 'backToHistory')}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 hover:bg-[#166534]"
          >
            <Printer className="w-4 h-4 text-[#FACC15]" />
            <span>{t(language, 'printReceipt')}</span>
          </button>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs sm:text-sm font-bold text-gray-700 inline-flex items-center gap-1"
          >
            <Edit3 className="w-4 h-4" />
            <span>{t(language, 'edit')}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t(language, 'delete')}</span>
          </button>
        </div>
      </div>

      {/* Receipt Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-card border border-gray-100 print-receipt space-y-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-dashed border-gray-200">
          <div>
            <Logo size={36} showText darkText />
            <p className="text-xs font-bold text-gray-500 mt-1.5 uppercase tracking-wider">
              {t(language, 'receiptTitle')}
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs font-mono font-bold text-gray-500 block">
              #{tx.id}
            </span>
            {tx.isDemo && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF9C3] text-amber-900 border border-[#FACC15]/60 mt-1">
                <Sparkles className="w-3 h-3" />
                {t(language, 'demoTag')}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-[#F8FAF5] rounded-2xl p-4">
          <div>
            <span className="text-xs text-gray-500 block">{t(language, 'farmerName')}</span>
            <span className="font-bold text-[#14532D]">{profile?.name || 'Kisan'}</span>
          </div>
          <div>
            <span className="text-xs text-gray-500 block">{t(language, 'date')}</span>
            <span className="font-semibold inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-gray-400" />
              {dateStr}
            </span>
          </div>
          <div>
            <span className="text-xs text-gray-500 block">{t(language, 'mandiName')}</span>
            <span className="font-semibold inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-gray-400" />
              {tx.mandiName || 'Local Mandi'}
            </span>
          </div>
          <div>
            <span className="text-xs text-gray-500 block">{t(language, 'paymentStatus')}</span>
            <span className="font-bold text-[#14532D]">
              {getStatusDisplay(tx.paymentStatus, language)}
            </span>
          </div>
        </div>

        {/* Line Items */}
        <div className="divide-y divide-gray-100 text-sm">
          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'crop')}</span>
            <span className="font-bold text-[#14532D]">
              {getCropDisplay(tx.cropName, language)}
            </span>
          </div>
          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'quantity')}</span>
            <span className="font-bold">
              {formatNumberIN(tx.quantity)} {getUnitDisplay(tx.unit, language)}
            </span>
          </div>
          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'pricePerUnit')}</span>
            <span className="font-bold">{formatINR(tx.pricePerUnit)}</span>
          </div>
          <div className="py-3 flex justify-between">
            <span className="font-semibold text-gray-700">{t(language, 'grossAmount')}</span>
            <span className="font-extrabold">{formatINR(tx.grossAmount)}</span>
          </div>

          {Array.isArray(tx.deductions) &&
            tx.deductions.map((d, idx) => (
              <div key={idx} className="py-2.5 flex justify-between text-rose-700">
                <span>{d.label}</span>
                <span className="font-semibold">-{formatINR(d.amount)}</span>
              </div>
            ))}

          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'totalDeductions')}</span>
            <span className="font-bold text-rose-700">
              -{formatINR(tx.totalDeductions)}
            </span>
          </div>

          <div className="py-4 px-4 rounded-2xl bg-[#F0FDF4] flex justify-between items-center my-2">
            <span className="text-base font-extrabold text-[#14532D]">
              {t(language, 'netAmount')}
            </span>
            <span className="text-xl font-extrabold text-[#14532D]">
              {formatINR(tx.netAmount)}
            </span>
          </div>

          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'amountReceived')}</span>
            <span className="font-bold text-green-700">
              {formatINR(tx.amountReceived)}
            </span>
          </div>
          <div className="py-3 flex justify-between">
            <span className="text-gray-600">{t(language, 'outstandingAmount')}</span>
            <span className="font-bold text-amber-800">
              {formatINR(tx.outstandingAmount)}
            </span>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 pt-3 border-t border-dashed border-gray-200">
          MandiMitra • {t(language, 'principle')}
        </p>
      </div>

      {editing && (
        <ManualEntryModal
          open
          initialData={tx}
          title={t(language, 'editDetails')}
          submitLabel={t(language, 'saveChanges')}
          onClose={() => setEditing(false)}
          onSave={handleSaveEdit}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={t(language, 'confirmDeleteTitle')}
        message={t(language, 'confirmDeleteMsg')}
        confirmLabel={t(language, 'delete')}
        cancelLabel={t(language, 'cancel')}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

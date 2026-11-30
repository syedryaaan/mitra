import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Filter,
  ArrowUpDown,
  FilePlus2,
  Mic,
  Sprout,
  Edit3,
  Trash2,
  Eye,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getCropDisplay,
  getStatusDisplay,
  getUnitDisplay,
  t,
} from '../i18n/translations';
import { formatINR, formatNumberIN, toLocalDateKey } from '../utils/calculations';
import { ManualEntryModal } from '../components/ManualEntryModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

const STATUS_BADGE = {
  'Fully Paid': 'bg-green-100 text-green-800 border-green-200',
  'Partially Paid': 'bg-amber-100 text-amber-800 border-amber-200',
  Pending: 'bg-red-100 text-red-800 border-red-200',
};

const PAGE_SIZE = 20;

export function HistoryPage() {
  const {
    language,
    transactions,
    loading,
    dataError,
    refreshData,
    addTransaction,
    editTransaction,
    removeTransaction,
    showToast,
  } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [cropFilter, setCropFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [manualOpen, setManualOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, cropFilter, statusFilter, dateFilter, sortOrder]);

  const uniqueCrops = useMemo(() => {
    const set = new Set(transactions.map((tx) => tx.cropName).filter(Boolean));
    return Array.from(set);
  }, [transactions]);

  const filtered = useMemo(() => {
    let list = [...transactions];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (tx) =>
          (tx.cropName || '').toLowerCase().includes(q) ||
          getCropDisplay(tx.cropName, language).toLowerCase().includes(q) ||
          (tx.mandiName || '').toLowerCase().includes(q) ||
          (tx.id || '').toLowerCase().includes(q)
      );
    }
    if (cropFilter !== 'all') {
      list = list.filter((tx) => tx.cropName === cropFilter);
    }
    if (statusFilter !== 'all') {
      list = list.filter((tx) => tx.paymentStatus === statusFilter);
    }
    if (dateFilter) {
      list = list.filter(
        (tx) => toLocalDateKey(tx.transactionDate) === dateFilter
      );
    }
    list.sort((a, b) => {
      const diff =
        new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime();
      return sortOrder === 'oldest' ? diff : -diff;
    });
    return list;
  }, [transactions, search, cropFilter, statusFilter, dateFilter, sortOrder, language]);

  const handleSaveNew = async (data) => {
    await addTransaction(data);
    setManualOpen(false);
    showToast(t(language, 'savedVoiceMsg'));
  };

  const handleSaveEdit = async (data) => {
    if (!editingTx) return;
    await editTransaction(editingTx.id, data);
    setEditingTx(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingTx) return;
    try {
      await removeTransaction(deletingTx.id);
      setDeletingTx(null);
    } catch (err) {
      showToast(err?.message || 'Failed to delete transaction.', 'error');
      setDeletingTx(null);
    }
  };

  const paginated = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  return (
    <div className="space-y-5">
      {dataError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-900"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{dataError}</span>
          </div>
          <button
            type="button"
            onClick={refreshData}
            className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t(language, 'retryRecording')}</span>
          </button>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#14532D]">
            {t(language, 'historyTitle')}
          </h1>
          <p className="text-xs text-gray-500">
            {filtered.length} {t(language, 'recordsCountLabel')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs sm:text-sm font-bold text-[#14532D] inline-flex items-center gap-1.5 hover:bg-gray-50"
          >
            <FilePlus2 className="w-4 h-4 text-[#22C55E]" />
            <span>{t(language, 'manualEntry')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/record')}
            className="px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 hover:bg-[#166534]"
          >
            <Mic className="w-4 h-4 text-[#FACC15]" />
            <span>{t(language, 'navRecord')}</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl p-4 shadow-card border border-gray-100 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(language, 'searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-2.5 py-2 bg-[#F8FAF5]">
            <Filter className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <select
              value={cropFilter}
              onChange={(e) => setCropFilter(e.target.value)}
              className="w-full bg-transparent text-xs font-semibold focus:outline-none"
            >
              <option value="all">{t(language, 'allCrops')}</option>
              {uniqueCrops.map((crop) => (
                <option key={crop} value={crop}>
                  {getCropDisplay(crop, language)}
                </option>
              ))}
            </select>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-gray-200 px-2.5 py-2 bg-[#F8FAF5] text-xs font-semibold focus:outline-none"
          >
            <option value="all">{t(language, 'allStatuses')}</option>
            <option value="Fully Paid">{getStatusDisplay('Fully Paid', language)}</option>
            <option value="Partially Paid">{getStatusDisplay('Partially Paid', language)}</option>
            <option value="Pending">{getStatusDisplay('Pending', language)}</option>
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-gray-200 px-2.5 py-2 bg-[#F8FAF5] text-xs font-semibold focus:outline-none"
          />

          <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-2.5 py-2 bg-[#F8FAF5]">
            <ArrowUpDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full bg-transparent text-xs font-semibold focus:outline-none"
            >
              <option value="newest">{t(language, 'newestFirst')}</option>
              <option value="oldest">{t(language, 'oldestFirst')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Loading / Empty / List */}
      {loading && transactions.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 shadow-card border border-gray-100 text-center">
          <div className="w-8 h-8 border-4 border-[#22C55E] border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 shadow-card border border-gray-100 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F0FDF4] text-[#22C55E] flex items-center justify-center mx-auto mb-3">
            <Sprout className="w-8 h-8" />
          </div>
          <h2 className="text-base font-extrabold text-[#14532D]">
            {t(language, 'noTransactionsYet')}
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            {t(language, 'noTransactionsSub')}
          </p>
          {transactions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCropFilter('all');
                setStatusFilter('all');
                setDateFilter('');
              }}
              className="mt-4 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold"
            >
              {t(language, 'clearFilters')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {paginated.map((tx) => {
            const dateStr = new Date(tx.transactionDate).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });

            return (
              <div
                key={tx.id}
                className="bg-white rounded-2xl p-4 shadow-card border border-gray-100 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-md">
                        {tx.id}
                      </span>
                      <span className="text-xs text-gray-500 font-medium">{dateStr}</span>
                      {tx.isDemo && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF9C3] text-amber-900 border border-[#FACC15]/60">
                          {t(language, 'demoTag')}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-extrabold text-[#14532D] mt-1">
                      {getCropDisplay(tx.cropName, language)} — {formatNumberIN(tx.quantity)}{' '}
                      {getUnitDisplay(tx.unit, language)} @ {formatINR(tx.pricePerUnit)}
                    </h3>
                    <p className="text-xs text-gray-500">{tx.mandiName}</p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-extrabold text-[#14532D]">
                      {formatINR(tx.netAmount)}
                    </p>
                    <span
                      className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border mt-1 ${
                        STATUS_BADGE[tx.paymentStatus] || STATUS_BADGE.Pending
                      }`}
                    >
                      {getStatusDisplay(tx.paymentStatus, language)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs bg-[#F8FAF5] rounded-xl p-2.5">
                  <div>
                    <span className="text-gray-500 block">{t(language, 'grossAmount')}</span>
                    <span className="font-bold">{formatINR(tx.grossAmount)}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block">{t(language, 'deductions')}</span>
                    <span className="font-bold text-rose-700">
                      -{formatINR(tx.totalDeductions)}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 block">{t(language, 'netAmount')}</span>
                    <span className="font-bold text-[#14532D]">{formatINR(tx.netAmount)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/transactions/${tx.id}`)}
                    className="px-3 py-1.5 rounded-xl bg-[#F0FDF4] text-[#14532D] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#DCFCE7]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t(language, 'viewDetails')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTx(tx)}
                    className="px-3 py-1.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-gray-200"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{t(language, 'edit')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingTx(tx)}
                    className="px-3 py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t(language, 'delete')}</span>
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length > paginated.length && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="px-5 py-2.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#14532D] hover:bg-gray-50 shadow-sm"
              >
                Show More ({filtered.length - paginated.length})
              </button>
            </div>
          )}
        </div>
      )}

      <ManualEntryModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSave={handleSaveNew}
      />

      {editingTx && (
        <ManualEntryModal
          open
          initialData={editingTx}
          title={t(language, 'editDetails')}
          submitLabel={t(language, 'saveChanges')}
          onClose={() => setEditingTx(null)}
          onSave={handleSaveEdit}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingTx)}
        title={t(language, 'confirmDeleteTitle')}
        message={t(language, 'confirmDeleteMsg')}
        confirmLabel={t(language, 'delete')}
        cancelLabel={t(language, 'cancel')}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingTx(null)}
      />
    </div>
  );
}

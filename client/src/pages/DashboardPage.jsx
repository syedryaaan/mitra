import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  IndianRupee,
  TrendingDown,
  Wallet,
  Clock,
  ArrowRight,
  FilePlus2,
  BarChart3,
  History,
  Sparkles,
  Sprout,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { getCropDisplay, getUnitDisplay, t } from '../i18n/translations';
import { formatINR, formatNumberIN } from '../utils/calculations';
import { computeLocalAnalytics } from '../utils/storage';
import { TransactionCard } from '../components/TransactionCard';
import { ManualEntryModal } from '../components/ManualEntryModal';

export function DashboardPage() {
  const {
    language,
    transactions,
    loading,
    dataError,
    refreshData,
    addTransaction,
    loadSampleDemoRecords,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [manualOpen, setManualOpen] = useState(false);

  const analytics = useMemo(
    () => computeLocalAnalytics(transactions, 'all'),
    [transactions]
  );

  const recentTxs = transactions.slice(0, 3);

  const handleManualSave = async (data) => {
    await addTransaction(data);
    setManualOpen(false);
    showToast(t(language, 'savedVoiceMsg'));
  };

  const statCards = [
    {
      label: t(language, 'totalSales'),
      value: formatINR(analytics.summary.totalSales),
      icon: IndianRupee,
      bg: 'bg-[#F0FDF4]',
      iconColor: 'text-[#14532D]',
      valueColor: 'text-[#14532D]',
    },
    {
      label: t(language, 'totalDeductions'),
      value: formatINR(analytics.summary.totalDeductions),
      icon: TrendingDown,
      bg: 'bg-rose-50',
      iconColor: 'text-rose-700',
      valueColor: 'text-rose-700',
    },
    {
      label: t(language, 'netEarnings'),
      value: formatINR(analytics.summary.netEarnings),
      icon: Wallet,
      bg: 'bg-[#DCFCE7]',
      iconColor: 'text-[#166534]',
      valueColor: 'text-[#14532D]',
    },
    {
      label: t(language, 'pendingPayments'),
      value: formatINR(analytics.summary.pendingPayments),
      icon: Clock,
      bg: 'bg-amber-50',
      iconColor: 'text-amber-700',
      valueColor: 'text-amber-800',
    },
  ];

  return (
    <div className="space-y-6">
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

      {/* Primary Voice CTA Card */}
      <section className="bg-white rounded-3xl p-6 shadow-card border border-gray-100 text-center">
        <div className="max-w-md mx-auto flex flex-col items-center">
          <button
            type="button"
            onClick={() => navigate('/record')}
            className="relative group focus:outline-none"
          >
            <span className="absolute inset-0 rounded-full bg-[#22C55E]/30 animate-pulse-ring" />
            <div className="relative flex items-center justify-center gap-3 px-8 py-5 rounded-full bg-[#22C55E] hover:bg-[#16A34A] active:scale-[0.98] text-white font-extrabold text-lg sm:text-xl shadow-mic-glow transition">
              <div className="w-10 h-10 rounded-full bg-[#14532D] text-[#FACC15] flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <span>{t(language, 'recordNewSale')}</span>
            </div>
          </button>

          <p className="text-sm font-medium text-gray-600 mt-4">
            {t(language, 'tapAndSpeak')}
          </p>
        </div>

        {/* Quick Actions Row */}
        <div className="mt-6 pt-5 border-t border-gray-100">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
            {t(language, 'quickActions')}
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[#F8FAF5] hover:bg-[#F0FDF4] border border-gray-200 text-xs sm:text-sm font-bold text-[#14532D] transition"
            >
              <FilePlus2 className="w-4 h-4 text-[#22C55E]" />
              <span>{t(language, 'manualEntry')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[#F8FAF5] hover:bg-[#F0FDF4] border border-gray-200 text-xs sm:text-sm font-bold text-[#14532D] transition"
            >
              <History className="w-4 h-4 text-[#14532D]" />
              <span>{t(language, 'navHistory')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[#F8FAF5] hover:bg-[#F0FDF4] border border-gray-200 text-xs sm:text-sm font-bold text-[#14532D] transition"
            >
              <BarChart3 className="w-4 h-4 text-amber-600" />
              <span>{t(language, 'navReports')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Overview Stat Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl p-4 shadow-card border border-gray-100"
            >
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-gray-500">
                  {card.label}
                </span>
                <div
                  className={`w-8 h-8 rounded-xl ${card.bg} ${card.iconColor} flex items-center justify-center`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className={`text-xl sm:text-2xl font-extrabold ${card.valueColor}`}>
                {card.value}
              </p>
            </div>
          );
        })}
      </section>

      {/* Loading OR Empty State OR Charts + Recent Transactions */}
      {loading && transactions.length === 0 ? (
        <section className="bg-white rounded-3xl p-8 shadow-card border border-gray-100 text-center">
          <div className="w-8 h-8 border-4 border-[#22C55E] border-t-transparent rounded-full animate-spin mx-auto" />
        </section>
      ) : transactions.length === 0 ? (
        <section className="bg-white rounded-3xl p-8 shadow-card border border-gray-100 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F0FDF4] text-[#22C55E] flex items-center justify-center mx-auto mb-3">
            <Sprout className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-extrabold text-[#14532D]">
            {t(language, 'noTransactionsYet')}
          </h2>
          <p className="text-sm text-gray-600 max-w-sm mx-auto mt-1">
            {t(language, 'noTransactionsSub')}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/record')}
              className="px-5 py-3 rounded-2xl bg-[#14532D] text-white font-bold text-sm hover:bg-[#166534] transition"
            >
              {t(language, 'recordNewSale')}
            </button>
            <button
              type="button"
              onClick={loadSampleDemoRecords}
              className="px-5 py-3 rounded-2xl bg-[#FEF9C3] text-[#14532D] border border-[#FACC15] font-bold text-sm inline-flex items-center gap-1.5 hover:bg-[#FEF08A] transition"
            >
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>{t(language, 'loadDemoData')}</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Charts Row: Monthly Earnings + Crop-wise Sales */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-extrabold text-[#14532D]">
                  {t(language, 'monthlyEarnings')}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/reports')}
                  className="text-xs font-bold text-[#166534] hover:underline inline-flex items-center gap-1"
                >
                  <span>{t(language, 'navReports')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-52 w-full min-w-0">
                <ResponsiveContainer width="100%" height={208} minWidth={100}>
                  <BarChart data={analytics.monthlyEarnings}>
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} width={52} />
                    <Tooltip
                      formatter={(val) => formatINR(val)}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    />
                    <Bar
                      dataKey="netEarnings"
                      name={t(language, 'netEarnings')}
                      fill="#22C55E"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <h2 className="text-base font-extrabold text-[#14532D] mb-4">
                {t(language, 'cropWiseSales')}
              </h2>
              <div className="space-y-3">
                {analytics.cropBreakdown.map((crop) => {
                  const pct =
                    analytics.summary.totalSales > 0
                      ? Math.round((crop.grossAmount / analytics.summary.totalSales) * 100)
                      : 0;
                  return (
                    <div key={crop.cropName} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-gray-800">
                          {getCropDisplay(crop.cropName, language)}
                        </span>
                        <span className="font-bold text-[#14532D]">
                          {formatINR(crop.netAmount)}{' '}
                          <span className="text-xs font-medium text-gray-500">
                            ({formatNumberIN(crop.quantity)} {getUnitDisplay(crop.unit, language)})
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#22C55E] rounded-full transition-all"
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Recent Transactions */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#14532D]">
                {t(language, 'recentTransactions')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/history')}
                className="inline-flex items-center gap-1 text-sm font-bold text-[#166534] hover:underline"
              >
                <span>{t(language, 'viewAllTransactions')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recentTxs.map((tx) => (
                <TransactionCard key={tx.id} transaction={tx} compact />
              ))}
            </div>
          </section>
        </>
      )}

      <ManualEntryModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSave={handleManualSave}
      />
    </div>
  );
}

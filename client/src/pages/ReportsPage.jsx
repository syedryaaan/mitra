import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Sparkles, Sprout, AlertTriangle, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getCropDisplay, getUnitDisplay, t } from '../i18n/translations';
import { formatINR, formatNumberIN } from '../utils/calculations';
import { computeLocalAnalytics } from '../utils/storage';

const CROP_COLORS = ['#14532D', '#22C55E', '#FACC15', '#16A34A', '#84CC16', '#0D9488'];
const PAYMENT_COLORS = ['#22C55E', '#F59E0B'];

export function ReportsPage() {
  const { language, transactions, dataError, refreshData } = useApp();
  const [period, setPeriod] = useState('all');

  const analytics = useMemo(
    () => computeLocalAnalytics(transactions, period),
    [transactions, period]
  );

  const periodTabs = [
    { id: 'week', label: t(language, 'week') },
    { id: 'month', label: t(language, 'month') },
    { id: '3months', label: t(language, 'threeMonths') },
    { id: 'year', label: t(language, 'year') },
    { id: 'all', label: t(language, 'allTime') },
  ];

  const cropChartData = analytics.cropBreakdown.map((item) => ({
    ...item,
    displayName: getCropDisplay(item.cropName, language),
  }));

  const paymentChartData = [
    { name: t(language, 'received'), value: analytics.summary.amountReceived },
    { name: t(language, 'pending'), value: analytics.summary.pendingPayments },
  ].filter((d) => d.value > 0);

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
      {/* Header & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#14532D]">
            {t(language, 'reportsTitle')}
          </h1>
          {analytics.hasDemoData && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-[#FEF9C3] px-2.5 py-0.5 rounded-full border border-[#FACC15]/60 mt-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              {t(language, 'demoBannerText')}
            </span>
          )}
        </div>
      </div>

      {/* Period Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {periodTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPeriod(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              period === tab.id
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {analytics.summary.transactionCount === 0 ? (
        <div className="bg-white rounded-3xl p-8 shadow-card border border-gray-100 text-center">
          <Sprout className="w-10 h-10 text-[#22C55E] mx-auto mb-2" />
          <h2 className="text-base font-extrabold text-[#14532D]">
            {t(language, 'noTransactionsYet')}
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            {t(language, 'noTransactionsSub')}
          </p>
        </div>
      ) : (
        <>
          {/* Summary Totals */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl p-4 shadow-card border border-gray-100">
              <span className="text-xs font-bold text-gray-500">
                {t(language, 'totalSales')}
              </span>
              <p className="text-xl font-extrabold text-[#14532D] mt-1">
                {formatINR(analytics.summary.totalSales)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-card border border-gray-100">
              <span className="text-xs font-bold text-gray-500">
                {t(language, 'netEarnings')}
              </span>
              <p className="text-xl font-extrabold text-[#16A34A] mt-1">
                {formatINR(analytics.summary.netEarnings)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-card border border-gray-100">
              <span className="text-xs font-bold text-gray-500">
                {t(language, 'totalDeductions')}
              </span>
              <p className="text-xl font-extrabold text-rose-700 mt-1">
                {formatINR(analytics.summary.totalDeductions)}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow-card border border-gray-100">
              <span className="text-xs font-bold text-gray-500">
                {t(language, 'totalQuantitySold')}
              </span>
              <div className="mt-1 space-y-0.5">
                {analytics.quantitySold.map((q) => (
                  <p key={q.unit} className="text-base font-extrabold text-[#14532D]">
                    {formatNumberIN(q.quantity)} {getUnitDisplay(q.unit, language)}
                  </p>
                ))}
              </div>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Monthly Earnings Chart */}
            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <h2 className="text-base font-extrabold text-[#14532D] mb-4">
                {t(language, 'monthlyEarnings')}
              </h2>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height={256} minWidth={100}>
                  <BarChart data={analytics.monthlyEarnings}>
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} width={56} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend />
                    <Bar
                      dataKey="grossAmount"
                      name={t(language, 'grossAmount')}
                      fill="#14532D"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="netEarnings"
                      name={t(language, 'netEarnings')}
                      fill="#22C55E"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 2. Crop-wise Sales Breakdown */}
            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <h2 className="text-base font-extrabold text-[#14532D] mb-4">
                {t(language, 'cropWiseSales')}
              </h2>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height={256} minWidth={100}>
                  <PieChart>
                    <Pie
                      data={cropChartData}
                      dataKey="grossAmount"
                      nameKey="displayName"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label={({ displayName }) => displayName}
                    >
                      {cropChartData.map((entry, idx) => (
                        <Cell
                          key={entry.cropName}
                          fill={CROP_COLORS[idx % CROP_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatINR(val)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 3. Total Deductions Chart */}
            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <h2 className="text-base font-extrabold text-[#14532D] mb-4">
                {t(language, 'deductionsBreakdown')}
              </h2>
              {analytics.deductionBreakdown.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-sm text-gray-500">
                  {t(language, 'noDeductionsRecorded')}
                </div>
              ) : (
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={240} minWidth={100}>
                    <BarChart data={analytics.deductionBreakdown} layout="vertical">
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => formatINR(val)} />
                      <Bar dataKey="amount" fill="#E11D48" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* 4. Payment Received vs Pending */}
            <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100">
              <h2 className="text-base font-extrabold text-[#14532D] mb-4">
                {t(language, 'paymentReceivedVsPending')}
              </h2>
              {paymentChartData.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-sm text-gray-500">
                  {t(language, 'noTransactionsYet')}
                </div>
              ) : (
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={240} minWidth={100}>
                    <PieChart>
                      <Pie
                        data={paymentChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={78}
                      >
                        {paymentChartData.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={PAYMENT_COLORS[idx % PAYMENT_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => formatINR(val)} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

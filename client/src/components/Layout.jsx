import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  Mic,
  History,
  BarChart3,
  User,
  Bell,
  Globe,
  WifiOff,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t, getCropDisplay } from '../i18n/translations';
import { formatINR } from '../utils/calculations';
import { Logo } from './Logo';

export function Layout({ children }) {
  const {
    language,
    selectLanguage,
    profile,
    demoMode,
    exitDemoMode,
    transactions,
    isOnline,
  } = useApp();
  const navigate = useNavigate();
  const [showNotifs, setShowNotifs] = useState(false);

  const pendingTxs = transactions.filter((tx) => tx.outstandingAmount > 0);

  const navItems = [
    { to: '/dashboard', label: t(language, 'navHome'), icon: Home },
    { to: '/record', label: t(language, 'navRecord'), icon: Mic, primary: true },
    { to: '/history', label: t(language, 'navHistory'), icon: History },
    { to: '/reports', label: t(language, 'navReports'), icon: BarChart3 },
    { to: '/profile', label: t(language, 'navProfile'), icon: User },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF5] text-[#1F2937] pb-24 md:pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-[#14532D] text-white shadow-md no-print">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="text-left focus:outline-none"
            >
              <Logo size={36} showText />
            </button>
            <div className="hidden sm:block border-l border-white/20 pl-3 truncate">
              <p className="text-xs text-green-200">{t(language, 'greetingPrefix')},</p>
              <p className="text-sm font-bold truncate">
                {profile?.name || 'Kisan'}
              </p>
            </div>
          </div>

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                      isActive
                        ? 'bg-[#22C55E] text-[#14532D]'
                        : 'text-green-100 hover:bg-white/10'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Right Controls: Language, Notifications, Profile */}
          <div className="flex items-center gap-2">
            <div className="relative flex items-center bg-white/10 rounded-xl px-2 py-1.5 border border-white/15">
              <Globe className="w-4 h-4 text-[#FACC15] mr-1 shrink-0" />
              <select
                aria-label={t(language, 'preferredLanguage')}
                value={language}
                onChange={(e) => selectLanguage(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-white focus:outline-none cursor-pointer pr-1"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="text-gray-900">
                    {l.nativeName}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifs((v) => !v)}
                aria-label={t(language, 'notifications')}
                className="relative p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
              >
                <Bell className="w-5 h-5" />
                {pendingTxs.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FACC15] text-[#14532D] text-[10px] font-bold flex items-center justify-center">
                    {pendingTxs.length}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-72 bg-white text-[#1F2937] rounded-2xl shadow-xl border border-gray-100 p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <span className="font-bold text-sm">
                      {t(language, 'notifications')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifs(false)}
                      className="text-xs text-gray-500 hover:text-gray-800"
                    >
                      ✕
                    </button>
                  </div>
                  {pendingTxs.length === 0 ? (
                    <p className="text-xs text-gray-500 py-3">
                      {t(language, 'noNotifications')}
                    </p>
                  ) : (
                    <div className="divide-y divide-gray-100 max-h-60 overflow-y-auto">
                      {pendingTxs.map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => {
                            setShowNotifs(false);
                            navigate(`/transactions/${tx.id}`);
                          }}
                          className="w-full text-left py-2.5 hover:bg-[#F8FAF5] rounded-lg px-1.5 transition"
                        >
                          <p className="text-xs font-bold text-[#14532D]">
                            {t(language, 'pendingAlertTitle')}
                          </p>
                          <p className="text-xs text-gray-600 mt-0.5">
                            {getCropDisplay(tx.cropName, language)} •{' '}
                            <span className="font-semibold text-amber-700">
                              {formatINR(tx.outstandingAmount)}
                            </span>
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label={t(language, 'navProfile')}
              className="w-9 h-9 rounded-xl bg-[#22C55E] text-[#14532D] font-extrabold text-sm flex items-center justify-center shadow-sm hover:bg-[#4ADE80] transition shrink-0"
            >
              {(profile?.name || 'K').charAt(0).toUpperCase()}
            </button>
          </div>
        </div>

        {/* Mobile Greeting Bar */}
        <div className="sm:hidden px-4 pb-2.5 flex items-center justify-between text-xs text-green-100">
          <span>
            {t(language, 'greetingPrefix')},{' '}
            <strong className="text-white">{profile?.name || 'Kisan'}</strong>
          </span>
          {profile?.district && (
            <span className="text-green-200 truncate max-w-[160px]">
              {profile.district}
            </span>
          )}
        </div>
      </header>

      {/* Status Banners */}
      {!isOnline && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-900 flex items-center justify-center gap-2 no-print">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t(language, 'offlineNotice')}</span>
        </div>
      )}

      {demoMode && (
        <div className="bg-[#FEF9C3] border-b border-[#FACC15]/50 px-4 py-2 text-xs text-[#14532D] no-print">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>{t(language, 'demoModeActive')}:</strong>{' '}
                {t(language, 'demoBannerText')}
              </span>
            </div>
            <button
              type="button"
              onClick={exitDemoMode}
              className="text-xs font-bold underline hover:text-green-950"
            >
              {t(language, 'exitDemo')}
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5">{children}</main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] no-print"
      >
        <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-1 py-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            if (item.primary) {
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="flex flex-col items-center justify-center -mt-5"
                >
                  {({ isActive }) => (
                    <>
                      <div
                        className={`w-14 h-14 p-3 rounded-full shadow-lg flex items-center justify-center border-4 border-[#F8FAF5] transition ${
                          isActive
                            ? 'bg-[#14532D] text-[#FACC15]'
                            : 'bg-[#22C55E] text-white'
                        }`}
                      >
                        <Icon className="w-6 h-6" />
                      </div>
                      <span className="text-[11px] font-bold text-[#14532D] mt-0.5 leading-tight text-center">
                        {item.label}
                      </span>
                    </>
                  )}
                </NavLink>
              );
            }
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center py-1 rounded-xl transition ${
                    isActive
                      ? 'text-[#14532D] font-bold'
                      : 'text-gray-500 font-medium hover:text-[#14532D]'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] mt-0.5 leading-tight text-center">
                  {item.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

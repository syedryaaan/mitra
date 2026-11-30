import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { Toast } from './components/Toast';
import { LanguageSelectPage } from './pages/LanguageSelectPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { VoiceRecordPage } from './pages/VoiceRecordPage';
import { HistoryPage } from './pages/HistoryPage';
import { TransactionDetailPage } from './pages/TransactionDetailPage';
import { ReportsPage } from './pages/ReportsPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';

function AppRoutes() {
  const { hasSelectedLanguage, onboarded } = useApp();

  const homeRedirect = !hasSelectedLanguage
    ? '/language'
    : !onboarded
    ? '/onboarding'
    : '/dashboard';

  return (
    <Routes>
      <Route path="/language" element={<LanguageSelectPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/login" element={<Navigate to="/onboarding" replace />} />
      <Route
        path="/dashboard"
        element={
          <Layout>
            <DashboardPage />
          </Layout>
        }
      />
      <Route
        path="/record"
        element={<VoiceAssistantPage />}
      />
      <Route
        path="/assistant"
        element={<VoiceAssistantPage />}
      />
      <Route
        path="/record-guided"
        element={
          <Layout>
            <VoiceRecordPage />
          </Layout>
        }
      />
      <Route
        path="/history"
        element={
          <Layout>
            <HistoryPage />
          </Layout>
        }
      />
      <Route
        path="/transactions/:id"
        element={
          <Layout>
            <TransactionDetailPage />
          </Layout>
        }
      />
      <Route
        path="/reports"
        element={
          <Layout>
            <ReportsPage />
          </Layout>
        }
      />
      <Route
        path="/profile"
        element={
          <Layout>
            <ProfileSettingsPage />
          </Layout>
        }
      />
      <Route path="/" element={<Navigate to={homeRedirect} replace />} />
      <Route path="*" element={<Navigate to={homeRedirect} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <AppProvider>
          <Toast />
          <AppRoutes />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

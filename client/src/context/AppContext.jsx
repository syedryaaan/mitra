import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  checkBackendHealth,
  createTransactionRecord,
  deleteTransactionRecord,
  fetchTransactions,
  loadLocalSettings,
  readDemoTransactions,
  saveDemoModePref,
  saveLanguagePref,
  saveProfilePref,
  saveTtsPref,
  saveTtsRatePref,
  saveTtsVoicePref,
  saveAutoDetectLangPref,
  saveWakeWordPref,
  updateTransactionRecord,
  writeDemoTransactions,
  writeLocalTransactions,
} from '../utils/storage';
import { DEMO_FARMER_PROFILE, getDemoTransactions } from '../utils/demoData';
import { t } from '../i18n/translations';

const AppContext = createContext(null);

const DEFAULT_PROFILE = {
  farmerId: 'default-farmer',
  name: '',
  state: '',
  district: '',
  village: '',
  preferredCrop: '',
  defaultMandi: 'Local Mandi',
  defaultUnit: 'Quintal',
};

export function AppProvider({ children }) {
  const initial = loadLocalSettings();

  const [language, setLanguageState] = useState(initial.language || 'en');
  const [hasSelectedLanguage, setHasSelectedLanguage] = useState(Boolean(initial.language));
  const [onboarded, setOnboarded] = useState(initial.onboarded);
  const [demoMode, setDemoMode] = useState(initial.demoMode);
  const [ttsEnabled, setTtsEnabledState] = useState(initial.ttsEnabled);
  const [ttsRate, setTtsRateState] = useState(initial.ttsRate);
  const [ttsVoiceURI, setTtsVoiceURIState] = useState(initial.ttsVoiceURI);
  const [autoDetectLanguage, setAutoDetectLanguageState] = useState(initial.autoDetectLanguage);
  const [wakeWordEnabled, setWakeWordEnabledState] = useState(initial.wakeWordEnabled);
  const [profile, setProfileState] = useState(initial.profile || DEFAULT_PROFILE);

  const [realTransactions, setRealTransactions] = useState([]);
  const [demoTransactions, setDemoTransactions] = useState(() =>
    initial.demoMode ? readDemoTransactions() : []
  );
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState(null);
  const [backendStatus, setBackendStatus] = useState({ online: false, healthy: true, database: 'local' });
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const refreshData = useCallback(async () => {
    setLoading(true);
    setDataError(null);
    try {
      const health = await checkBackendHealth();
      setBackendStatus(health);

      const farmerId =
        profile?.farmerId && profile.farmerId !== 'demo-farmer'
          ? profile.farmerId
          : 'default-farmer';
      const res = await fetchTransactions(farmerId);
      if (res.error) {
        setDataError(res.error);
      }
      setRealTransactions(res.transactions.filter((tx) => !tx.isDemo));

      if (demoMode) {
        const existingDemo = readDemoTransactions();
        if (existingDemo.length > 0) {
          setDemoTransactions(existingDemo);
        } else {
          const demos = getDemoTransactions();
          writeDemoTransactions(demos);
          setDemoTransactions(demos);
        }
      } else {
        setDemoTransactions([]);
      }
    } catch (err) {
      setDataError(err?.message || 'Unable to load records right now.');
    } finally {
      setLoading(false);
    }
  }, [demoMode, profile?.farmerId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const transactions = useMemo(() => {
    if (!demoMode) return realTransactions;
    return [...realTransactions, ...demoTransactions].sort(
      (a, b) =>
        new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
    );
  }, [demoMode, realTransactions, demoTransactions]);

  const selectLanguage = useCallback((lang) => {
    setLanguageState(lang);
    setHasSelectedLanguage(true);
    saveLanguagePref(lang);
  }, []);

  const completeOnboarding = useCallback((newProfile) => {
    const merged = {
      farmerId:
        newProfile.farmerId && newProfile.farmerId !== 'demo-farmer'
          ? newProfile.farmerId
          : `farmer-${Date.now().toString(36)}`,
      name: newProfile.name?.trim() || 'Kisan',
      state: newProfile.state?.trim() || '',
      district: newProfile.district?.trim() || '',
      village: newProfile.village?.trim() || '',
      preferredCrop: newProfile.preferredCrop?.trim() || '',
      defaultMandi:
        newProfile.defaultMandi?.trim() ||
        (newProfile.district ? `${newProfile.district} Mandi` : 'Local Mandi'),
      defaultUnit: newProfile.defaultUnit || 'Quintal',
    };
    setProfileState(merged);
    setOnboarded(true);
    setDemoMode(false);
    setDemoTransactions([]);
    writeDemoTransactions([]);
    saveDemoModePref(false);
    saveProfilePref(merged);
  }, []);

  const updateProfile = useCallback(
    (updated) => {
      const merged = {
        ...profile,
        ...updated,
        farmerId:
          profile?.farmerId && profile.farmerId !== 'demo-farmer'
            ? profile.farmerId
            : 'default-farmer',
      };
      setProfileState(merged);
      saveProfilePref(merged);
      showToast(t(language, 'profileSaved'));
    },
    [profile, language, showToast]
  );

  const toggleTts = useCallback((enabled) => {
    setTtsEnabledState(enabled);
    saveTtsPref(enabled);
  }, []);

  const updateTtsRate = useCallback((rate) => {
    setTtsRateState(rate);
    saveTtsRatePref(rate);
  }, []);

  const updateTtsVoiceURI = useCallback((uri) => {
    setTtsVoiceURIState(uri);
    saveTtsVoicePref(uri);
  }, []);

  const updateAutoDetectLanguage = useCallback((enabled) => {
    setAutoDetectLanguageState(Boolean(enabled));
    saveAutoDetectLangPref(enabled);
  }, []);

  const toggleWakeWord = useCallback((enabled) => {
    setWakeWordEnabledState(Boolean(enabled));
    saveWakeWordPref(enabled);
  }, []);

  const activateDemoMode = useCallback(
    (preferredLang) => {
      const langToUse = preferredLang || language || 'en';
      if (preferredLang) {
        setLanguageState(preferredLang);
        setHasSelectedLanguage(true);
        saveLanguagePref(preferredLang);
      }
      setDemoMode(true);
      setOnboarded(true);
      saveDemoModePref(true);

      // Preserve user's real profile if they already entered one; otherwise display demo profile
      if (!profile?.name) {
        const demoDisplayProfile = {
          ...DEMO_FARMER_PROFILE,
          farmerId: 'default-farmer',
        };
        setProfileState(demoDisplayProfile);
        saveProfilePref(demoDisplayProfile);
      }

      const demos = getDemoTransactions();
      writeDemoTransactions(demos);
      setDemoTransactions(demos);
      showToast(t(langToUse, 'demoModeActive'), 'info');
    },
    [language, profile?.name, showToast]
  );

  const exitDemoMode = useCallback(() => {
    setDemoMode(false);
    saveDemoModePref(false);
    writeDemoTransactions([]);
    setDemoTransactions([]);
  }, []);

  const addTransaction = useCallback(
    async (payload) => {
      const realFarmerId =
        profile?.farmerId && profile.farmerId !== 'demo-farmer'
          ? profile.farmerId
          : 'default-farmer';
      const enriched = {
        ...payload,
        farmerId: realFarmerId,
        mandiName: payload.mandiName || profile?.defaultMandi || 'Local Mandi',
        languageRecorded: language,
        isDemo: false,
      };
      const { transaction } = await createTransactionRecord(enriched);
      setRealTransactions((prev) => [transaction, ...prev]);
      return transaction;
    },
    [profile, language]
  );

  const editTransaction = useCallback(
    async (id, payload) => {
      const { transaction } = await updateTransactionRecord(id, payload);
      if (transaction) {
        if (String(id).startsWith('DEMO-')) {
          setDemoTransactions((prev) =>
            prev.map((item) => (item.id === id || item._id === id ? transaction : item))
          );
        } else {
          setRealTransactions((prev) =>
            prev.map((item) => (item.id === id || item._id === id ? transaction : item))
          );
        }
        showToast(t(language, 'txUpdated'));
      }
      return transaction;
    },
    [language, showToast]
  );

  const removeTransaction = useCallback(
    async (id) => {
      await deleteTransactionRecord(id);
      if (String(id).startsWith('DEMO-')) {
        setDemoTransactions((prev) =>
          prev.filter((item) => item.id !== id && item._id !== id)
        );
      } else {
        setRealTransactions((prev) =>
          prev.filter((item) => item.id !== id && item._id !== id)
        );
      }
      showToast(t(language, 'txDeleted'), 'info');
    },
    [language, showToast]
  );

  const clearAllLocalData = useCallback(async () => {
    // Remove persisted real records from backend as well so refresh does not restore them
    await Promise.allSettled(
      realTransactions.map((tx) => deleteTransactionRecord(tx.id || tx._id))
    );
    writeLocalTransactions([]);
    writeDemoTransactions([]);
    setRealTransactions([]);
    setDemoTransactions([]);
    setDemoMode(false);
    saveDemoModePref(false);
    showToast(t(language, 'txDeleted'), 'info');
  }, [realTransactions, language, showToast]);

  const loadSampleDemoRecords = useCallback(() => {
    const demos = getDemoTransactions();
    writeDemoTransactions(demos);
    setDemoTransactions(demos);
    setDemoMode(true);
    saveDemoModePref(true);
    showToast(t(language, 'demoModeActive'), 'info');
  }, [language, showToast]);

  const syncAssistantAction = useCallback(
    async (action, executedResult) => {
      if (!action) return null;
      if (action.type === 'SAVE_TRANSACTION') {
        if (executedResult?.transaction) {
          const tx = executedResult.transaction;
          setRealTransactions((prev) => [tx, ...prev.filter((x) => x.id !== tx.id)]);
          showToast(t(language, 'savedVoiceMsg'));
          return tx;
        }
        const saved = await addTransaction(action.payload);
        showToast(t(language, 'savedVoiceMsg'));
        return saved;
      }
      if (action.type === 'UPDATE_TRANSACTION') {
        if (executedResult?.transaction) {
          const tx = executedResult.transaction;
          setRealTransactions((prev) =>
            prev.map((item) => (item.id === tx.id || item._id === tx._id ? tx : item))
          );
          showToast(t(language, 'txUpdated'));
          return tx;
        }
        return editTransaction(action.id, action.updates);
      }
      if (action.type === 'DELETE_TRANSACTION') {
        if (executedResult?.id) {
          const id = executedResult.id;
          if (String(id).startsWith('DEMO-')) {
            setDemoTransactions((prev) => prev.filter((item) => item.id !== id && item._id !== id));
          } else {
            setRealTransactions((prev) => prev.filter((item) => item.id !== id && item._id !== id));
          }
          showToast(t(language, 'txDeleted'), 'info');
          return true;
        }
        return removeTransaction(action.id);
      }
      return null;
    },
    [addTransaction, editTransaction, removeTransaction, language, showToast]
  );

  return (
    <AppContext.Provider
      value={{
        language,
        hasSelectedLanguage,
        selectLanguage,
        onboarded,
        completeOnboarding,
        profile,
        updateProfile,
        demoMode,
        activateDemoMode,
        exitDemoMode,
        ttsEnabled,
        toggleTts,
        ttsRate,
        updateTtsRate,
        ttsVoiceURI,
        updateTtsVoiceURI,
        autoDetectLanguage,
        updateAutoDetectLanguage,
        wakeWordEnabled,
        toggleWakeWord,
        transactions,
        loading,
        dataError,
        backendStatus,
        isOnline,
        toast,
        showToast,
        addTransaction,
        editTransaction,
        removeTransaction,
        clearAllLocalData,
        loadSampleDemoRecords,
        syncAssistantAction,
        refreshData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

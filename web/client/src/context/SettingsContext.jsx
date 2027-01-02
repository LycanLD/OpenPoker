import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { translate } from '../i18n';

const STORAGE_KEY = 'openpoker_settings_v1';

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  const browserLanguage =
    typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  return {
    language: saved.language === 'vi' || saved.language === 'en' ? saved.language : browserLanguage,
    sound: saved.sound !== false,
    fourColorDeck: Boolean(saved.fourColorDeck),
    reduceMotion: Boolean(saved.reduceMotion),
  };
}

const SettingsContext = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(loadSettings);

  const update = useCallback((patch) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setLanguage = useCallback((language) => update({ language }), [update]);

  const value = useMemo(
    () => ({
      ...settings,
      setLanguage,
      update,
      t: (key, vars) => translate(settings.language, key, vars),
    }),
    [settings, setLanguage, update]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}

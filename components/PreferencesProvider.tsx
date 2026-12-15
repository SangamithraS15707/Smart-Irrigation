"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { apiRequest, clearToken, getToken, type TranslationBatchResponse } from "../lib/api";
import { dashboardCopy } from "../lib/dashboard-copy";

type Theme = "system" | "light" | "dark";

type Preferences = {
  language: string;
  setLanguage: (language: string) => void;
  translate: (text: string) => string;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

const PreferencesContext = createContext<Preferences | null>(null);
type ToastKind = "success" | "error";
type ToastMessage = { id: number; message: string; kind: ToastKind };
const ToastContext = createContext<((message: string, kind?: ToastKind) => void) | null>(null);
const Mascot = dynamic(() => import("./Mascot"), { ssr: false });
const preferenceEvent = "smartfarm-preferences-change";
const translationCachePrefix = "smartfarm-dashboard-translations-v1-";

function isTranslationRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object"
    && value !== null
    && Object.values(value).every((item) => typeof item === "string");
}

function subscribeToPreferences(onChange: () => void) {
  window.addEventListener(preferenceEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(preferenceEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSavedLanguage() {
  return window.localStorage.getItem("smartfarm-language") || "English";
}

function getServerLanguage() {
  return "English";
}

function getTranslationLanguageCode(language: string) {
  return language === "Hindi" ? "hi-IN" : language === "Kannada" ? "kn-IN" : null;
}

function getSavedTranslationsSnapshot() {
  const targetLanguageCode = getTranslationLanguageCode(getSavedLanguage());
  return targetLanguageCode
    ? window.localStorage.getItem(`${translationCachePrefix}${targetLanguageCode}`) || ""
    : "";
}

function getServerTranslationsSnapshot() {
  return "";
}

function getSavedTheme(): Theme {
  const savedTheme = window.localStorage.getItem("smartfarm-theme");
  return savedTheme === "light" || savedTheme === "dark" ? savedTheme : "system";
}

function getServerTheme(): Theme {
  return "system";
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const language = useSyncExternalStore(subscribeToPreferences, getSavedLanguage, getServerLanguage);
  const theme = useSyncExternalStore(subscribeToPreferences, getSavedTheme, getServerTheme);
  const translationsSnapshot = useSyncExternalStore(
    subscribeToPreferences,
    getSavedTranslationsSnapshot,
    getServerTranslationsSnapshot,
  );
  const translatedTexts = useMemo(() => {
    if (!translationsSnapshot) return {};
    try {
      const parsed: unknown = JSON.parse(translationsSnapshot);
      return isTranslationRecord(parsed) ? parsed : {};
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return {};
    }
  }, [translationsSnapshot]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextToastId = useRef(0);

  useEffect(() => {
    if (theme === "system") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.dataset.theme = theme;
    }
    document.documentElement.lang = language === "Hindi" ? "hi" : language === "Kannada" ? "kn" : "en";
  }, [language, theme]);

  const setLanguage = useCallback((nextLanguage: string) => {
    window.localStorage.setItem("smartfarm-language", nextLanguage);
    window.dispatchEvent(new Event(preferenceEvent));
  }, []);

  const notify = useCallback((message: string, kind: ToastKind = "success") => {
    const id = ++nextToastId.current;
    setToasts((current) => [...current, { id, message, kind }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3800);
  }, []);

  useEffect(() => {
    const targetLanguageCode = getTranslationLanguageCode(language);
    if (
      !targetLanguageCode
      || !getToken()
      || dashboardCopy.every((text) => translatedTexts[text]?.trim())
    ) return;

    let active = true;
    const cacheKey = `${translationCachePrefix}${targetLanguageCode}`;

    async function loadTranslations() {
      try {
        const missingCopy = dashboardCopy.filter((text) => !translatedTexts[text]?.trim());
        const batches: Record<string, string>[] = [];
        for (let index = 0; index < missingCopy.length; index += 60) {
          batches.push(
            Object.fromEntries(
              missingCopy.slice(index, index + 60).map((text) => [text, text]),
            ),
          );
        }
        const translationsToCache = { ...translatedTexts };
        for (const texts of batches) {
          const response = await apiRequest<TranslationBatchResponse>("/translate/batch", {
            method: "POST",
            body: JSON.stringify({ target_language_code: targetLanguageCode, texts }),
          });
          if (!active) return;
          Object.assign(translationsToCache, response.translated_texts);
          window.localStorage.setItem(cacheKey, JSON.stringify(translationsToCache));
        }
        if (!dashboardCopy.every((text) => translationsToCache[text]?.trim())) {
          throw new Error("The translation service returned incomplete dashboard copy.");
        }
        if (!active) return;
        window.dispatchEvent(new Event(preferenceEvent));
      } catch (error) {
        if (!active) return;
        if (
          error instanceof Error
          && /authentication required|invalid or expired token|farmer account not found/i.test(error.message)
        ) {
          clearToken();
          router.replace("/login");
          return;
        }
        notify(
          error instanceof Error
            ? `Translation unavailable. Showing English. ${error.message}`
            : "Translation unavailable. Showing English.",
          "error",
        );
      }
    }

    void loadTranslations();
    return () => {
      active = false;
    };
  }, [language, notify, router, translatedTexts]);

  const translate = useCallback((text: string) => {
    if (!getTranslationLanguageCode(language)) return text;
    return translatedTexts[text] || text;
  }, [language, translatedTexts]);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toggleTheme = useCallback(() => {
    const currentTheme = theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
      : theme;
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    window.localStorage.setItem("smartfarm-theme", nextTheme);
    window.dispatchEvent(new Event(preferenceEvent));
  }, [theme]);

  const setTheme = useCallback((nextTheme: Theme) => {
    if (nextTheme === "system") {
      window.localStorage.removeItem("smartfarm-theme");
    } else {
      window.localStorage.setItem("smartfarm-theme", nextTheme);
    }
    window.dispatchEvent(new Event(preferenceEvent));
  }, []);

  const value = useMemo(
    () => ({ language, setLanguage, translate, theme, setTheme, toggleTheme }),
    [language, setLanguage, translate, theme, setTheme, toggleTheme],
  );

  return (
    <PreferencesContext.Provider value={value}>
      <ToastContext.Provider value={notify}>
        {children}
        <div className="toast-viewport" aria-live="polite" aria-label="Notifications">
          <AnimatePresence initial={false}>
            {toasts.map((toast) => (
              <motion.div
                key={toast.id}
                className={`app-toast app-toast--${toast.kind}`}
                role={toast.kind === "error" ? "alert" : "status"}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 360, damping: 28 }}
              >
                {toast.kind === "success" && <Mascot size={48} mood="dance" once key={toast.id} />}
                <span>{toast.message}</span>
                <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification">×</button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastContext.Provider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) {
    throw new Error("usePreferences must be used within PreferencesProvider");
  }
  return preferences;
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) {
    throw new Error("useToast must be used within PreferencesProvider");
  }
  return notify;
}

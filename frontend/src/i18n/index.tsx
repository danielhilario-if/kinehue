import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import en from "./en";
import es from "./es";
import pt, { type Dict } from "./pt";

export type Lang = "pt" | "en" | "es";
export const LANGS: { code: Lang; label: string; short: string; html: string }[] = [
  { code: "pt", label: "Português (Brasil)", short: "PT", html: "pt-BR" },
  { code: "en", label: "English", short: "EN", html: "en" },
  { code: "es", label: "Español", short: "ES", html: "es" },
];
const DICTS: Record<Lang, Dict> = { pt, en, es };
const KEY = "kinehue:lang";

export type TKey = keyof Dict;
export type T = (key: TKey, vars?: Record<string, string | number>) => string;

function initialLang(): Lang {
  const saved = localStorage.getItem(KEY);
  if (saved === "pt" || saved === "en" || saved === "es") return saved;
  const nav = navigator.language.toLowerCase();
  return nav.startsWith("es") ? "es" : nav.startsWith("en") ? "en" : "pt";
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: T; locale: string } | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l);
    setLangState(l);
  }, []);
  const locale = LANGS.find((l) => l.code === lang)!.html;
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const t = useCallback<T>((key, vars) => {
    let s = DICTS[lang][key] ?? pt[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang, t, locale }), [lang, setLang, t, locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useI18n fora do I18nProvider");
  return c;
}

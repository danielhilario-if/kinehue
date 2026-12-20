import { LogoMark, Wordmark } from "./Logo";
import { useState } from "react";
import { api } from "../api";
import type { User } from "../types";
import { LANGS, useI18n } from "../i18n";

export default function AuthPage({ hasUsers, onLogged, notice }: { hasUsers: boolean; onLogged: (u: User) => void; notice?: string }) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">(hasUsers ? "login" : "register");
  const [info, setInfo] = useState<string | null>(notice ?? null);
  const [form, setForm] = useState({ username: "", password: "", password2: "", first_name: "", last_name: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t, lang, setLang } = useI18n();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === "forgot") {
      setBusy(true);
      try {
        const r = await api.requestReset(form.username);
        setInfo(r.smtp ? t("auth.sentSmtp") : t("auth.sentConsole"));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "register" && form.password !== form.password2) {
      setError(t("auth.mismatch"));
      return;
    }
    setBusy(true);
    try {
      const r = mode === "login"
        ? await api.login(form.username, form.password)
        : await api.register({ username: form.username, password: form.password, first_name: form.first_name, last_name: form.last_name, email: form.email });
      if (r.user) onLogged(r.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand"><LogoMark size={34} /> <Wordmark /></div>
        <p className="muted">{t("app.tagline")}</p>
        {mode === "forgot" ? (
          <>
            <h3>{t("auth.forgotTitle")}</h3>
            <p className="hint">{t("auth.forgotHelp")}</p>
            <label>{t("auth.identifier")}<input value={form.username} onChange={set("username")} autoComplete="username" required autoFocus /></label>
            {info && <div className="form-ok">{info}</div>}
            {error && <div className="form-error">{error}</div>}
            <button className="primary big" disabled={busy}>{busy ? t("auth.wait") : t("auth.sendLink")}</button>
            <button type="button" className="link" onClick={() => { setMode("login"); setInfo(null); setError(null); }}>← {t("auth.back")}</button>
          </>
        ) : (<>
        <div className="seg">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>{t("auth.login")}</button>
          <button type="button" className={mode === "register" ? "on" : ""} onClick={() => setMode("register")}>{t("auth.register")}</button>
        </div>
        {mode === "register" && (
          <>
            <div className="row2">
              <label>{t("profile.firstName")}<input value={form.first_name} onChange={set("first_name")} autoComplete="given-name" /></label>
              <label>{t("profile.lastName")}<input value={form.last_name} onChange={set("last_name")} autoComplete="family-name" /></label>
            </div>
            <label>{t("auth.email")}<input type="email" value={form.email} onChange={set("email")} autoComplete="email" /></label>
          </>
        )}
        <label>{t("auth.username")}<input value={form.username} onChange={set("username")} autoComplete="username" required autoFocus /></label>
        <label>{t("auth.password")}<input type="password" value={form.password} onChange={set("password")}
          autoComplete={mode === "login" ? "current-password" : "new-password"} required /></label>
        {mode === "register" && (
          <label>{t("auth.password2")}<input type="password" value={form.password2} onChange={set("password2")} autoComplete="new-password" required /></label>
        )}
        {mode === "register" && <p className="hint">{t("auth.passwordHint")}</p>}
        {info && <div className="form-ok">{info}</div>}
        {error && <div className="form-error">{error}</div>}
        <button className="primary big" disabled={busy}>{busy ? t("auth.wait") : mode === "login" ? t("auth.login") : t("auth.register")}</button>
        {mode === "login" && (
          <button type="button" className="link" onClick={() => { setMode("forgot"); setInfo(null); setError(null); }}>{t("auth.forgot")}</button>
        )}
        </>)}
        <p className="hint">{t("auth.local")}</p>
        <div className="auth-langs">
          {LANGS.map((l) => (
            <button type="button" key={l.code} className={`link ${l.code === lang ? "on" : ""}`} onClick={() => setLang(l.code)}>
              {l.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}

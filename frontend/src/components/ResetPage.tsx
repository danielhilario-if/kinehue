import { LogoMark, Wordmark } from "./Logo";
import { useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";

/** Página aberta pelo link de "Esqueci minha senha" (#reset/<uid>/<token>). */
export default function ResetPage({ uid, token, onDone }: { uid: string; token: string; onDone: (msg: string) => void }) {
  const { t } = useI18n();
  const [pw, setPw] = useState({ password: "", password2: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.password !== pw.password2) return setError(t("auth.mismatch"));
    setBusy(true);
    setError(null);
    try {
      await api.confirmReset(uid, token, pw.password);
      onDone(t("auth.resetDone"));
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
        <h3>{t("auth.resetTitle")}</h3>
        <label>{t("auth.newPassword")}<input type="password" value={pw.password} autoFocus required autoComplete="new-password"
          onChange={(e) => setPw({ ...pw, password: e.target.value })} /></label>
        <label>{t("auth.password2")}<input type="password" value={pw.password2} required autoComplete="new-password"
          onChange={(e) => setPw({ ...pw, password2: e.target.value })} /></label>
        <p className="hint">{t("auth.passwordHint")}</p>
        {error && <div className="form-error">{error}</div>}
        <button className="primary big" disabled={busy}>{busy ? t("auth.wait") : t("auth.save")}</button>
        <button type="button" className="link" onClick={() => onDone("")}>← {t("auth.back")}</button>
      </form>
    </div>
  );
}

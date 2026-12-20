import { useRef, useState } from "react";
import { api, type ProfilePatch } from "../api";
import { useI18n } from "../i18n";
import { ACCENTS } from "../theme";
import type { User } from "../types";
import Avatar from "./Avatar";

const SYMBOLS = ["🔬", "🧪", "🦾", "✋", "🦴", "🧠", "📐", "🎯", "📹", "🩺", "⚕️", "🏃", "🤖", "⭐", "🌱", "🐢"];

function Msg({ ok, text }: { ok: boolean; text: string | null }) {
  if (!text) return null;
  return <div className={ok ? "form-ok" : "form-error"}>{text}</div>;
}

export default function ProfilePage({ user, onUser }: { user: User; onUser: (u: User) => void }) {
  const { t, locale } = useI18n();
  const photo = useRef<HTMLInputElement>(null);
  const [avatarMsg, setAvatarMsg] = useState<{ ok: boolean; text: string | null }>({ ok: true, text: null });
  const [data, setData] = useState({
    first_name: user.first_name, middle_name: user.middle_name, last_name: user.last_name,
    email: user.email, institution: user.institution,
  });
  const [dataMsg, setDataMsg] = useState<{ ok: boolean; text: string | null }>({ ok: true, text: null });
  const [pw, setPw] = useState({ current: "", password: "", password2: "" });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string | null }>({ ok: true, text: null });
  const [busy, setBusy] = useState(false);

  async function patchAvatar(d: ProfilePatch) {
    try {
      onUser((await api.updateProfile(d)).user);
      setAvatarMsg({ ok: true, text: null });
    } catch (e) {
      setAvatarMsg({ ok: false, text: (e as Error).message });
    }
  }

  async function upload(file: File) {
    setBusy(true);
    try {
      onUser((await api.uploadAvatar(file)).user);
      setAvatarMsg({ ok: true, text: null });
    } catch (e) {
      setAvatarMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
      if (photo.current) photo.current.value = "";
    }
  }

  async function saveData(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onUser((await api.updateProfile(data)).user);
      setDataMsg({ ok: true, text: t("profile.saved") });
    } catch (err) {
      setDataMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.password !== pw.password2) return setPwMsg({ ok: false, text: t("auth.mismatch") });
    setBusy(true);
    try {
      await api.changePassword(pw.current, pw.password);
      setPw({ current: "", password: "", password2: "" });
      setPwMsg({ ok: true, text: t("profile.passwordChanged") });
    } catch (err) {
      setPwMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const kind = user.avatar.kind;
  const hasPhoto = !!user.avatar.url;
  return (
    <div className="page profile">
      <section className="panel profile-hero">
        <Avatar user={user} size={88} />
        <div>
          <h2>{user.name || user.username}</h2>
          <div className="muted">@{user.username}{user.institution ? ` · ${user.institution}` : ""}</div>
          <div className="muted">{t("profile.memberSince", { date: new Date(user.date_joined).toLocaleDateString(locale, { dateStyle: "long" }) })}</div>
        </div>
      </section>

      <section className="panel">
        <h3>{t("profile.avatar")}</h3>
        <p className="muted">{t("profile.avatarHelp")}</p>
        <div className="seg narrow-seg">
          <button className={kind === "initials" ? "on" : ""} onClick={() => patchAvatar({ avatar_kind: "initials" })}>{t("profile.initials")}</button>
          <button className={kind === "emoji" ? "on" : ""}
            onClick={() => patchAvatar({ avatar_kind: "emoji", avatar_emoji: user.avatar.emoji || SYMBOLS[0] })}>{t("profile.symbol")}</button>
          <button className={kind === "image" ? "on" : ""}
            onClick={() => (hasPhoto ? patchAvatar({ avatar_kind: "image" }) : photo.current?.click())}>{t("profile.photo")}</button>
        </div>

        {kind === "emoji" && (
          <div className="symbols">
            {SYMBOLS.map((s) => (
              <button key={s} className={`symbol ${user.avatar.emoji === s ? "on" : ""}`} onClick={() => patchAvatar({ avatar_emoji: s })}>{s}</button>
            ))}
          </div>
        )}
        {kind !== "image" && (
          <>
            <h4>{t("profile.color")}</h4>
            <div className="swatches">
              {ACCENTS.map((a) => (
                <button key={a.value} className={`sw ${user.avatar.color === a.value ? "on" : ""}`} style={{ background: a.value }}
                  title={a.name} onClick={() => patchAvatar({ avatar_color: a.value })} />
              ))}
              <input type="color" value={user.avatar.color || "#e5484d"} onChange={(e) => patchAvatar({ avatar_color: e.target.value })} />
              {user.avatar.color && <button className="link" onClick={() => patchAvatar({ avatar_color: "" })}>↺</button>}
            </div>
          </>
        )}
        <div className="row">
          <button disabled={busy} onClick={() => photo.current?.click()}>{hasPhoto ? t("profile.changePhoto") : t("profile.uploadPhoto")}</button>
          {hasPhoto && (
            <button className="ghost danger" disabled={busy}
              onClick={async () => onUser((await api.deleteAvatar()).user)}>{t("profile.removePhoto")}</button>
          )}
        </div>
        <p className="hint">{t("profile.photoHint")}</p>
        <input ref={photo} type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Msg {...avatarMsg} />
      </section>

      <form className="panel form" onSubmit={saveData}>
        <h3>{t("profile.data")}</h3>
        <div className="grid3">
          <label>{t("profile.firstName")}<input value={data.first_name} onChange={(e) => setData({ ...data, first_name: e.target.value })} autoComplete="given-name" /></label>
          <label><span>{t("profile.middleName")} <span className="opt">({t("profile.optional")})</span></span>
            <input value={data.middle_name} onChange={(e) => setData({ ...data, middle_name: e.target.value })} autoComplete="additional-name" /></label>
          <label>{t("profile.lastName")}<input value={data.last_name} onChange={(e) => setData({ ...data, last_name: e.target.value })} autoComplete="family-name" /></label>
        </div>
        <div className="grid2">
          <label>{t("profile.email")}<input type="email" value={data.email} onChange={(e) => setData({ ...data, email: e.target.value })} autoComplete="email" />
            <span className="hint">{data.email ? t("profile.emailHint") : t("profile.noEmail")}</span></label>
          <label>{t("profile.institution")}<input value={data.institution} onChange={(e) => setData({ ...data, institution: e.target.value })} autoComplete="organization" /></label>
        </div>
        <div className="grid3">
          <label>{t("profile.username")}<input value={user.username} disabled />
            <span className="hint">{t("profile.usernameHint")}</span></label>
        </div>
        <Msg {...dataMsg} />
        <div><button className="primary" disabled={busy}>{t("profile.save")}</button></div>
      </form>

      <form className="panel form" onSubmit={savePassword}>
        <h3>{t("profile.password")}</h3>
        <input type="text" autoComplete="username" value={user.username} hidden readOnly />
        <label>{t("profile.current")}<input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required /></label>
        <label>{t("profile.new")}<input type="password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" required /></label>
        <label>{t("profile.confirm")}<input type="password" value={pw.password2} onChange={(e) => setPw({ ...pw, password2: e.target.value })} autoComplete="new-password" required /></label>
        <p className="hint">{t("auth.passwordHint")}</p>
        <Msg {...pwMsg} />
        <div><button className="primary" disabled={busy}>{t("profile.password")}</button></div>
      </form>
    </div>
  );
}

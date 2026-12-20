import { Info, LogOut, Moon, Pipette, Sun, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCENTS, type Theme } from "../theme";
import { LANGS, useI18n } from "../i18n";
import type { User } from "../types";
import Avatar from "./Avatar";

interface Props {
  title: ReactNode;
  theme: Theme;
  onTheme: (t: Theme) => void;
  user: User;
  onLogout: () => void;
  onNavigate: (path: string) => void;
  collapsed: boolean;
  onToggleSidebar: () => void;
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return { open, setOpen, ref };
}

export default function Header({ title, theme, onTheme, user, onLogout, onNavigate, collapsed, onToggleSidebar }: Props) {
  const menu = usePopover();
  const language = usePopover();
  const { t, lang, setLang } = useI18n();
  const accentNames: Record<string, Record<string, string>> = {
    pt: {}, en: { Vermelho: "Red", Azul: "Blue", Verde: "Green", Roxo: "Purple", Laranja: "Orange", Rosa: "Pink" },
    es: { Vermelho: "Rojo", Azul: "Azul", Verde: "Verde", Roxo: "Morado", Laranja: "Naranja", Rosa: "Rosa" },
  };

  return (
    <header className="header">
      <button className="icon burger" onClick={onToggleSidebar} aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
        title={collapsed ? t("nav.expand") : t("nav.collapse")} aria-expanded={!collapsed}>
        <span /><span /><span />
      </button>
      {typeof title === "string" ? <h1>{title}</h1> : title}
      <span className="spacer" />
      <div className="pop" ref={language.ref}>
        <button className="lang" title={t("header.language")} onClick={() => language.setOpen(!language.open)}>
          <span aria-hidden>🌐</span> {LANGS.find((l) => l.code === lang)!.short}
        </button>
        {language.open && (
          <div className="popover">
            <h4>{t("header.language")}</h4>
            {LANGS.map((l) => (
              <button key={l.code} className={`menu-item ${l.code === lang ? "on" : ""}`}
                onClick={() => { setLang(l.code); language.setOpen(false); }}>
                <span className="lang-code">{l.short}</span> {l.label} {l.code === lang && <span className="check">✓</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pop" ref={menu.ref}>
        <button className={`user ${user.last_name ? "" : "only-avatar"}`} title={user.name} onClick={() => menu.setOpen(!menu.open)}>
          <Avatar user={user} />
          {user.last_name && <span className="uname">{user.last_name}</span>}
        </button>
        {menu.open && (
          <div className="popover right user-menu">
            <div className="user-card">
              <Avatar user={user} size={44} />
              <div>
                <strong>{user.name || user.username}</strong>
                <span className="muted">@{user.username}{user.email ? ` · ${user.email}` : ""}</span>
              </div>
            </div>
            <hr />
            <button className="menu-item" onClick={() => { menu.setOpen(false); onNavigate("perfil"); }}>
              <span className="lang-code"><UserRound size={16} /></span> {t("nav.profile")}
            </button>
            <button className="menu-item" onClick={() => { menu.setOpen(false); onNavigate("sobre"); }}>
              <span className="lang-code"><Info size={16} /></span> {t("nav.about")}
            </button>
            <hr />
            <div className="appearance">
              <h4>{t("header.appearance")}</h4>
              <div className="seg">
                <button className={theme.mode === "light" ? "on" : ""} onClick={() => onTheme({ ...theme, mode: "light" })}><Sun size={14} /> {t("header.lightShort")}</button>
                <button className={theme.mode === "dark" ? "on" : ""} onClick={() => onTheme({ ...theme, mode: "dark" })}><Moon size={14} /> {t("header.darkShort")}</button>
              </div>
              <h4>{t("header.accent")}</h4>
              <div className="swatches">
                {ACCENTS.map((a) => (
                  <button key={a.value} className={`sw ${theme.accent === a.value ? "on" : ""}`} title={accentNames[lang][a.name] ?? a.name}
                    style={{ background: a.value }} onClick={() => onTheme({ ...theme, accent: a.value })} />
                ))}
                <label className="sw custom" title={t("header.otherColor")} style={{ background: theme.accent }}>
                  <Pipette size={14} />
                  <input type="color" value={theme.accent} onChange={(e) => onTheme({ ...theme, accent: e.target.value })} />
                </label>
              </div>
            </div>
            <hr />
            <button className="ghost full" onClick={onLogout}><LogOut size={15} /> {t("header.logout")}</button>
          </div>
        )}
      </div>
    </header>
  );
}

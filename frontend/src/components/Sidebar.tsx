import { LogoMark, Wordmark } from "./Logo";
import { Activity, CircleHelp, DraftingCompass, Clapperboard, FolderPlus, Folders, Info, UserRound, type LucideIcon } from "lucide-react";
import { useI18n, type TKey } from "../i18n";
import Clock from "./Clock";

// Ícones: Lucide (lucide.dev, licença ISC)
export const ITEMS: { key: string; label: TKey; icon: LucideIcon }[] = [
  { key: "upload", label: "nav.upload", icon: FolderPlus },
  { key: "videos", label: "nav.videos", icon: Folders },
  { key: "processamentos", label: "nav.jobs", icon: Activity },
  { key: "exemplos", label: "nav.examples", icon: Clapperboard },
  { key: "angulos", label: "nav.angles", icon: DraftingCompass },
  { key: "ajuda", label: "nav.help", icon: CircleHelp },
  { key: "sobre", label: "nav.about", icon: Info },
];

/** Ícone de cada página (o mesmo do menu lateral), usado também no título da página. */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  ...Object.fromEntries(ITEMS.map((it) => [it.key, it.icon])),
  perfil: UserRound,
};

export default function Sidebar({ active, onNavigate, running, collapsed }: {
  active: string; onNavigate: (k: string) => void; running: number; collapsed: boolean;
}) {
  const { t } = useI18n();
  return (
    <nav className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="side-brand"><LogoMark size={30} /> <span className="brand-text"><Wordmark /></span></div>
      {ITEMS.map((it) => (
        <button key={it.key} className={`nav ${active === it.key ? "on" : ""}`} onClick={() => onNavigate(it.key)}
          title={collapsed ? t(it.label) : undefined}>
          <span className="nav-icon"><it.icon size={19} strokeWidth={1.9} aria-hidden /></span>
          <span className="nav-label">{t(it.label)}</span>
          {it.key === "processamentos" && running > 0 && <span className="badge">{running}</span>}
        </button>
      ))}
      <span className="spacer" />
      <Clock compact={collapsed} />
    </nav>
  );
}

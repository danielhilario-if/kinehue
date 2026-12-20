import { LogoMark, Wordmark } from "./Logo";
import { useI18n } from "../i18n";

// Versão: volta a aparecer aqui quando a versão final for definida (Daniel decide o número).
export const VERSION = "0.5.1";

const COLLABORATORS = [
  "Caio Tonus Ribeiro",
  "Caroline Araújo Marquez Valentini de Queiroz",
  "Eduardo de Moura Neto",
  "Júlia Tannús de Souza",
];

export default function AboutPage() {
  const { t } = useI18n();
  return (
    <div className="page about">
      <section className="panel about-hero">
        <LogoMark size={64} />
        <div>
          <h2><Wordmark /></h2>
        </div>
      </section>
      <p className="lead">{t("about.lead")}</p>

      <section className="panel">
        <h3>{t("about.developedBy")}</h3>
        <div className="credit">
          <strong>Daniel Hilário da Silva</strong>
          <span className="muted">Instituto Federal Goiano (IF Goiano), Campus Catalão</span>
          <a href="mailto:daniel.hilario@ifgoiano.edu.br">daniel.hilario@ifgoiano.edu.br</a>
        </div>
        <p>{t("about.origin")}</p>
        <h4>{t("about.collaborators")}</h4>
        <ul className="collaborators">
          {COLLABORATORS.map((n) => <li key={n}>{n}</li>)}
        </ul>
        <span className="muted">{t("about.collabAffil")}</span>
      </section>

      <section className="panel">
        <h3>{t("about.how")}</h3>
        <p>{t("about.howText")}</p>
        <h4>{t("about.stack")}</h4>
        <div className="tags">
          {["Python", "OpenCV", "NumPy", "ffmpeg", "Django", "Django REST framework", "React", "TypeScript", "Vite", "Docker"].map((s) => (
            <span key={s} className="tag">{s}</span>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>{t("about.privacy")}</h3>
        <p>{t("about.privacyText")}</p>
      </section>

    </div>
  );
}

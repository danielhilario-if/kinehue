import { LogoMark, Wordmark } from "./Logo";
import { useI18n } from "../i18n";

// Versão: volta a aparecer aqui quando a versão final for definida (Daniel decide o número).
export const VERSION = "0.5.1";

const COLLABORATORS: { name: string; ppgeb?: boolean; ifgoiano?: string }[] = [
  { name: "Caio Tonus Ribeiro", ppgeb: true },
  { name: "Júlia Tannús de Souza", ppgeb: true },
  { name: "Leandro Rodrigues da Silva Souza", ifgoiano: "Rio Verde" },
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
        <div className="collaborators">
          {COLLABORATORS.map((c) => (
            <div key={c.name} className="credit">
              <strong>{c.name}</strong>
              {c.ppgeb && <span className="muted">{t("about.collabAffil")}</span>}
              {c.ifgoiano && <span className="muted">Instituto Federal Goiano (IF Goiano), Campus {c.ifgoiano}</span>}
            </div>
          ))}
        </div>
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

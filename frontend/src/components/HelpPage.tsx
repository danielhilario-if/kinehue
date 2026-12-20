import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { HELP, type Illustration } from "../i18n/help";

/** Imagens da ajuda: capturas reais do app com destaques numerados (uma por idioma) e,
 * onde a imagem não tem texto da interface, uma versão comum aos três idiomas. */
const COMMON: Illustration[] = ["kinovea", "tips"];
const imageFor = (lang: string, id: Illustration) =>
  COMMON.includes(id) ? `/help/common/${id}.webp` : `/help/${lang}/${id}.webp`;

export default function HelpPage() {
  const { t, lang } = useI18n();
  const cards = HELP[lang];
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : Math.min(cards.length - 1, i + 1)));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, cards.length]);

  const card = open !== null ? cards[open] : null;
  return (
    <div className="page faq-page">
      <div className="faq-grid">
        {cards.map((c, i) => (
          <button key={c.id} className="faq-card" onClick={() => setOpen(i)}>
            <img className="illus" src={imageFor(lang, c.id)} alt="" loading="lazy" />
            <span className="faq-text">
              <strong>{c.title}</strong>
              <span className="muted">{c.summary}</span>
            </span>
          </button>
        ))}
      </div>

      {card && open !== null && (
        <div className="modal-back" onClick={() => setOpen(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <span className="modal-kicker">? {t("help.title")}</span>
              <span className="muted">{open + 1} / {cards.length}</span>
              <span className="spacer" />
              <button className="icon ghost" onClick={() => setOpen(null)} title={t("help.close")} aria-label={t("help.close")}>✕</button>
            </header>
            <div className="modal-scroll" key={open}>
              <img className="modal-img" src={imageFor(lang, card.id)} alt="" />
              <div className="modal-body">
                <h2 id="help-title">{card.title}</h2>
                <p className="muted">{card.summary}</p>
                {card.legend && (
                  <div className="legend-box">
                    <h4>{t("help.inImage")}</h4>
                    <ol className="legend-list">
                      {card.legend.map((l, i) => <li key={i}><span className="num">{i + 1}</span>{l}</li>)}
                    </ol>
                  </div>
                )}
                <ol className="faq-steps">
                  {card.steps.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
                {card.tip && <div className="tip"><span aria-hidden>💡</span> {card.tip}</div>}
              </div>
            </div>
            <footer className="modal-foot">
              <button className="ghost" disabled={open === 0} onClick={() => setOpen(open - 1)}>← {t("help.prev")}</button>
              <div className="dots">
                {cards.map((c, i) => (
                  <button key={c.id} className={`dot-btn ${i === open ? "on" : ""}`} onClick={() => setOpen(i)} aria-label={c.title} title={c.title} />
                ))}
              </div>
              <button className="ghost" disabled={open === cards.length - 1} onClick={() => setOpen(open + 1)}>{t("help.next")} →</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

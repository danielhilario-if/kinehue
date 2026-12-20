import ZoomBox from "./ZoomBox";
import { Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { Job, VideoInfo } from "../types";
import PlayerBar, { usePlayer } from "./PlayerBar";

function useModalKeys(onClose: () => void) {
  useEffect(() => {
    document.body.dataset.viewer = "1";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { delete document.body.dataset.viewer; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
}

/** Cabeçalho comum: status, nome do arquivo e taxa de detecção por área. */
function ResultHead({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useI18n();
  const rates = job.result
    ? Object.entries(job.result.detection_rate).map(([k, r]) => `${k}: ${(r * 100).toFixed(1)}%`).join(" · ")
    : "";
  return (
    <header className="modal-head">
      <span className={`status ${job.status}`}>{t(`jobs.${job.status}` as "jobs.done")}</span>
      <span className="viewer-title" title={rates ? t("editor.detectedIn", { rates }) : undefined}>
        <strong className="viewer-name">{job.output_name}.mp4</strong>
        {rates && <span className="muted small"> · {t("editor.detectedIn", { rates })}</span>}
      </span>
      <button type="button" className="icon ghost" onClick={onClose} aria-label={t("help.close")}>✕</button>
    </header>
  );
}

/** Janela com o vídeo PROCESSADO (marcadores já desenhados), com os mesmos controles do editor. */
export function ResultViewer({ job, onClose, actions }: { job: Job; onClose: () => void; actions?: ReactNode }) {
  const { t } = useI18n();
  const r = job.result!;
  const info: VideoInfo = {
    id: job.id, name: `${job.output_name}.mp4`, project: "", width: 0, height: 0,
    fps: r.fps, frame_count: r.frames, duration: r.frames / (r.fps || 1), created_at: job.created_at,
  };
  const [frame, setFrame] = useState(0);
  const player = usePlayer(info, setFrame, setFrame,
    { src: api.playUrl(job.id), fallbackSrc: api.playUrl(job.id, true), modal: true });
  const box = useRef<HTMLDivElement>(null);
  useModalKeys(onClose);
  const [aspect, setAspect] = useState<number | undefined>();

  // O player cria o <video> fora da tela; aqui ele é mostrado dentro da janela.
  useEffect(() => {
    const v = player.el;
    if (!v || !box.current) return;
    v.style.cssText = "display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000";
    box.current.appendChild(v);
    const read = () => { if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight); };
    read();
    v.addEventListener("loadedmetadata", read);
    return () => v.removeEventListener("loadedmetadata", read);
  }, [player.el]);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="viewer" role="dialog" aria-label={t("jobs.viewTitle")} onClick={(e) => e.stopPropagation()}>
        <ResultHead job={job} onClose={onClose} />
        <ZoomBox className="viewer-stage" innerRef={box} onClick={player.toggle} dragPans modal aspect={aspect} />
        <div className="viewer-foot">
          <PlayerBar player={player} video={info} frame={frame} showLive={false} onSeek={(f) => setFrame(f)} />
          <div className="row viewer-actions">{actions}</div>
          {r.warning && <p className="hint">⚠ {r.warning}</p>}
        </div>
      </div>
    </div>
  );
}

/** Janela de processamento que falhou: mensagem e ações. */
export function FailedDialog({ job, onClose, actions }: { job: Job; onClose: () => void; actions?: ReactNode }) {
  useModalKeys(onClose);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="save-dialog failed-dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
        <ResultHead job={job} onClose={onClose} />
        <div className="save-body"><pre className="err">{job.error.split("\n")[0]}</pre></div>
        <footer className="modal-foot"><span className="spacer" />{actions}</footer>
      </div>
    </div>
  );
}

/** Botão "Ver resultado" que abre a janela acima. */
export function ViewResultButton({ job, actions }: { job: Job; actions?: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="view-result" onClick={() => setOpen(true)}><Play size={16} /> {t("jobs.view")}</button>
      {open && <ResultViewer job={job} onClose={() => setOpen(false)} actions={actions} />}
    </>
  );
}

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { areaFromJson, newArea, type Area, type Job, type VideoInfo } from "../types";
import AreaPanel, { type CalibState } from "./AreaPanel";
import ZoomBox from "./ZoomBox";
import FrameCanvas from "./FrameCanvas";
import PlayerBar, { usePlayer } from "./PlayerBar";
import { FileButtons, deleteJob, isActive, statusLabel, useJobs } from "./JobsPanel";
import { FailedDialog, ResultViewer } from "./ResultViewer";
import { useI18n } from "../i18n";

interface Props {
  video: VideoInfo;
  onError: (msg: string) => void;
  onOpenJobs?: () => void;
}

const storeKey = (id: string) => `kinehue:areas:${id}`;

export default function Editor({ video, onError }: Props) {
  const { t } = useI18n();
  const [areas, setAreasState] = useState<Area[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey(video.id)) ?? "[]");
    } catch {
      return [];
    }
  });
  const [selected, setSelected] = useState<number | null>(areas.length ? 0 : null);
  const [drawing, setDrawing] = useState(areas.length === 0);
  // Exemplos podem abrir num quadro em que os marcadores já aparecem (lido uma vez e apagado)
  const [startFrame] = useState(() => {
    const v = Number(localStorage.getItem(`kinehue:start:${video.id}`) ?? 0);
    return Math.min(Math.max(0, video.frame_count - 1), Math.max(0, v || 0));
  });
  const [frame, setFrame] = useState(startFrame);
  const [frameInput, setFrameInput] = useState(startFrame);
  const player = usePlayer(video, (f) => setFrameInput(f), (f) => { setFrame(f); setFrameInput(f); });
  const { ready: playerReady, seek: playerSeek } = player;
  useEffect(() => { localStorage.removeItem(`kinehue:start:${video.id}`); }, [video.id]);
  useEffect(() => { if (playerReady && startFrame) playerSeek(startFrame); }, [playerReady, startFrame]); // eslint-disable-line react-hooks/exhaustive-deps
  const { jobs, refresh: refreshJobs } = useJobs(video.id);
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  const restored = useRef(areas.length > 0);
  // Sem áreas salvas neste navegador: retoma as do último processamento deste vídeo
  useEffect(() => {
    if (restored.current || jobs.length === 0) return;
    restored.current = true;
    const last = jobs[0].params.areas.map(areaFromJson);
    if (last.length) {
      setAreas(last);
      setSelected(0);
      setDrawing(false);
    }
  }, [jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const [submitting, setSubmitting] = useState(false);
  const [calib, setCalib] = useState<CalibState>({ kind: "idle" });
  useEffect(() => setCalib({ kind: "idle" }), [selected]);

  async function calibrateAt(x: number, y: number) {
    if (selected === null) return;
    const i = selected, a = areas[i];
    setCalib({ kind: "running" });
    try {
      const r = await api.calibrate(video.id, frame, a, [x, y]);
      const tuned = r.area;
      setAreas(areas.map((ar, j) => (j === i ? {
        ...ar, h_min: tuned.h_min, h_max: tuned.h_max, s_min: tuned.s_min, s_max: tuned.s_max,
        v_min: tuned.v_min, v_max: tuned.v_max, min_area: tuned.min_area, single: true,
      } : ar)));
      setCalib({ kind: "done", one: r.exact_one, frames: r.frames, none: r.none, multi: r.multi });
    } catch (e) {
      setCalib({ kind: "error", msg: (e as Error).message });
    }
  }
  const fileInput = useRef<HTMLInputElement>(null);

  function setAreas(next: Area[]) {
    setAreasState(next);
    localStorage.setItem(storeKey(video.id), JSON.stringify(next));
  }

  function addArea(roi: Area["roi"]) {
    const base = selected !== null ? areas[selected] : undefined;
    const label = (n: number) => t("editor.areaName", { n });
    const a = newArea(roi, areas, base, label);
    if (base) a.color = newArea(roi, areas, undefined, label).color; // cor diferente para distinguir as áreas
    setAreas([...areas, a]);
    setSelected(areas.length);
    setDrawing(false);
  }

  function exportParams() {
    const blob = new Blob([JSON.stringify({ video: video.name, areas }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${video.name.replace(/\.[^.]+$/, "")}_params.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importParams(file: File) {
    try {
      const d = JSON.parse(await file.text());
      const list = Array.isArray(d.areas) ? d.areas : [d];
      const imported = list.map(areaFromJson);
      setAreas(imported);
      setSelected(imported.length ? 0 : null);
    } catch (e) {
      onError(t("editor.invalidJson", { msg: (e as Error).message }));
    }
  }

  async function process() {
    setSubmitting(true);
    try {
      const job = await api.createJob(video.id, areas, "");
      setLastJobId(job.id);
      refreshJobs();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const current = selected !== null ? areas[selected] : null;
  // Processamento em destaque logo abaixo do vídeo: o ativo, ou o último disparado nesta tela
  const active = jobs.find(isActive);
  // Sem processamento ativo: mostra o último disparado nesta tela ou, ao reabrir o vídeo, o mais recente
  const [dismissed, setDismissed] = useState<string | null>(null);
  const latest = (lastJobId ? jobs.find((j) => j.id === lastJobId) : undefined) ?? jobs[0];
  const focus = active ?? (latest && latest.id !== dismissed ? latest : undefined);
  // Ao terminar um processamento disparado nesta tela, abre a janela do resultado sozinha.
  const [openJob, setOpenJob] = useState<string | null>(null);
  const announced = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!focus || focus.id !== lastJobId || isActive(focus) || announced.current.has(focus.id)) return;
    announced.current.add(focus.id);
    if (focus.status === "done" || focus.status === "failed") setOpenJob(focus.id);
  }, [focus, lastJobId]);
  const shown = openJob ? jobs.find((j) => j.id === openJob) : undefined;
  const closeModal = useCallback(() => setOpenJob(null), []);
  async function redo(j: Job) {
    if (!(await deleteJob(t, j))) return;
    setOpenJob(null);
    setLastJobId(null);
    setDismissed(j.id);
    refreshJobs();
  }
  const redoButton = (j: Job) => (
    <button className="ghost danger redo" title={t("editor.redoTitle")} onClick={() => void redo(j)}>{t("editor.redo")}</button>
  );

  return (
    <main className="editor">
      <section className="stage">
        <div className="toolbar">
          <button className={drawing ? "primary" : ""} onClick={() => setDrawing(!drawing)}>
            {drawing ? t("editor.drawing") : t("editor.newArea")}
          </button>
          <button className="ghost" onClick={() => fileInput.current?.click()}>{t("editor.import")}</button>
          <button className="ghost" onClick={exportParams} disabled={!areas.length}>{t("editor.export")}</button>
          <input ref={fileInput} type="file" accept=".json" hidden
            onChange={(e) => e.target.files?.[0] && importParams(e.target.files[0])} />
          <span className="spacer" />
          {focus && isActive(focus) && (
            <span className="job-pill running" title={statusLabel(t, focus.status)}>
              <span className="bar mini"><span style={{ width: `${focus.progress * 100}%` }} /></span>
              <button className="ghost small" onClick={async () => (await deleteJob(t, focus)) && refreshJobs()}>
                {t("jobs.cancel")}
              </button>
            </span>
          )}
          {focus && (focus.status === "done" || focus.status === "failed") && (
            <button className={`job-pill ${focus.status}`} onClick={() => setOpenJob(focus.id)}
              title={focus.status === "done" ? t("jobs.view") : focus.error.split("\n")[0]}>
              {focus.status === "done" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              {focus.status === "done" ? t("editor.result") : t("jobs.failed")}
            </button>
          )}
          <button className="primary big" disabled={!areas.length || submitting || !!active}
            onClick={process} title={active ? t("editor.waitCurrent") : ""}>
            {submitting ? t("editor.sending") : active ? t("editor.processing", { pct: Math.round(active.progress * 100) })
              : t(areas.length === 1 ? "editor.process" : "editor.processPlural", { n: areas.length })}
          </button>
        </div>

        <ZoomBox className="editor-zoom" style={{
          aspectRatio: `${video.width} / ${video.height}`,
          // O quadro inteiro e a barra de navegação cabem na tela, sem rolar
          width: `min(100%, calc((100vh - 300px) * ${video.width / video.height}))`,
        }}>
        <FrameCanvas
          src={api.frameUrl(video.id, frame)}
          width={video.width}
          height={video.height}
          areas={areas}
          selected={selected}
          drawing={drawing}
          onSelect={setSelected}
          onDrawn={addArea}
          onMove={(i, roi) => setAreas(areas.map((a, j) => (j === i ? { ...a, roi } : a)))}
          video={player.ready ? player.el : null}
          live={player.live}
          picking={calib.kind === "picking"}
          onPick={(x, y) => void calibrateAt(x, y)}
        />
        </ZoomBox>

        <PlayerBar player={player} video={video} frame={frameInput}
          onSeek={(f, done) => { setFrameInput(f); if (done) setFrame(f); }} />
        <p className="hint">{t("editor.hint")}</p>

      </section>

      <aside className="side">
        <div className="tabs">
          {areas.map((a, i) => (
            <button key={a.name + i} className={`tab ${i === selected ? "on" : ""}`} onClick={() => setSelected(i)}>
              <span className="chip" style={{ background: a.color }} /> {a.name}
            </button>
          ))}
        </div>
        {current && selected !== null ? (
          <AreaPanel
            key={selected}
            videoId={video.id}
            frame={frame}
            area={current}
            names={areas.map((a) => a.name)}
            onChange={(a) => setAreas(areas.map((x, j) => (j === selected ? a : x)))}
            onDelete={() => {
              setAreas(areas.filter((_, j) => j !== selected));
              setSelected(areas.length > 1 ? 0 : null);
            }}
            onDuplicate={() => setDrawing(true)}
            calib={calib}
            onCalibrate={() => {
              if (calib.kind === "picking") return setCalib({ kind: "idle" });
              player.el?.pause();
              setDrawing(false);
              setCalib({ kind: "picking" });
            }}
          />
        ) : (
          <div className="empty">
            <p><strong>{t("editor.noArea")}</strong></p>
            <p>{t("editor.noAreaHelp")}</p>
          </div>
        )}
      </aside>
      {shown?.status === "done" && shown.result && (
        <ResultViewer job={shown} onClose={closeModal}
          actions={<><FileButtons job={shown} />{redoButton(shown)}</>} />
      )}
      {shown?.status === "failed" && (
        <FailedDialog job={shown} onClose={closeModal} actions={redoButton(shown)} />
      )}
    </main>
  );
}
